/**
 * Content (entry) diff (Phase 6, M3) — pure.
 *
 * Compares entries between two environments by `sys.id`. "Changed" is a
 * heuristic on `updatedAt` (the apply overwrites the target with the source
 * entry regardless), which keeps the diff cheap — normalized records only, no
 * raw field pull until apply time. Optionally scoped to specific content types.
 */
import type { EntryRecord } from '../data';
import type { DiffItem } from './types';

export function diffEntries(source: EntryRecord[], target: EntryRecord[], typeIds?: string[]): DiffItem[] {
  const inScope = (contentTypeId: string) => !typeIds || typeIds.includes(contentTypeId);
  const src = source.filter((e) => inScope(e.contentTypeId));
  const tgt = target.filter((e) => inScope(e.contentTypeId));
  const targetById = new Map(tgt.map((e) => [e.id, e]));
  const sourceById = new Map(src.map((e) => [e.id, e]));
  const items: DiffItem[] = [];

  for (const e of src) {
    const t = targetById.get(e.id);
    if (!t) {
      items.push({
        key: `entry:add:${e.id}`,
        section: 'entry',
        op: 'add',
        impact: 'safe',
        id: e.id,
        title: e.title,
        detail: `+ new entry (${e.contentTypeId})`,
      });
    } else if (e.updatedAt !== t.updatedAt) {
      items.push({
        key: `entry:change:${e.id}`,
        section: 'entry',
        op: 'change',
        impact: 'review',
        id: e.id,
        title: e.title,
        detail: `~ overwrite target (${e.contentTypeId})`,
      });
    }
  }

  // Entries only in the target — a merge never deletes them (shown for context).
  for (const e of tgt) {
    if (!sourceById.has(e.id)) {
      items.push({
        key: `entry:remove:${e.id}`,
        section: 'entry',
        op: 'remove',
        impact: 'breaking',
        id: e.id,
        title: e.title,
        detail: `− only in target (${e.contentTypeId})`,
      });
    }
  }

  return items;
}

/**
 * A referenced entry a merged entry depends on, and whether the merge satisfies it:
 * - `satisfied` — the dependency already exists in the target environment.
 * - `merging`   — it's part of this merge (selected).
 * - `missing`   — neither, so merging this entry would leave a dangling reference.
 */
export interface EntryDep {
  id: string;
  kind: 'Entry' | 'Asset';
  title: string;
  status: 'satisfied' | 'merging' | 'missing';
}

/**
 * The entry/asset links `entry` depends on and their merge status. Entry AND
 * asset links are analyzed (a page needs both its components and its images in
 * the target, or publish fails). `satisfied` (already in target) wins.
 * **Assets always merge alongside their referencing entry** (leaf dependency),
 * so an asset not in the target is `merging`, never `missing` — only an
 * unselected/absent **entry** dependency dangles. `targetIds` must include
 * target entry + asset ids.
 */
export function entryDependencies(
  entry: EntryRecord,
  targetIds: Set<string>,
  selectedEntryIds: Set<string>,
  titleOf: (id: string) => string,
): EntryDep[] {
  const seen = new Set<string>();
  const deps: EntryDep[] = [];
  for (const ref of entry.refs) {
    if (seen.has(ref.targetId)) continue;
    seen.add(ref.targetId);
    let status: EntryDep['status'];
    if (targetIds.has(ref.targetId)) status = 'satisfied';
    else if (ref.targetType === 'Asset') status = 'merging'; // auto-included with the entry
    else status = selectedEntryIds.has(ref.targetId) ? 'merging' : 'missing';
    deps.push({ id: ref.targetId, kind: ref.targetType, title: titleOf(ref.targetId), status });
  }
  return deps;
}

/** Dependencies that would dangle — the safety flag on an entry. */
export function missingDeps(deps: EntryDep[]): EntryDep[] {
  return deps.filter((d) => d.status === 'missing');
}
