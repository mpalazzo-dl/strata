/**
 * Render an invocation as a compact, glanceable one-liner for runbook cells and
 * the runs list (e.g. `bulk-unpublish @entry:e1 --depth=transitive`).
 */
import type { CommandInvocation } from '../commands';

export function describeInvocation(inv: CommandInvocation): string {
  const parts: string[] = [inv.commandId];

  if (inv.scope.type === 'entry') parts.push(`@${inv.scope.id}`);
  else if (inv.scope.type === 'contentType') parts.push(`#${inv.scope.id}`);

  if (inv.selection?.length) parts.push(`[${inv.selection.join(', ')}]`);

  for (const [k, v] of Object.entries(inv.params ?? {})) parts.push(`--${k}=${v}`);

  return parts.join(' ');
}
