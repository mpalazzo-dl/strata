/**
 * Merge plan-building (Phase 6, M2) — pure.
 *
 * Turns selected diff items into `CommandInvocation`s for the env-merge applier,
 * which runs them through the same `dryRun`/`execute`/jobs core as everything
 * else. Also the small selection/summary helpers the diff table uses.
 */
import type { CommandInvocation } from '../commands';
import type { DiffItem } from './types';

/** Field-change tallies for a changed content-type item. */
export function fieldChangeCounts(item: DiffItem): { added: number; removed: number; changed: number } {
  const counts = { added: 0, removed: 0, changed: 0 };
  for (const fc of item.fieldChanges ?? []) {
    if (fc.op === 'add') counts.added += 1;
    else if (fc.op === 'remove') counts.removed += 1;
    else counts.changed += 1;
  }
  return counts;
}

/** Compact "+4 −1 ~2 fields" summary; falls back to the item's own detail. */
export function fieldChangeSummary(item: DiffItem): string {
  const { added, removed, changed } = fieldChangeCounts(item);
  const total = added + removed + changed;
  if (!total) return item.detail;
  const parts: string[] = [];
  if (added) parts.push(`+${added}`);
  if (removed) parts.push(`−${removed}`);
  if (changed) parts.push(`~${changed}`);
  return `${parts.join(' ')} field${total === 1 ? '' : 's'}`;
}

/** Only items the merge can apply: content types + entries being added/changed (not removed). */
export function mergeableItems(items: DiffItem[]): DiffItem[] {
  return items.filter((i) => (i.section === 'contentType' || i.section === 'entry') && i.op !== 'remove');
}

/**
 * Default cherry-pick selection: safe additive changes pre-checked; review /
 * breaking / removals start **deselected** so they need an explicit opt-in.
 */
export function defaultSelection(items: DiffItem[]): Set<string> {
  return new Set(
    mergeableItems(items)
      .filter((i) => i.impact === 'safe')
      .map((i) => i.key),
  );
}

/** Every mergeable item's key — for a "select all". */
export function allSelectableKeys(items: DiffItem[]): Set<string> {
  return new Set(mergeableItems(items).map((i) => i.key));
}

/**
 * Build the ordered list of merge invocations for the selected items. Env ids
 * ride in `params` so each invocation stays serializable/replayable.
 */
export function buildMergePlan(
  items: DiffItem[],
  selectedKeys: Set<string>,
  sourceEnv: string,
  targetEnv: string,
): CommandInvocation[] {
  return mergeableItems(items)
    .filter((i) => selectedKeys.has(i.key))
    .map((i): CommandInvocation =>
      i.section === 'contentType'
        ? {
            commandId: 'merge-content-type',
            scope: { type: 'contentType', id: i.id, name: i.title },
            params: { sourceEnv, targetEnv, typeId: i.id },
          }
        : {
            commandId: 'merge-entry',
            scope: { type: 'entry', id: i.id, title: i.title },
            params: { sourceEnv, targetEnv, entryId: i.id },
          },
    );
}

/**
 * Merge invocations for assets auto-included because a selected entry references
 * them. Run before entries so an entry can publish against a present asset.
 */
export function buildAssetPlan(assetIds: string[], sourceEnv: string, targetEnv: string): CommandInvocation[] {
  return assetIds.map((id) => ({
    commandId: 'merge-asset',
    scope: { type: 'space' as const },
    params: { sourceEnv, targetEnv, assetId: id },
  }));
}
