/**
 * Command engine (F0.3) — the typed backbone every surface drives.
 *
 * One command is defined once; the palette (and later console / runbooks /
 * agent) are front-ends over this registry. Read commands `run`; destructive
 * commands must `dryRun` first (enforced by the runner). Execution wiring into
 * the UI lands in Phase 1/2 — Phase 0 delivers the engine + registry.
 */
import type { EntryRecord, StrataDataClient } from '../data';

export type CommandMode = '>' | '@' | '#' | '$' | '!' | '?';

/** What a command operates on. Structurally compatible with the shell's ShellScope. */
export type CommandScope =
  | { type: 'space' }
  | { type: 'entry'; id: string; title?: string }
  | { type: 'contentType'; id: string; name?: string };

/** A palette quick-pick row (the shape the shell Palette renders). */
export interface CommandItem {
  id: string;
  icon: string;
  title: string;
  description?: string;
  meta?: string;
  keys?: string[];
  destructive?: boolean;
  disabled?: boolean;
}

/** A multi-step (quick-input) parameter a command collects before running. */
export interface CommandParam {
  id: string;
  label: string;
  options: { value: string; label: string }[];
}

/**
 * A serializable run request — the exact shape every driver (palette, CLI,
 * agent) produces before running, and what a runbook cell stores to replay.
 * Rebuild a `CommandContext` from it with a live `data` client.
 */
export interface CommandInvocation {
  commandId: string;
  scope: CommandScope;
  selection?: string[];
  params?: Record<string, string>;
}

/** Everything a command needs to run. */
export interface CommandContext {
  data: StrataDataClient;
  scope: CommandScope;
  /** Explicit target ids (e.g. a graph multi-selection) — used by selection commands. */
  selection?: string[];
  /** Collected multi-step param values (F2.2), keyed by `CommandParam.id`. */
  params?: Record<string, string>;
  /**
   * Env-aware client factory (Phase 6 env-to-env merge). Merge commands read the
   * source env and write the target env via `clientFor(envId)`; env ids ride in
   * `params` (`sourceEnv`/`targetEnv`). Absent for single-env commands.
   */
  clientFor?: (envId: string) => StrataDataClient;
}

export interface CommandResult {
  kind: 'text' | 'entries' | 'none';
  message?: string;
  entries?: EntryRecord[];
  /** How many items were actually acted on. */
  affected?: number;
  /** Inverse operation for the timed undo window (client-only). */
  undo?: () => Promise<void>;
}

/**
 * A dry-run preview. `targets` are the exact ids execute will act on (so the
 * preview and the execution can't diverge). `token` is minted by the runner
 * and required to execute.
 */
export interface DryRunPlan {
  summary: string;
  affected: number;
  warnings: string[];
  targets: string[];
  token: string;
}

/** Options passed to a command's `run` (progress + abort + the approved plan). */
export interface RunOptions {
  /** The approved dry-run plan (required for destructive commands). */
  plan?: DryRunPlan;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

export interface CommandDef {
  id: string;
  title: string;
  description?: string;
  mode: CommandMode;
  icon: string;
  meta?: string;
  keys?: string[];
  destructive?: boolean;
  disabled?: boolean;
  /**
   * Declares this command navigates the shell to a rail view (the host
   * interprets it — internal route on the page, or open-full-page from the
   * dialog). Read commands use `run`; navigation commands use this.
   */
  navigatesTo?: { view: string };
  /** Multi-step params collected (quick-input) before dry-run/execute (F2.2). */
  params?: CommandParam[];
  /** Opens the currently-scoped entry in Contentful (host → sdk.navigator). */
  opensScopedEntry?: boolean;
  /** Creates a new entry of the currently-scoped content type (host → sdk.navigator). */
  opensNewEntry?: boolean;
  /** Listing filter — pure, no data. Omit to always list in its mode. */
  availableInScope?: (scope: CommandScope) => boolean;
  /** Required for destructive commands: a preview (incl. exact targets). */
  dryRun?: (ctx: CommandContext) => Promise<Omit<DryRunPlan, 'token'>>;
  /** Perform the command. Destructive commands need a valid approved plan. */
  run?: (ctx: CommandContext, opts?: RunOptions) => Promise<CommandResult>;
}

export interface CommandQuery {
  mode: CommandMode;
  query: string;
  scope: CommandScope;
}
