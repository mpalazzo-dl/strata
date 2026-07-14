import { useState } from 'react';
import { dryRun, execute, getCommand, recordRun } from '../../../commands';
import type { CommandContext, CommandInvocation } from '../../../commands';
import { useEnvClients } from '../../../data';
import { buildAssetPlan, buildMergePlan, mergeableItems } from '../../../merge';
import type { DiffItem } from '../../../merge';
import { useJobs } from '../../command/JobsContext';

/** Where a merge writes: an existing env, or a fresh integration branch off active. */
export type MergeTarget = { kind: 'existing'; envId: string } | { kind: 'integration'; newEnvName: string };

export interface ApplyMergeInput {
  sourceEnv: string;
  target: MergeTarget;
  items: DiffItem[];
  selectedKeys: Set<string>;
  /** Assets referenced by selected entries + not already in target — auto-merged first. */
  assetIds?: string[];
}

/** Outcome of one merge step, surfaced in the Environments view. */
export interface MergeStepResult {
  label: string;
  ok: boolean;
  /** Success note (e.g. "merged as draft") or, on failure, the error message. */
  message?: string;
}

export interface MergeRunResult {
  targetEnvId: string;
  branchCreated: boolean;
  steps: MergeStepResult[];
  /** True while a rollback (undo / delete branch) is available for this run. */
  reversible: boolean;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const labelFor = (inv: CommandInvocation) => {
  const p = inv.params ?? {};
  if (p.typeId) return `type ${p.typeId}`;
  if (p.assetId) return `asset ${p.assetId}`;
  return `entry ${p.entryId ?? inv.scope.type}`;
};

/**
 * Applies an env-to-env merge through the SAME command core (each item →
 * `dryRun`/`execute`) inside one job. Unlike a plan, it **continues on per-step
 * failure** and collects a result for every step, so a single bad entry doesn't
 * hide the rest — the Environments view renders the outcomes and reasons. A
 * single reverse-order undo (or "delete the integration branch") is still handed
 * to the job pill.
 */
export function useMergeApplier(): {
  apply: (input: ApplyMergeInput) => void;
  applying: boolean;
  result: MergeRunResult | null;
  reset: () => void;
} {
  const { activeEnvId, clientFor, createIntegrationEnv, deleteEnvironment } = useEnvClients();
  const jobs = useJobs();
  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState<MergeRunResult | null>(null);

  const reset = () => setResult(null);

  const apply = (input: ApplyMergeInput) => {
    const itemCount = mergeableItems(input.items).filter((i) => input.selectedKeys.has(i.key)).length;
    const plannedCount = itemCount + (input.assetIds?.length ?? 0);
    if (!plannedCount || applying) return;
    setApplying(true);
    setResult(null);

    jobs.start({
      label:
        input.target.kind === 'integration'
          ? `Merge → new env "${input.target.newEnvName}"`
          : `Merge → ${input.target.envId}`,
      total: plannedCount,
      run: async (report, signal) => {
        const steps: MergeStepResult[] = [];

        // 1. Resolve the target env (branch off active for the integration flow).
        let targetEnvId: string;
        let branchCreated = false;
        if (input.target.kind === 'integration') {
          try {
            targetEnvId = await createIntegrationEnv(input.target.newEnvName, activeEnvId);
            branchCreated = true;
          } catch (e) {
            setResult({
              targetEnvId: input.target.newEnvName,
              branchCreated: false,
              steps: [{ label: `create environment "${input.target.newEnvName}"`, ok: false, message: message(e) }],
              reversible: false,
            });
            setApplying(false);
            throw e;
          }
        } else {
          targetEnvId = input.target.envId;
        }

        // 2. Order the plan: content types → assets → entries, so each op's
        //    dependencies exist before it (an entry publishes against its asset).
        const base = buildMergePlan(input.items, input.selectedKeys, input.sourceEnv, targetEnvId);
        const invocations = [
          ...base.filter((i) => i.commandId === 'merge-content-type'),
          ...buildAssetPlan(input.assetIds ?? [], input.sourceEnv, targetEnvId),
          ...base.filter((i) => i.commandId === 'merge-entry'),
        ];
        const inverses: Array<() => Promise<void>> = [];
        let done = 0;
        for (const invocation of invocations) {
          if (signal.aborted) break;
          const label = labelFor(invocation);
          try {
            const def = getCommand(invocation.commandId);
            if (!def?.run || !def.dryRun) throw new Error(`"${invocation.commandId}" is not runnable`);
            const ctx: CommandContext = {
              data: clientFor(targetEnvId),
              scope: invocation.scope,
              params: invocation.params,
              clientFor,
            };
            const fresh = await dryRun(def, ctx);
            const res = await execute(def, ctx, { plan: fresh, signal });
            if (res.undo) inverses.unshift(res.undo);
            recordRun({
              commandId: invocation.commandId,
              title: label,
              kind: 'execute',
              outcome: 'ok',
              detail: res.message,
              invocation,
            });
            steps.push({ label, ok: true, message: res.message });
          } catch (e) {
            recordRun({
              commandId: invocation.commandId,
              title: label,
              kind: 'execute',
              outcome: 'error',
              detail: message(e),
              invocation,
            });
            steps.push({ label, ok: false, message: message(e) });
          }
          done += 1;
          report(done);
        }

        const reversible = branchCreated || inverses.length > 0;
        const rollback = async () => {
          if (branchCreated) await deleteEnvironment(targetEnvId);
          else for (const inv of inverses) await inv();
        };

        setResult({ targetEnvId, branchCreated, steps, reversible });
        setApplying(false);
        return { undo: reversible ? rollback : undefined };
      },
    });
  };

  return { apply, applying, result, reset };
}
