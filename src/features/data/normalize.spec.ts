import type { AssetProps, ContentTypeProps, EntryProps } from 'contentful-management';
import { describe, expect, it } from 'vitest';
import { extractContentTypeFields, normalizeAsset, normalizeContentType, normalizeEntry } from './normalize';

const contentType = {
  sys: { id: 'page' },
  name: 'Page',
  displayField: 'title',
  fields: [{}, {}],
} as unknown as ContentTypeProps;

describe('normalize', () => {
  it('normalizes a content type', () => {
    expect(normalizeContentType(contentType)).toMatchObject({
      id: 'page',
      name: 'Page',
      displayField: 'title',
      fieldCount: 2,
    });
  });

  it('extracts content-type fields, including reference targets', () => {
    const ct = {
      sys: { id: 'post' },
      name: 'Blog Post',
      displayField: 'title',
      fields: [
        { id: 'title', name: 'Title', type: 'Symbol', required: true },
        {
          id: 'author',
          name: 'Author',
          type: 'Link',
          linkType: 'Entry',
          validations: [{ linkContentType: ['person'] }],
        },
        {
          id: 'related',
          name: 'Related',
          type: 'Array',
          items: { type: 'Link', linkType: 'Entry', validations: [{ linkContentType: ['post', 'page'] }] },
        },
      ],
    } as unknown as ContentTypeProps;

    const fields = extractContentTypeFields(ct);
    expect(fields[0]).toMatchObject({
      id: 'title',
      type: 'Symbol',
      required: true,
      isArray: false,
      linkContentTypes: [],
    });
    expect(fields[1]).toMatchObject({ id: 'author', type: 'Link', linkType: 'Entry', linkContentTypes: ['person'] });
    expect(fields[2]).toMatchObject({
      id: 'related',
      type: 'Array',
      isArray: true,
      linkType: 'Entry',
      linkContentTypes: ['post', 'page'],
    });
  });

  it('extracts title, sys flags, and refs (single + array links)', () => {
    const entry = {
      sys: {
        id: 'home',
        updatedAt: '2026-01-01T00:00:00Z',
        contentType: { sys: { id: 'page' } },
        publishedVersion: 3,
        updatedBy: { sys: { id: 'jt' } },
      },
      fields: {
        title: { 'en-US': 'Home' },
        hero: { 'en-US': { sys: { type: 'Link', linkType: 'Asset', id: 'a1' } } },
        related: {
          'en-US': [
            { sys: { type: 'Link', linkType: 'Entry', id: 'e1' } },
            { sys: { type: 'Link', linkType: 'Entry', id: 'e2' } },
          ],
        },
      },
    } as unknown as EntryProps;

    const record = normalizeEntry(entry, normalizeContentType(contentType));
    expect(record.title).toBe('Home');
    expect(record.published).toBe(true);
    expect(record.updatedBy).toBe('jt');
    expect(record.refs.map((r) => r.targetId).sort()).toEqual(['a1', 'e1', 'e2']);
  });

  it('falls back to the id when the display field is empty', () => {
    const entry = {
      sys: { id: 'x', updatedAt: 't', contentType: { sys: { id: 'page' } } },
      fields: {},
    } as unknown as EntryProps;
    expect(normalizeEntry(entry, normalizeContentType(contentType)).title).toBe('x');
  });

  it('normalizes an asset', () => {
    const asset = {
      sys: { id: 'a1', updatedAt: 't', publishedVersion: 1 },
      fields: { title: { 'en-US': 'Hero' }, file: { 'en-US': { fileName: 'hero.png' } } },
    } as unknown as AssetProps;
    expect(normalizeAsset(asset)).toMatchObject({
      id: 'a1',
      title: 'Hero',
      fileName: 'hero.png',
      published: true,
    });
  });
});
