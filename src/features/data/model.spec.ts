import { describe, expect, it } from 'vitest';
import { buildModelGraph } from './model';
import type { ContentTypeField, ContentTypeRecord } from './types';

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

const type = (id: string, fields: ContentTypeField[]): ContentTypeRecord => ({
  id,
  name: id,
  displayField: null,
  fieldCount: fields.length,
  fields,
});

describe('buildModelGraph', () => {
  it('creates a node per content type', () => {
    const g = buildModelGraph([type('a', []), type('b', [])]);
    expect([...g.nodes.keys()].sort()).toEqual(['a', 'b']);
  });

  it('builds a type→type edge from a single reference field', () => {
    const g = buildModelGraph([
      type('post', [field({ id: 'author', type: 'Link', linkType: 'Entry', linkContentTypes: ['person'] })]),
      type('person', []),
    ]);
    expect(g.edges).toEqual([{ from: 'post', to: 'person', field: 'author' }]);
  });

  it('handles an array-of-links (many references) field', () => {
    const g = buildModelGraph([
      type('post', [
        field({ id: 'related', type: 'Array', isArray: true, linkType: 'Entry', linkContentTypes: ['post', 'page'] }),
      ]),
      type('page', []),
    ]);
    // self-reference (post→post) skipped; post→page kept.
    expect(g.edges).toEqual([{ from: 'post', to: 'page', field: 'related' }]);
  });

  it('dedupes multiple fields to the same target into one edge', () => {
    const g = buildModelGraph([
      type('post', [
        field({ id: 'author', type: 'Link', linkType: 'Entry', linkContentTypes: ['person'] }),
        field({ id: 'editor', type: 'Link', linkType: 'Entry', linkContentTypes: ['person'] }),
      ]),
      type('person', []),
    ]);
    expect(g.edges).toHaveLength(1);
    expect(g.edges[0]).toMatchObject({ from: 'post', to: 'person' });
  });

  it('drops edges to out-of-scope target types', () => {
    const g = buildModelGraph([
      type('post', [field({ id: 'author', type: 'Link', linkType: 'Entry', linkContentTypes: ['person'] })]),
    ]);
    expect(g.edges).toEqual([]); // 'person' is not in the type set
  });

  it('ignores non-reference and asset-link fields, and unconstrained refs draw no edge', () => {
    const g = buildModelGraph([
      type('post', [
        field({ id: 'title', type: 'Symbol' }),
        field({ id: 'media', type: 'Link', linkType: 'Asset', linkContentTypes: [] }),
        field({ id: 'anything', type: 'Link', linkType: 'Entry', linkContentTypes: [] }), // unconstrained
      ]),
    ]);
    expect(g.edges).toEqual([]);
    expect(g.nodes.get('post')!.refFieldCount).toBe(1); // only the Entry link counts as a ref field
  });
});
