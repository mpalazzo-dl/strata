/**
 * Resolve a parsed CLI line to a run intent. The `command` branch is the whole
 * point: it names an existing `CommandDef` plus the scope/selection/params to
 * run it with — the console then drives the SAME `dryRun`/`execute`/undo/history
 * core the palette uses. Everything else is a terminal message to print.
 */
import type { CommandScope } from '../commands';
import { CLI_GRAMMAR } from './grammar';
import { walk } from './walk';
import type { CliContext, CliNode, ParsedLine, ResolvedLine } from './types';

const err = (message: string): ResolvedLine => ({ status: 'error', message });

function helpInfo(): ResolvedLine {
  const detail = CLI_GRAMMAR.map((n) => `${n.name.padEnd(20)} ${n.summary}`).join('\n');
  return { status: 'info', title: 'Commands', detail };
}

function buildScope(node: CliNode, args: string[], path: string, ctx: CliContext): CommandScope | ResolvedLine {
  const from = node.mapsTo?.scopeFrom;
  if (from === 'space' || !from) return { type: 'space' };

  if (from === 'entryArg') {
    // Explicit id wins; otherwise fall back to the ambient entry scope.
    const id = args[0] ?? (ctx.scope?.type === 'entry' ? ctx.scope.id : undefined);
    if (!id) return err(`${path} expects an entry id — pass one or scope to an entry first`);
    const title =
      ctx.entries.find((e) => e.id === id)?.title ??
      (ctx.scope?.type === 'entry' && ctx.scope.id === id ? ctx.scope.title : undefined) ??
      id;
    return { type: 'entry', id, title };
  }

  const id = args[0] ?? (ctx.scope?.type === 'contentType' ? ctx.scope.id : undefined);
  if (!id) return err(`${path} expects a content-type id — pass one or scope to a content type first`);
  const name =
    ctx.contentTypes.find((c) => c.id === id)?.name ??
    (ctx.scope?.type === 'contentType' && ctx.scope.id === id ? ctx.scope.name : undefined) ??
    id;
  return { type: 'contentType', id, name };
}

export function resolveLine(parsed: ParsedLine, ctx: CliContext): ResolvedLine {
  if (parsed.words.length === 0) return err('Type a command — try `help`.');

  const { node, consumed } = walk(parsed.words, CLI_GRAMMAR);
  if (!node) return err(`Unknown command: ${parsed.words[0]}`);

  const path = parsed.words.slice(0, consumed).join(' ');

  if (node.name === 'help' && consumed === 1) return helpInfo();
  if (node.unsupported) return { status: 'unsupported', title: path, detail: node.unsupported };

  if (!node.mapsTo) {
    if (node.children?.length) {
      return err(`"${node.name}" needs a subcommand: ${node.children.map((c) => c.name).join(', ')}`);
    }
    return { status: 'info', title: path, detail: node.summary };
  }

  const def = ctx.getCommand(node.mapsTo.commandId);
  if (!def) return err(`Command not found: ${node.mapsTo.commandId}`);

  const args = parsed.words.slice(consumed);

  // Selection-based commands (e.g. `entry unpublish a b c`). With no ids, fall
  // back to the ambient entry scope (`entry unpublish` while scoped to one).
  let selection: string[] | undefined;
  if (node.mapsTo.selectionFrom === 'entryArgs') {
    if (args.length > 0) selection = args;
    else if (ctx.scope?.type === 'entry') selection = [ctx.scope.id];
    else return err(`${path} expects at least one entry id — pass one or scope to an entry first`);
  }

  const scopeOrErr = buildScope(node, args, path, ctx);
  if ('status' in scopeOrErr) return scopeOrErr;

  // Flags → command params, validated against the command's param options.
  const params: Record<string, string> = {};
  for (const [flag, paramId] of Object.entries(node.mapsTo.params ?? {})) {
    const val = parsed.flags[flag];
    if (val === undefined) continue;
    if (val === true) return err(`--${flag} needs a value`);
    const paramDef = def.params?.find((p) => p.id === paramId);
    if (paramDef && !paramDef.options.some((o) => o.value === val)) {
      return err(`--${flag} must be one of: ${paramDef.options.map((o) => o.value).join(', ')}`);
    }
    params[paramId] = val;
  }

  return {
    status: 'command',
    def,
    scope: scopeOrErr,
    selection,
    params,
    destructive: def.destructive ?? false,
    echo: parsed.raw.trim(),
  };
}
