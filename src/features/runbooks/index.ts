/**
 * Public API of the runbooks feature (Phase 8). The model + persistence live
 * here; the RunbooksView in the shell captures runs into runbooks and replays
 * cells through the shared command core. Depends on `commands` (invocation type)
 * only — never on the shell.
 */
export { listRunbooks, getRunbook, createRunbook, renameRunbook, deleteRunbook, addCell, removeCell } from './store';
export { describeInvocation } from './describe';
export type { Runbook, RunbookCell } from './types';
