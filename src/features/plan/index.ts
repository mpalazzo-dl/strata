/**
 * Public API of the plan feature (plan mode). Pure model + store + aggregation;
 * the shell's PlanProvider orchestrates apply through the shared command engine
 * and PlanView renders it. Depends on `commands` (invocation/preview types) only.
 */
export { emptyPlan, loadPlan, savePlan, clearStoredPlan, makeStepId } from './store';
export { summarize, targetsDiverged } from './aggregate';
export type { PlanSummary, PlanConflict } from './aggregate';
export type { Plan, PlanStep, PlanStepStatus, PlanStatus, PreviewSnapshot } from './types';
