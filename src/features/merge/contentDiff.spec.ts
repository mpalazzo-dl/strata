import { describe, expect, it } from 'vitest';
import { diffEntries, entryDependencies, missingDeps } from './contentDiff';
import { buildMergePlan, mergeableItems } from './plan';
import type { EntryRecord, ReferenceLink } from '../data';

const ref = (targetId: string, targetType: 'Entry' | 'Asset' = 'Entry'): ReferenceLink => ({
  field: 'f',
  targetId,
  targetType,
});

const entry = (over: Partial<EntryRecord>): EntryRecord => ({
  id: over.id ?? 'e',
  contentTypeId: over.contentTypeId ?? 'page',
  title: over.title ?? over.id ?? 'Entry',
  updatedAt: over.updatedAt ?? '2026-01-01T00:00:00Z',
  updatedBy: over.updatedBy ?? null,
  published: over.published ?? false,
  archived: over.archived ?? false,
  refs: over.refs ?? [],
});

const byKey = (items: ReturnType<typeof diffEntries>, key: string) => items.find((i) => i.key === key);

describe('diffEntries', () => {
  it('flags a source-only entry as a safe add', () => {
    const items = diffEntries([entry({ id: 'a' })], []);
    expect(items).toEqual([expect.objectContaining({ op: 'add', impact: 'safe', id: 'a', section: 'entry' })]);
  });

  it('flags a differing entry (by updatedAt) as a review-level overwrite', () => {
    const items = diffEntries(
      [entry({ id: 'a', updatedAt: '2026-02-01T00:00:00Z' })],
      [entry({ id: 'a', updatedAt: '2026-01-01T00:00:00Z' })],
    );
    expect(byKey(items, 'entry:change:a')).toMatchObject({ op: 'change', impact: 'review' });
  });

  it('emits nothing when an entry is identical (same updatedAt)', () => {
    const same = () => entry({ id: 'a', updatedAt: '2026-01-01T00:00:00Z' });
    expect(diffEntries([same()], [same()])).toEqual([]);
  });

  it('flags target-only entries as breaking removals (not merged)', () => {
    const items = diffEntries([], [entry({ id: 'gone' })]);
    expect(items[0]).toMatchObject({ op: 'remove', impact: 'breaking' });
    expect(mergeableItems(items)).toEqual([]);
  });

  it('scopes the diff to the given content types', () => {
    const items = diffEntries(
      [entry({ id: 'a', contentTypeId: 'page' }), entry({ id: 'b', contentTypeId: 'post' })],
      [],
      ['page'],
    );
    expect(items.map((i) => i.id)).toEqual(['a']);
  });

  it('builds merge-entry invocations for selected entries', () => {
    const items = diffEntries([entry({ id: 'a' }), entry({ id: 'b' })], []);
    const plan = buildMergePlan(items, new Set(['entry:add:a']), 'staging', 'master');
    expect(plan).toEqual([
      {
        commandId: 'merge-entry',
        scope: { type: 'entry', id: 'a', title: 'a' },
        params: { sourceEnv: 'staging', targetEnv: 'master', entryId: 'a' },
      },
    ]);
  });
});

describe('entryDependencies', () => {
  const page = entry({ id: 'page', refs: [ref('hero'), ref('cta'), ref('img', 'Asset'), ref('hero')] });
  const titleOf = (id: string) => id.toUpperCase();

  it('marks a dep already in the target as satisfied', () => {
    const deps = entryDependencies(page, new Set(['hero']), new Set(), titleOf);
    expect(deps.find((d) => d.id === 'hero')).toMatchObject({ status: 'satisfied', title: 'HERO' });
  });

  it('marks a dep being merged as merging, and an unselected/absent dep as missing', () => {
    const deps = entryDependencies(page, new Set(), new Set(['cta']), titleOf);
    expect(deps.find((d) => d.id === 'cta')!.status).toBe('merging');
    expect(deps.find((d) => d.id === 'hero')!.status).toBe('missing');
  });

  it('includes asset links, which always auto-merge (never missing)', () => {
    const deps = entryDependencies(page, new Set(), new Set(), titleOf);
    expect(deps.map((d) => d.id)).toEqual(['hero', 'cta', 'img']); // 'hero' once, asset kept
    // the asset is auto-included with the entry, so it's 'merging', not 'missing'.
    expect(deps.find((d) => d.id === 'img')).toMatchObject({ kind: 'Asset', status: 'merging' });
  });

  it('missingDeps flags only dangling entries — assets never dangle', () => {
    // hero missing (unselected entry), cta merging; the asset img auto-merges.
    const deps = entryDependencies(page, new Set(), new Set(['cta']), titleOf);
    expect(missingDeps(deps).map((d) => d.id)).toEqual(['hero']);
    // when the entry dep is satisfied too, nothing dangles (asset still auto-merges).
    const clean = entryDependencies(page, new Set(['hero']), new Set(['cta']), titleOf);
    expect(missingDeps(clean)).toEqual([]);
  });
});
