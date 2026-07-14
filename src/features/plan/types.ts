/**
 * Plan mode (see `docs/plan-mode.md`) — "Terraform for content." Stage several
 * commands into one plan, review the combined diff, apply as a unit behind one
 * undo checkpoint. A step *is* a `CommandInvocation` (same shape runbooks +
 * history use) — a plan is a draft runbook + a combined preview + atomic apply.
 * No parallel execution path: apply re-runs the shared `dryRun`/`execute`.
 */
import type { CommandInvocation, DryRunPlan } from '../commands';

/** The stage-time preview kept for review (advisory; targets are re-derived at apply). */
export type PreviewSnapshot = Omit<DryRunPlan, 'token'>;

export type PlanStepStatus = 'planned' | 'stale' | 'applied' | 'failed' | 'skipped';

export interface PlanStep {
  id: string;
  invocation: CommandInvocation; // the source of truth
  title: string;
  destructive: boolean;
  preview?: PreviewSnapshot; // stage-time; re-computed at apply
  status: PlanStepStatus;
  result?: { affected: number; message?: string };
  error?: string;
}

export type PlanStatus = 'draft' | 'applying' | 'applied' | 'partial' | 'discarded';

export interface Plan {
  id: string;
  name?: string;
  status: PlanStatus;
  steps: PlanStep[];
  createdAt: number;
}
