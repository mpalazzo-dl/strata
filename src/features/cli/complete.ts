/**
 * Autocomplete (F10.2). Sources, in priority by position: the CLI grammar tree
 * (subcommands + flags), then live space data (entries / content types) for
 * positional args — the same entities the palette's `@`/`#` search resolves.
 * Pure + synchronous: the console loads entities once and passes them in.
 */
import { fuzzyFilter } from '../commands';
import { CLI_GRAMMAR } from './grammar';
import { activeToken } from './parse';
import { walk } from './walk';
import type { CliContext, CliEntity, Completion, CliNode, ParsedLine } from './types';

const ENTITY_LIMIT = 8;

function commandCompletions(level: CliNode[], partial: string): Completion[] {
  const key = partial.toLowerCase();
  return level
    .filter((n) => n.name.toLowerCase().startsWith(key))
    .map((n) => ({ value: n.name, display: n.name, detail: n.summary, kind: 'command' as const }));
}

function entryCompletions(entries: CliEntity[], partial: string): Completion[] {
  return fuzzyFilter(partial, entries, (e) => `${e.title} ${e.id} ${e.contentTypeId ?? ''}`, ENTITY_LIMIT).map((e) => ({
    value: e.id,
    display: e.title,
    detail: e.contentTypeId,
    kind: 'entry' as const,
  }));
}

function flagCompletions(node: CliNode, active: string): Completion[] {
  const flags = node.flags ?? [];
  const eq = active.indexOf('=');

  // `--flag=<partial>` → complete the flag's enumerated values.
  if (eq >= 0) {
    const name = active.slice(2, eq);
    const valPartial = active.slice(eq + 1).toLowerCase();
    const flag = flags.find((f) => f.name === name);
    if (!flag?.values) return [];
    return flag.values
      .filter((v) => v.toLowerCase().includes(valPartial))
      .map((v) => ({ value: `--${name}=${v}`, display: v, detail: `--${name}`, kind: 'flagValue' as const }));
  }

  // `--<partial>` → complete flag names; append `=` when it takes a value.
  const namePartial = active.slice(2).toLowerCase();
  return flags
    .filter((f) => f.name.toLowerCase().includes(namePartial))
    .map((f) => ({
      value: `--${f.name}${f.values ? '=' : ''}`,
      display: `--${f.name}`,
      detail: f.summary,
      kind: 'flag' as const,
    }));
}

export function complete(parsed: ParsedLine, ctx: CliContext): Completion[] {
  const active = activeToken(parsed);
  const activeIsFlag = active.startsWith('--');

  // Positional words already committed (the active partial excluded).
  const committed = parsed.trailingSpace || activeIsFlag ? parsed.words : parsed.words.slice(0, -1);
  const partial = activeIsFlag ? '' : active;

  const { node, consumed } = walk(committed, CLI_GRAMMAR);
  const extraArgs = committed.slice(consumed);

  if (activeIsFlag) {
    return node ? flagCompletions(node, active) : [];
  }

  // Subcommand / top-level command names (only before any positional arg).
  if (!node) return commandCompletions(CLI_GRAMMAR, partial);
  if (node.children?.length && extraArgs.length === 0) return commandCompletions(node.children, partial);

  // Positional arg → live entities.
  if (node.args?.length) {
    const lastArg = node.args[node.args.length - 1];
    const arg = node.args[extraArgs.length] ?? (lastArg.variadic ? lastArg : undefined);
    if (arg?.source === 'entry') return entryCompletions(ctx.entries, partial);
    if (arg?.source === 'contentType') {
      const key = partial.toLowerCase();
      return ctx.contentTypes
        .filter((c) => !key || `${c.name} ${c.id}`.toLowerCase().includes(key))
        .slice(0, ENTITY_LIMIT)
        .map((c) => ({ value: c.id, display: c.name, detail: c.id, kind: 'contentType' as const }));
    }
  }

  return [];
}
