/**
 * F0.2 — the space indexer.
 *
 * Builds an in-memory reference graph from normalized records (nodes = entries
 * + assets, edges = references) and derives the signals features need:
 * orphans (nothing links to them), cycles, and blast-radius (everything that
 * transitively references a node — what breaks if it changes/unpublishes).
 */
import type { AssetRecord, EntryRecord } from './types';

export interface GraphNode {
  id: string;
  kind: 'entry' | 'asset';
  title: string;
  contentTypeId: string | null;
}

export interface GraphEdge {
  from: string;
  to: string;
  field: string;
}

export interface ReferenceGraph {
  nodes: Map<string, GraphNode>;
  /** node id → edges leaving it (things it references). */
  outEdges: Map<string, GraphEdge[]>;
  /** node id → edges entering it (things that reference it). */
  inEdges: Map<string, GraphEdge[]>;
}

export function buildGraph(entries: EntryRecord[], assets: AssetRecord[]): ReferenceGraph {
  const nodes = new Map<string, GraphNode>();
  const outEdges = new Map<string, GraphEdge[]>();
  const inEdges = new Map<string, GraphEdge[]>();

  for (const e of entries) {
    nodes.set(e.id, { id: e.id, kind: 'entry', title: e.title, contentTypeId: e.contentTypeId });
  }
  for (const a of assets) {
    nodes.set(a.id, { id: a.id, kind: 'asset', title: a.title, contentTypeId: null });
  }

  const pushEdge = (map: Map<string, GraphEdge[]>, key: string, edge: GraphEdge) => {
    const list = map.get(key);
    if (list) list.push(edge);
    else map.set(key, [edge]);
  };

  for (const e of entries) {
    for (const ref of e.refs) {
      // Only edges between nodes we actually indexed (respect observation scope).
      if (!nodes.has(ref.targetId)) continue;
      const edge: GraphEdge = { from: e.id, to: ref.targetId, field: ref.field };
      pushEdge(outEdges, e.id, edge);
      pushEdge(inEdges, ref.targetId, edge);
    }
  }

  return { nodes, outEdges, inEdges };
}

/** Nodes nothing references. */
export function findOrphans(graph: ReferenceGraph): GraphNode[] {
  const orphans: GraphNode[] = [];
  for (const node of graph.nodes.values()) {
    if ((graph.inEdges.get(node.id)?.length ?? 0) === 0) orphans.push(node);
  }
  return orphans;
}

/** Distinct reference cycles (each returned as the ordered node ids in the loop). */
export function findCycles(graph: ReferenceGraph): string[][] {
  const cycles: string[][] = [];
  const seen = new Set<string>();
  const state = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];

  const visit = (id: string) => {
    state.set(id, 'visiting');
    stack.push(id);
    for (const edge of graph.outEdges.get(id) ?? []) {
      const next = edge.to;
      if (state.get(next) === 'visiting') {
        const cycle = stack.slice(stack.indexOf(next));
        const key = [...cycle].sort().join('|');
        if (!seen.has(key)) {
          seen.add(key);
          cycles.push(cycle);
        }
      } else if (!state.has(next)) {
        visit(next);
      }
    }
    stack.pop();
    state.set(id, 'done');
  };

  for (const id of graph.nodes.keys()) {
    if (!state.has(id)) visit(id);
  }
  return cycles;
}

/**
 * The undirected neighbourhood of `id` within `depth` hops (both inbound and
 * outbound edges). Used to focus the graph view on one node's surroundings.
 */
export function neighborhood(graph: ReferenceGraph, id: string, depth: number): Set<string> {
  const seen = new Set<string>([id]);
  let frontier = [id];
  for (let d = 0; d < depth; d++) {
    const next: string[] = [];
    for (const nodeId of frontier) {
      const around = [
        ...(graph.outEdges.get(nodeId) ?? []).map((e) => e.to),
        ...(graph.inEdges.get(nodeId) ?? []).map((e) => e.from),
      ];
      for (const nb of around) {
        if (!seen.has(nb)) {
          seen.add(nb);
          next.push(nb);
        }
      }
    }
    frontier = next;
  }
  return seen;
}

/**
 * Everything that transitively references `id` (walks inbound edges up to
 * `maxDepth`). This is the blast radius of unpublishing/deleting the node.
 */
export function blastRadius(graph: ReferenceGraph, id: string, maxDepth = Infinity): Set<string> {
  const affected = new Set<string>();
  let frontier = [id];
  let depth = 0;
  while (frontier.length > 0 && depth < maxDepth) {
    const next: string[] = [];
    for (const nodeId of frontier) {
      for (const edge of graph.inEdges.get(nodeId) ?? []) {
        if (!affected.has(edge.from)) {
          affected.add(edge.from);
          next.push(edge.from);
        }
      }
    }
    frontier = next;
    depth += 1;
  }
  return affected;
}
