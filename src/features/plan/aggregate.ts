/**
 * Pure aggregation over a plan — the "combined diff" the review shows, and the
 * strict staleness check used at apply. No React, no engine; unit-tested.
 */
import type { Plan, PreviewSnapshot } from './types';

export interface PlanConflict {
  targetId: string;
  /** 1-based indexes of the steps touching this target. */
  steps: number[];
}

export interface PlanSummary {
  stepCount: number;
  /** Distinct entities touched across all steps (union of targets). */
  affected: number;
  /** Deduped warnings across steps. */
  warnings: string[];
  /** Targets acted on by more than one step. */
  conflicts: PlanConflict[];
}

export function summarize(plan: Plan): PlanSummary {
  const targetToSteps = new Map<string, number[]>();
  const warnings = new Set<string>();

  plan.steps.forEach((step, i) => {
    for (const w of step.preview?.warnings ?? []) warnings.add(w);
    for (const t of step.preview?.targets ?? []) {
      const arr = targetToSteps.get(t) ?? [];
      arr.push(i + 1);
      targetToSteps.set(t, arr);
    }
  });

  const conflicts: PlanConflict[] = [...targetToSteps.entries()]
    .filter(([, steps]) => steps.length > 1)
    .map(([targetId, steps]) => ({ targetId, steps }));

  return { stepCount: plan.steps.length, affected: targetToSteps.size, warnings: [...warnings], conflicts };
}

/**
 * Strict drift check for apply: has the freshly-computed target set diverged
 * from what was reviewed? Missing prior preview ⇒ treat as diverged (safety).
 */
export function targetsDiverged(prev: PreviewSnapshot | undefined, fresh: { targets: string[] }): boolean {
  if (!prev) return true;
  if (prev.targets.length !== fresh.targets.length) return true;
  const set = new Set(prev.targets);
  return !fresh.targets.every((t) => set.has(t));
}
