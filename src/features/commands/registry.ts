import { BUILTIN_COMMANDS } from './builtins';
import type { CommandDef, CommandItem, CommandQuery } from './types';

const commands: CommandDef[] = [...BUILTIN_COMMANDS];

/** Register an additional command (features add commands without touching the shell). */
export function registerCommand(def: CommandDef): void {
  commands.push(def);
}

export function allCommands(): readonly CommandDef[] {
  return commands;
}

export function getCommand(id: string): CommandDef | undefined {
  return commands.find((c) => c.id === id);
}

function toItem(c: CommandDef): CommandItem {
  return {
    id: c.id,
    icon: c.icon,
    title: c.title,
    description: c.description,
    meta: c.meta,
    keys: c.keys,
    destructive: c.destructive,
    disabled: c.disabled,
  };
}

/** The palette's data source: commands for a mode, filtered by scope + query. */
export function listCommandItems({ mode, query, scope }: CommandQuery): CommandItem[] {
  const q = query.trim().toLowerCase();
  return commands
    .filter((c) => c.mode === mode)
    .filter((c) => !c.availableInScope || c.availableInScope(scope))
    .filter((c) => !q || c.title.toLowerCase().includes(q) || (c.description ?? '').toLowerCase().includes(q))
    .map(toItem);
}
