import { createContext, useContext, useState, type ReactNode } from 'react';
import { dryRun, execute, getCommand, recordRun } from '../../commands';
import type { CommandContext, CommandInvocation } from '../../commands';
import { addCell, createRunbook } from '../../runbooks';
import type { RunbookCell } from '../../runbooks';
import { emptyPlan, loadPlan, savePlan, summarize, targetsDiverged } from '../../plan';
import type { Plan, PlanStep, PlanSummary, PreviewSnapshot } from '../../plan';
import { useStrataData } from '../../data';
import { useJobs } from '../command/JobsContext';

/**
 * Plan mode orchestration (see `docs/plan-mode.md`). Holds the single draft
 * plan + the mode toggle, and applies the plan through the SAME command engine:
 * for each step, **re-dry-run against live state** (strict — abort on drift),
 * `execute`, collect the inverse; on full success return **one** reverse-order
 * undo to the job pill and serialize the applied plan to a runbook. No parallel
 * execution path — staging is just a deferred `dryRun`, apply is `execute`.
 */

interface AddStepInput {
  invocation: CommandInvocation;
  title: string;
  destructive: boolean;
  preview: PreviewSnapshot;
}

interface PlanValue {
  planMode: boolean;
  togglePlanMode: () => void;
  plan: Plan;
  summary: PlanSummary;
  addStep: (input: AddStepInput) => void;
  removeStep: (id: string) => void;
  discard: () => void;
  apply: () => void;
  undoApplied: () => void;
  applying: boolean;
  /** Inverses retained after a partial apply (drives the "Undo applied" action). */
  hasApplied: boolean;
  /** Persist the working plan as a named, reusable runbook (without applying). */
  saveAsRunbook: (name: string) => void;
  /** Load a saved runbook's cells into the working plan (re-preview, ready to apply). */
  loadRunbook: (cells: RunbookCell[]) => Promise<void>;
  loading: boolean;
}

const PlanContext = createContext<PlanValue | null>(null);

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const patchStep = (p: Plan, id: string, patch: Partial<PlanStep>): Plan => ({
  ...p,
  steps: p.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)),
});
const stamp = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

let inverses: Array<() => Promise<void>> = []; // module-scoped; one active plan (v1)

export const PlanProvider = ({ children }: { children: ReactNode }) => {
  const data = useStrataData();
  const jobs = useJobs();
  const [planMode, setPlanMode] = useState(false);
  const [applying, setApplying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<Plan>(() => loadPlan() ?? emptyPlan());
  const [hasApplied, setHasApplied] = useState(false);

  const update = (next: Plan) => {
    setPlan(next);
    savePlan(next);
  };

  const ctxFrom = (inv: CommandInvocation): CommandContext => ({
    data,
    scope: inv.scope,
    selection: inv.selection,
    params: inv.params,
  });

  const addStep = (input: AddStepInput) => {
    const step: PlanStep = {
      id: `s-${Date.now()}-${plan.steps.length}`,
      invocation: input.invocation,
      title: input.title,
      destructive: input.destructive,
      preview: input.preview,
      status: 'planned',
    };
    // Continue a draft/partial plan; start fresh after an applied/discarded one.
    const base = plan.status === 'draft' || plan.status === 'partial' ? plan : emptyPlan();
    update({ ...base, status: 'draft', steps: [...base.steps, step] });
  };

  const removeStep = (id: string) => update({ ...plan, steps: plan.steps.filter((s) => s.id !== id) });

  const discard = () => {
    inverses = [];
    setHasApplied(false);
    update(emptyPlan());
  };

  const saveAsRunbook = (name: string) => {
    if (!plan.steps.length) return;
    const rb = createRunbook(name || `Runbook ${stamp()}`);
    for (const s of plan.steps)
      addCell(rb.id, { title: s.title, invocation: s.invocation, destructive: s.destructive });
  };

  // Load a saved runbook into the working plan: re-preview each cell (pure
  // `def.dryRun`, no token) so the combined review shows real numbers, ready to Apply.
  const loadRunbook = async (cells: RunbookCell[]) => {
    setLoading(true);
    const steps: PlanStep[] = [];
    for (const cell of cells) {
      const def = getCommand(cell.invocation.commandId);
      let preview: PreviewSnapshot | undefined;
      if (def?.dryRun) {
        try {
          preview = await def.dryRun(ctxFrom(cell.invocation));
        } catch {
          /* leave preview undefined → shows as needing re-review */
        }
      }
      steps.push({
        id: `s-${Date.now()}-${steps.length}`,
        invocation: cell.invocation,
        title: cell.title,
        destructive: !!cell.destructive,
        preview,
        status: 'planned',
      });
    }
    inverses = [];
    setHasApplied(false);
    update({ ...emptyPlan(), steps });
    setLoading(false);
  };

  const apply = () => {
    const pending = plan.steps.filter((s) => s.status !== 'applied' && s.status !== 'skipped');
    if (!pending.length || applying) return;
    setApplying(true);

    jobs.start({
      label: `Apply plan · ${pending.length} step${pending.length > 1 ? 's' : ''}`,
      total: pending.reduce((n, s) => n + (s.preview?.affected ?? 0), 0),
      run: async (report, signal) => {
        let working = plan;
        let done = 0;
        for (const step of pending) {
          if (signal.aborted) break;
          const def = getCommand(step.invocation.commandId);
          try {
            if (!def?.run || !def.dryRun) throw new Error(`"${step.title}" is not runnable`);
            const ctx = ctxFrom(step.invocation);
            const fresh = await dryRun(def, ctx); // ← re-derive targets against live state
            if (targetsDiverged(step.preview, fresh)) {
              working = patchStep({ ...working, status: 'partial' }, step.id, {
                status: 'stale',
                error: 'space changed since staged — re-review',
              });
              update(working);
              setApplying(false);
              throw new Error(`Plan drifted at “${step.title}” — re-review`);
            }
            const res = await execute(def, ctx, { plan: fresh, signal, onProgress: (d) => report(done + d) });
            done += res.affected ?? fresh.affected;
            recordRun({
              commandId: step.invocation.commandId,
              title: step.title,
              kind: 'execute',
              outcome: 'ok',
              detail: res.message,
              invocation: step.invocation,
            });
            if (res.undo) {
              inverses.unshift(res.undo);
              setHasApplied(true);
            }
            working = patchStep(working, step.id, {
              status: 'applied',
              result: { affected: res.affected ?? 0, message: res.message },
            });
            update(working);
          } catch (e) {
            const msg = message(e);
            if (working.steps.find((s) => s.id === step.id)?.status !== 'stale') {
              recordRun({
                commandId: step.invocation.commandId,
                title: step.title,
                kind: 'execute',
                outcome: 'error',
                detail: msg,
                invocation: step.invocation,
              });
              working = patchStep({ ...working, status: 'partial' }, step.id, { status: 'failed', error: msg });
              update(working);
            }
            setApplying(false);
            throw e; // end the job as error; collected inverses stay for "Undo applied"
          }
        }

        // Full success → serialize to a runbook, reset the draft, hand one undo to the pill.
        const rb = createRunbook(plan.name ?? `Plan applied ${stamp()}`);
        for (const s of plan.steps)
          addCell(rb.id, { title: s.title, invocation: s.invocation, destructive: s.destructive });
        const snapshot = [...inverses];
        inverses = [];
        setHasApplied(false);
        update(emptyPlan());
        setApplying(false);
        return {
          undo: snapshot.length
            ? async () => {
                for (const inv of snapshot) await inv();
              }
            : undefined,
        };
      },
    });
  };

  const undoApplied = () => {
    const snapshot = [...inverses];
    if (!snapshot.length) return;
    jobs.start({
      label: 'Undo applied plan steps',
      total: snapshot.length,
      run: async (report, signal) => {
        let i = 0;
        for (const inv of snapshot) {
          if (signal.aborted) break;
          await inv();
          report(++i);
        }
        inverses = [];
        setHasApplied(false);
        update(emptyPlan());
        return {};
      },
    });
  };

  const value: PlanValue = {
    planMode,
    togglePlanMode: () => setPlanMode((v) => !v),
    plan,
    summary: summarize(plan),
    addStep,
    removeStep,
    discard,
    apply,
    undoApplied,
    applying,
    hasApplied,
    saveAsRunbook,
    loadRunbook,
    loading,
  };

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
};

export const usePlan = (): PlanValue => {
  const ctx = useContext(PlanContext);
  if (!ctx) throw new Error('usePlan must be used within a PlanProvider');
  return ctx;
};

/** Non-throwing variant — CommandFlow may run in the Dialog with no PlanProvider. */
export const useOptionalPlan = (): PlanValue | null => useContext(PlanContext);
