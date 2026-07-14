/**
 * Public API of the command engine (F0.3).
 *
 * The shell palette lists via `listCommandItems`; execution goes through
 * `dryRun` / `execute`. Depends on the data feature (for the command context),
 * never on the shell — so the shell can be a front-end over it.
 */
export { listCommandItems, getCommand, allCommands, registerCommand } from './registry';
export { dryRun, execute } from './runner';
export { recordRun, getHistory, clearHistory } from './history';
export type { RunRecord } from './history';
export { searchPalette } from './search';
export type { PaletteResult, PaletteQuery, PaletteResultKind } from './search';
export { fuzzyScore, fuzzyFilter } from './fuzzy';
export { MODE_LEGEND, MODE_NAMES, VALID_MODES } from './constants';
export { BUILTIN_COMMANDS } from './builtins';
export type {
  CommandMode,
  CommandScope,
  CommandItem,
  CommandContext,
  CommandInvocation,
  CommandResult,
  DryRunPlan,
  CommandDef,
  CommandQuery,
} from './types';
