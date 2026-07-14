/**
 * Terminal / CLI console (Phase 10) — the dev's **text** driver over the ONE
 * command/run pipeline. A CLI line is a text grammar over the same command
 * registry; it resolves to a `CommandDef` invocation and runs through the SAME
 * `dryRun`/`execute`/undo/history core. This feature is pure logic (grammar,
 * parse, complete, resolve) — the console UI lives in the shell and drives it.
 * No parallel execution path: `resolveLine` yields a registry command to run.
 */
import type { CommandDef, CommandScope } from '../commands';

/** A live entity the completer/resolver looks up (subset of a data record). */
export interface CliEntity {
  id: string;
  title: string;
  contentTypeId?: string;
}

export interface CliContentType {
  id: string;
  name: string;
}

/** Where a positional arg or flag value draws its completions from. */
export type CliSource = 'entry' | 'contentType' | 'none';

export interface CliFlag {
  /** Without the leading `--`. */
  name: string;
  summary: string;
  /** Enumerated values, offered as completions and validated on resolve. */
  values?: string[];
}

/** A positional argument a command expects, after its path words. */
export interface CliArg {
  /** Display form, e.g. `<id>`. */
  name: string;
  source: CliSource;
  /** Accepts one-or-more (e.g. a list of entry ids). */
  variadic?: boolean;
  summary?: string;
}

/**
 * How a grammar leaf maps onto a registry `CommandDef` invocation. Absent ⇒ the
 * node is informational (`help`) or backend-gated (resolves to unsupported).
 */
export interface CliMapping {
  commandId: string;
  /** Build the command scope from the positional args (or the whole space). */
  scopeFrom?: 'entryArg' | 'contentTypeArg' | 'space';
  /** Build an explicit target selection from the positional args. */
  selectionFrom?: 'entryArgs';
  /** Flag name → the `CommandParam.id` it fills (F2.2 multi-step params). */
  params?: Record<string, string>;
}

/** A node in the CLI command tree — Contentful-CLI-shaped, extensible data. */
export interface CliNode {
  name: string;
  summary: string;
  children?: CliNode[];
  args?: CliArg[];
  flags?: CliFlag[];
  mapsTo?: CliMapping;
  /** Recognized but not executable yet (needs the backend / not wired). */
  unsupported?: string;
}

/** A tokenized command line. */
export interface ParsedLine {
  /** Positional words (command path + args), flags removed, in order. */
  words: string[];
  /** Parsed flags: `--k=v` → `{k:'v'}`, bare `--k` → `{k:true}`. */
  flags: Record<string, string | true>;
  /** True when the line ends in whitespace (the cursor starts a fresh token). */
  trailingSpace: boolean;
  raw: string;
}

export type CompletionKind = 'command' | 'flag' | 'flagValue' | 'entry' | 'contentType';

/** One autocomplete candidate; `value` replaces the active token. */
export interface Completion {
  value: string;
  display: string;
  detail?: string;
  kind: CompletionKind;
}

/** The lookups `complete`/`resolve` need — supplied by the console from live data. */
export interface CliContext {
  getCommand: (id: string) => CommandDef | undefined;
  entries: CliEntity[];
  contentTypes: CliContentType[];
  /**
   * The ambient shell scope. When a line omits a required id, resolution falls
   * back to this (so `entry refs` uses the scoped entry) — the same scope the
   * palette shows in its chip.
   */
  scope?: CommandScope;
}

/**
 * The outcome of resolving a full command line. `command` maps onto the engine
 * (run it via the shared `dryRun`/`execute`); the others are terminal messages
 * the console prints. There is deliberately no fourth "just run raw" branch.
 */
export type ResolvedLine =
  | {
      status: 'command';
      def: CommandDef;
      scope: CommandScope;
      selection?: string[];
      params: Record<string, string>;
      destructive: boolean;
      echo: string;
    }
  | { status: 'info'; title: string; detail?: string }
  | { status: 'unsupported'; title: string; detail?: string }
  | { status: 'error'; message: string };
