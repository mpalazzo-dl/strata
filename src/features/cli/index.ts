/**
 * Public API of the CLI feature (Phase 10) — the terminal console's text
 * grammar over the command engine. Pure logic: parse → complete → resolve. The
 * console UI in the shell imports from here and runs resolved commands through
 * the shared `dryRun`/`execute` core (never a parallel path).
 *
 * Layering: depends on `commands` (registry + fuzzy) and `data` shapes; nothing
 * imports back into it except the shell's TerminalView.
 */
export { CLI_GRAMMAR } from './grammar';
export { CLI_DOCS_URL, CLI_DOCS_LABEL } from './constants';
export { parseLine, activeToken } from './parse';
export { complete } from './complete';
export { resolveLine } from './resolve';
export type {
  CliNode,
  CliArg,
  CliFlag,
  CliMapping,
  CliSource,
  CliEntity,
  CliContentType,
  CliContext,
  ParsedLine,
  Completion,
  CompletionKind,
  ResolvedLine,
} from './types';
