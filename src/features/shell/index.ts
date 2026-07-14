/**
 * Public API of the shell feature.
 *
 * Locations (and other features) import from here — never from internal
 * sub-feature paths — so the shell's internal structure can change freely.
 */

// Assembled full-page shell (Page + Home locations)
export { default as StrataPage } from './page/StrataPage';

// Palette sub-feature
export { default as Palette, ModeLegend } from './palette/Palette';

// Command execution (dry-run/execute/jobs) — lets any location run commands
export { default as CommandFlow } from './command/CommandFlow';
export { JobsProvider } from './command/JobsContext';
export { default as JobPill } from './command/JobPill';

// Inline entry graph (Dialog preview + reusable)
export { default as EntryGraph } from './graph/EntryGraph';
export type { GraphSelection } from './graph/EntryGraph';

// Scope sub-feature
export { default as ScopeChip } from './scope/ScopeChip';
export { newSession, escalationPath, parseRoute } from './scope/scope';
export type { ParsedRoute } from './scope/scope';
export { setPendingRoute, takePendingRoute } from './scope/pendingRoute';

// Shared state / context
export { ShellProvider, useShell } from './context/ShellContext';
export type { SelectionContext } from './context/ShellContext';

// Constants + types
export { APP_NAME, PALETTE_PLACEHOLDER } from './constants';
export type { ShellScope, SessionRef, ViewDef } from './types';
export type { CommandItem, CommandMode } from '../commands';
