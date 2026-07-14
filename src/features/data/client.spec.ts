import type { ContentTypeProps, EntryProps } from 'contentful-management';
import { describe, expect, it } from 'vitest';
import { StrataDataClient } from './client';
import type { DataSource, Page } from './types';

const ctProps = (id: string, name: string) =>
  ({ sys: { id }, name, displayField: 'title', fields: [] }) as unknown as ContentTypeProps;

const entryProps = (id: string, contentTypeId: string) =>
  ({
    sys: {
      id,
      updatedAt: '2026-01-01T00:00:00Z',
      contentType: { sys: { id: contentTypeId } },
      publishedVersion: 1,
    },
    fields: { title: { 'en-US': id } },
  }) as unknown as EntryProps;

function fakeSource(entriesByType: Record<string, EntryProps[]>, contentTypes: ContentTypeProps[]): DataSource {
  const all = Object.values(entriesByType).flat();
  const page = <T>(pool: T[], skip = 0, limit = 100): Page<T> => ({
    items: pool.slice(skip, skip + limit),
    total: pool.length,
    skip,
    limit,
  });
  return {
    fetchContentTypes: async () => contentTypes,
    fetchEntries: async (q) => {
      if (q.linksToEntry) {
        // Entries that reference the given id (fake: those whose title starts with 'ref-').
        return page(
          all.filter((e) => e.sys.id.startsWith('ref-')),
          q.skip,
          q.limit,
        );
      }
      return page(q.contentTypeId ? (entriesByType[q.contentTypeId] ?? []) : all, q.skip, q.limit);
    },
    fetchAssets: async (q) => page([], q.skip, q.limit),
    fetchEntry: async (id) => all.find((e) => e.sys.id === id) ?? null,
    unpublishEntry: async () => {},
    publishEntry: async () => {},
  };
}

const contentTypes = [ctProps('page', 'Page'), ctProps('blog', 'Blog')];
const source = fakeSource(
  { page: [entryProps('p1', 'page'), entryProps('p2', 'page')], blog: [entryProps('b1', 'blog')] },
  contentTypes,
);

describe('StrataDataClient', () => {
  it('returns all in-scope entries when scope is "all"', async () => {
    const client = new StrataDataClient({ source, scope: { contentTypes: 'all' } });
    expect((await client.getEntries()).map((e) => e.id).sort()).toEqual(['b1', 'p1', 'p2']);
  });

  it('filters content types and entries by scope', async () => {
    const client = new StrataDataClient({ source, scope: { contentTypes: ['blog'] } });
    expect((await client.getContentTypes()).map((c) => c.id)).toEqual(['blog']);
    expect((await client.getEntries()).map((e) => e.id)).toEqual(['b1']);
  });

  it('records request telemetry into the health snapshot', async () => {
    const client = new StrataDataClient({ source, scope: { contentTypes: 'all' } });
    await client.getEntries();
    const health = client.getHealth();
    expect(health.requestCount).toBeGreaterThan(0);
    expect(health.errorRate).toBe(0);
    expect(health.cmaP95Ms).not.toBeNull();
  });

  it('surfaces errors in the health snapshot', async () => {
    const failing: DataSource = {
      ...source,
      fetchContentTypes: async () => {
        throw new Error('boom');
      },
    };
    const client = new StrataDataClient({ source: failing, scope: { contentTypes: 'all' } });
    await expect(client.getContentTypes()).rejects.toThrow('boom');
    expect(client.getHealth().lastError).toBe('boom');
    expect(client.getHealth().errorRate).toBeGreaterThan(0);
  });

  it('gets a single entry as a normalized record', async () => {
    const client = new StrataDataClient({ source, scope: { contentTypes: 'all' } });
    expect((await client.getEntry('p1'))?.id).toBe('p1');
    expect(await client.getEntry('missing')).toBeNull();
  });

  it('counts referencing entries via links_to_entry', async () => {
    const withRefs = fakeSource(
      { page: [entryProps('p1', 'page'), entryProps('ref-a', 'page'), entryProps('ref-b', 'page')] },
      [ctProps('page', 'Page')],
    );
    const client = new StrataDataClient({ source: withRefs, scope: { contentTypes: 'all' } });
    expect(await client.countReferencingEntries('p1')).toBe(2);
  });

  it('caches content types (one fetch across calls)', async () => {
    let calls = 0;
    const counting: DataSource = {
      ...source,
      fetchContentTypes: async () => {
        calls += 1;
        return contentTypes;
      },
    };
    const client = new StrataDataClient({ source: counting, scope: { contentTypes: 'all' } });
    await client.getContentTypes();
    await client.getContentTypes();
    expect(calls).toBe(1);
  });
});
