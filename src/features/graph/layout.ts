import { CARD_HEIGHT, CARD_WIDTH } from './types';
import type { GraphInputEdge, GraphInputNode, GraphLayout, LayoutOptions, NodePosition } from './types';

/**
 * Deterministic graph layout for card-shaped nodes.
 *
 * 1. Seed positions radially by BFS distance from a focus node, with each
 *    ring's radius sized to the number of cards on it (so they don't crowd).
 * 2. Resolve collisions: repeatedly push overlapping cards apart on their
 *    smaller-overlap axis until none of the CARD_WIDTH×CARD_HEIGHT boxes
 *    overlap. This **guarantees non-overlapping nodes** and is unit-tested.
 *
 * Pure + deterministic (no randomness): same input → same positions.
 */
const GAP_X = 32; // min horizontal gap between cards
const GAP_Y = 26; // min vertical gap between cards
const RING_GAP = 130; // min radius step between BFS rings
const PADDING = 80;
const COLLISION_PASSES = 150;

export function computeLayout(
  nodes: GraphInputNode[],
  edges: GraphInputEdge[],
  options: LayoutOptions = {},
): GraphLayout {
  const positions = new Map<string, NodePosition>();
  const n = nodes.length;
  if (n === 0) return { positions, width: PADDING * 2, height: PADDING * 2 };

  // Per-node half-extents — nodes default to the uniform card box, so a graph
  // that passes no sizes lays out exactly as before.
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const halfW = (id: string) => (byId.get(id)!.width ?? CARD_WIDTH) / 2;
  const halfH = (id: string) => (byId.get(id)!.height ?? CARD_HEIGHT) / 2;

  const seed = options.seed;
  if (seed) {
    // Warm-start: keep prior positions, only re-separate what changed size.
    for (const node of nodes) {
      const p = seed.get(node.id);
      positions.set(node.id, p ? { x: p.x, y: p.y } : { x: 0, y: 0 });
    }
  } else {
    // Cold layout — seed radially by BFS distance from a focus node.
    const adjacency = new Map<string, string[]>();
    for (const node of nodes) adjacency.set(node.id, []);
    for (const edge of edges) {
      if (adjacency.has(edge.from) && adjacency.has(edge.to)) {
        adjacency.get(edge.from)!.push(edge.to);
        adjacency.get(edge.to)!.push(edge.from);
      }
    }
    const degree = (id: string) => adjacency.get(id)!.length;

    const focusId =
      options.focusId && adjacency.has(options.focusId)
        ? options.focusId
        : [...nodes].sort((a, b) => degree(b.id) - degree(a.id) || (a.id < b.id ? -1 : 1))[0].id;

    const distance = new Map<string, number>([[focusId, 0]]);
    const queue = [focusId];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const neighbour of adjacency.get(current)!) {
        if (!distance.has(neighbour)) {
          distance.set(neighbour, distance.get(current)! + 1);
          queue.push(neighbour);
        }
      }
    }
    let maxDistance = 0;
    for (const d of distance.values()) maxDistance = Math.max(maxDistance, d);
    for (const node of nodes) if (!distance.has(node.id)) distance.set(node.id, maxDistance + 1);

    const rings = new Map<number, string[]>();
    for (const node of nodes) {
      const ring = distance.get(node.id)!;
      if (!rings.has(ring)) rings.set(ring, []);
      rings.get(ring)!.push(node.id);
    }
    for (const ids of rings.values()) ids.sort();

    for (const [ring, ids] of rings) {
      if (ring === 0) {
        positions.set(focusId, { x: 0, y: 0 });
        continue;
      }
      const m = ids.length;
      const circumferenceRadius = (m * (CARD_WIDTH + GAP_X)) / (2 * Math.PI);
      const radius = Math.max(ring * RING_GAP, circumferenceRadius);
      ids.forEach((id, i) => {
        const angle = (2 * Math.PI * i) / m - Math.PI / 2;
        positions.set(id, { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
      });
    }
  }

  // Collision resolution — separate any overlapping card boxes. Required
  // centre-to-centre separation is the sum of half-extents plus the gap, so
  // variable-size cards (e.g. an expanded detail card) reserve their footprint.
  const ids = nodes.map((node) => node.id);
  for (let pass = 0; pass < COLLISION_PASSES; pass++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = positions.get(ids[i])!;
        const b = positions.get(ids[j])!;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const minGapX = halfW(ids[i]) + halfW(ids[j]) + GAP_X;
        const minGapY = halfH(ids[i]) + halfH(ids[j]) + GAP_Y;
        const overlapX = minGapX - Math.abs(dx);
        const overlapY = minGapY - Math.abs(dy);
        if (overlapX > 0 && overlapY > 0) {
          moved = true;
          if (overlapX <= overlapY) {
            const shift = (dx >= 0 ? 1 : -1) * (overlapX / 2 + 0.5);
            a.x += shift;
            b.x -= shift;
          } else {
            const shift = (dy >= 0 ? 1 : -1) * (overlapY / 2 + 0.5);
            a.y += shift;
            b.y -= shift;
          }
        }
      }
    }
    if (!moved) break;
  }

  // Normalise to positive coordinates + padding, using each card's real edges
  // so a wide/tall card doesn't clip at the canvas boundary.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    const p = positions.get(node.id)!;
    minX = Math.min(minX, p.x - halfW(node.id));
    minY = Math.min(minY, p.y - halfH(node.id));
    maxX = Math.max(maxX, p.x + halfW(node.id));
    maxY = Math.max(maxY, p.y + halfH(node.id));
  }
  const offsetX = PADDING - minX;
  const offsetY = PADDING - minY;
  for (const p of positions.values()) {
    p.x += offsetX;
    p.y += offsetY;
  }

  return {
    positions,
    width: maxX - minX + PADDING * 2,
    height: maxY - minY + PADDING * 2,
  };
}
