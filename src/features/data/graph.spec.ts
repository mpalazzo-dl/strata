import { describe, expect, it } from 'vitest';
import { blastRadius, buildGraph, findCycles, findOrphans, neighborhood } from './graph';
import type { AssetRecord, EntryRecord, ReferenceLink } from './types';

const ref = (targetId: string, targetType: 'Entry' | 'Asset' = 'Entry'): ReferenceLink => ({
  field: 'link',
  targetId,
  targetType,
});

const entry = (id: string, refs: ReferenceLink[] = []): EntryRecord => ({
  id,
  contentTypeId: 'page',
  title: id,
  updatedAt: '2026-01-01T00:00:00Z',
  updatedBy: null,
  published: true,
  archived: false,
  refs,
});

const asset = (id: string): AssetRecord => ({
  id,
  title: id,
  fileName: null,
  updatedAt: '2026-01-01T00:00:00Z',
  updatedBy: null,
  published: true,
});

describe('space indexer (graph)', () => {
  it('builds edges only between indexed nodes (respects scope)', () => {
    const graph = buildGraph([entry('home', [ref('hero', 'Asset'), ref('missing')]), entry('news')], [asset('hero')]);
    expect(graph.nodes.size).toBe(3);
    expect(graph.outEdges.get('home')?.length).toBe(1); // 'missing' dropped
    expect(graph.inEdges.get('hero')?.length).toBe(1);
  });

  it('finds orphans (nodes with no inbound references)', () => {
    const graph = buildGraph([entry('home', [ref('hero', 'Asset')]), entry('orphan')], [asset('hero')]);
    expect(
      findOrphans(graph)
        .map((n) => n.id)
        .sort(),
    ).toEqual(['home', 'orphan']);
  });

  it('detects reference cycles', () => {
    const graph = buildGraph([entry('a', [ref('b')]), entry('b', [ref('c')]), entry('c', [ref('a')])], []);
    const cycles = findCycles(graph);
    expect(cycles.length).toBe(1);
    expect([...cycles[0]].sort()).toEqual(['a', 'b', 'c']);
  });

  it('computes blast radius (everything that transitively references a node)', () => {
    const graph = buildGraph([entry('home', [ref('hero', 'Asset')]), entry('news', [ref('home')])], [asset('hero')]);
    expect([...blastRadius(graph, 'hero')].sort()).toEqual(['home', 'news']);
    expect([...blastRadius(graph, 'hero', 1)]).toEqual(['home']); // depth-capped
  });

  it('computes an undirected neighbourhood by depth', () => {
    const graph = buildGraph([entry('home', [ref('hero', 'Asset')]), entry('news', [ref('home')])], [asset('hero')]);
    // depth 1 around 'home' reaches its asset (out) + 'news' (in)
    expect([...neighborhood(graph, 'home', 1)].sort()).toEqual(['hero', 'home', 'news']);
    // depth 1 around 'hero' reaches only 'home'
    expect([...neighborhood(graph, 'hero', 1)].sort()).toEqual(['hero', 'home']);
  });
});
