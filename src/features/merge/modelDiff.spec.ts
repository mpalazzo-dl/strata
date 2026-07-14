import { describe, expect, it } from 'vitest';
import { diffContentTypes } from './modelDiff';
import type { ContentTypeField, ContentTypeRecord } from '../data';

const field = (over: Partial<ContentTypeField>): ContentTypeField => ({
  id: over.id ?? 'f',
  name: over.name ?? over.id ?? 'Field',
  type: over.type ?? 'Symbol',
  linkType: over.linkType,
  isArray: over.isArray ?? false,
  required: over.required ?? false,
  localized: over.localized ?? false,
  linkContentTypes: over.linkContentTypes ?? [],
});

const type = (id: string, fields: ContentTypeField[], name = id): ContentTypeRecord => ({
  id,
  name,
  displayField: null,
  fieldCount: fields.length,
  fields,
});

const byKey = (items: ReturnType<typeof diffContentTypes>, key: string) => items.find((i) => i.key === key);

describe('diffContentTypes', () => {
  it('flags a type present only in source as a safe add', () => {
    const items = diffContentTypes([type('page', [field({ id: 'title' })])], []);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ op: 'add', impact: 'safe', id: 'page' });
  });

  it('flags a type present only in target as a breaking removal', () => {
    const items = diffContentTypes([], [type('legacy', [])]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ op: 'remove', impact: 'breaking', id: 'legacy' });
  });

  it('reports no item when a type is identical in both envs', () => {
    const t = () => type('page', [field({ id: 'title', type: 'Symbol' })]);
    expect(diffContentTypes([t()], [t()])).toEqual([]);
  });

  it('adding an optional field is safe; adding a required field needs review', () => {
    const target = type('page', [field({ id: 'title' })]);
    const withOptional = type('page', [field({ id: 'title' }), field({ id: 'sub', required: false })]);
    const withRequired = type('page', [field({ id: 'title' }), field({ id: 'sub', required: true })]);

    expect(byKey(diffContentTypes([withOptional], [target]), 'contentType:change:page')!.impact).toBe('safe');
    expect(byKey(diffContentTypes([withRequired], [target]), 'contentType:change:page')!.impact).toBe('review');
  });

  it('removing a field or changing its type is breaking', () => {
    const target = type('page', [field({ id: 'title', type: 'Symbol' }), field({ id: 'legacy' })]);
    const removed = type('page', [field({ id: 'title', type: 'Symbol' })]);
    const retyped = type('page', [field({ id: 'title', type: 'Integer' }), field({ id: 'legacy' })]);

    const removedItem = byKey(diffContentTypes([removed], [target]), 'contentType:change:page')!;
    expect(removedItem.impact).toBe('breaking');
    expect(removedItem.fieldChanges!.some((c) => c.op === 'remove' && c.fieldId === 'legacy')).toBe(true);

    expect(byKey(diffContentTypes([retyped], [target]), 'contentType:change:page')!.impact).toBe('breaking');
  });

  it('narrowing reference targets is breaking; widening is review', () => {
    const target = type('post', [
      field({ id: 'author', type: 'Link', linkType: 'Entry', linkContentTypes: ['person', 'org'] }),
    ]);
    const narrowed = type('post', [
      field({ id: 'author', type: 'Link', linkType: 'Entry', linkContentTypes: ['person'] }),
    ]);
    const widened = type('post', [
      field({ id: 'author', type: 'Link', linkType: 'Entry', linkContentTypes: ['person', 'org', 'bot'] }),
    ]);

    expect(byKey(diffContentTypes([narrowed], [target]), 'contentType:change:post')!.impact).toBe('breaking');
    expect(byKey(diffContentTypes([widened], [target]), 'contentType:change:post')!.impact).toBe('review');
  });

  it('orders content-type items and keys them uniquely', () => {
    const items = diffContentTypes([type('a', [field({ id: 'x' })]), type('b', [])], [type('b', [field({ id: 'y' })])]);
    // a is new (add), b changed (dropped field y)
    expect(byKey(items, 'contentType:add:a')).toBeTruthy();
    expect(byKey(items, 'contentType:change:b')).toBeTruthy();
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
  });
});
