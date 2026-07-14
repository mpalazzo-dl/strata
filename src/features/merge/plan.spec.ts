import { describe, expect, it } from 'vitest';
import { buildMergePlan, defaultSelection, fieldChangeSummary, mergeableItems } from './plan';
import type { DiffItem } from './types';

const item = (over: Partial<DiffItem>): DiffItem => ({
  key: over.key ?? `contentType:${over.op ?? 'add'}:${over.id ?? 'x'}`,
  section: over.section ?? 'contentType',
  op: over.op ?? 'add',
  impact: over.impact ?? 'safe',
  id: over.id ?? 'x',
  title: over.title ?? over.id ?? 'X',
  detail: over.detail ?? 'detail',
  fieldChanges: over.fieldChanges,
});

describe('merge plan helpers', () => {
  it('summarizes field changes as +added −removed ~changed', () => {
    const changed = item({
      op: 'change',
      fieldChanges: [
        { fieldId: 'a', op: 'add', impact: 'safe', detail: '' },
        { fieldId: 'b', op: 'add', impact: 'safe', detail: '' },
        { fieldId: 'c', op: 'remove', impact: 'breaking', detail: '' },
        { fieldId: 'd', op: 'change', impact: 'review', detail: '' },
      ],
    });
    expect(fieldChangeSummary(changed)).toBe('+2 −1 ~1 fields');
  });

  it('pre-selects only safe items; review/breaking start deselected', () => {
    const items = [
      item({ id: 'safe', op: 'add', impact: 'safe' }),
      item({ id: 'review', op: 'change', impact: 'review' }),
      item({ id: 'breaking', op: 'change', impact: 'breaking' }),
    ];
    const sel = defaultSelection(items);
    expect(sel.has('contentType:add:safe')).toBe(true);
    expect(sel.has('contentType:change:review')).toBe(false);
    expect(sel.has('contentType:change:breaking')).toBe(false);
  });

  it('excludes removals from the mergeable set (v1 never deletes target types)', () => {
    const items = [item({ id: 'a', op: 'add' }), item({ id: 'gone', op: 'remove', impact: 'breaking' })];
    expect(mergeableItems(items).map((i) => i.id)).toEqual(['a']);
  });

  it('builds one merge-content-type invocation per selected item, carrying env params', () => {
    const items = [
      item({ id: 'page', op: 'add', impact: 'safe' }),
      item({ id: 'post', op: 'change', impact: 'review' }),
    ];
    const selected = new Set(items.map((i) => i.key));
    const plan = buildMergePlan(items, selected, 'staging', 'master');
    expect(plan).toHaveLength(2);
    expect(plan[0]).toEqual({
      commandId: 'merge-content-type',
      scope: { type: 'contentType', id: 'page', name: 'page' },
      params: { sourceEnv: 'staging', targetEnv: 'master', typeId: 'page' },
    });
    expect(plan.every((p) => p.params?.sourceEnv === 'staging' && p.params?.targetEnv === 'master')).toBe(true);
  });

  it('only plans the selected items', () => {
    const items = [item({ id: 'a', op: 'add' }), item({ id: 'b', op: 'add' })];
    const plan = buildMergePlan(items, new Set(['contentType:add:a']), 's', 't');
    expect(plan.map((p) => p.params?.typeId)).toEqual(['a']);
  });
});
