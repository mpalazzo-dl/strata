import { describe, expect, it } from 'vitest';
import { computeLayout } from './layout';
import { CARD_HEIGHT, CARD_WIDTH } from './types';
import type { GraphInputEdge, GraphInputNode, NodePosition } from './types';

const node = (id: string, kind: 'entry' | 'asset' = 'entry'): GraphInputNode => ({ id, label: id, kind });
const edge = (from: string, to: string): GraphInputEdge => ({ from, to });

/** True if two card boxes (CARD_WIDTH×CARD_HEIGHT, centred) overlap. */
const overlap = (a: NodePosition, b: NodePosition) =>
  Math.abs(a.x - b.x) < CARD_WIDTH && Math.abs(a.y - b.y) < CARD_HEIGHT;

const assertNoOverlap = (nodes: GraphInputNode[], edges: GraphInputEdge[]) => {
  const layout = computeLayout(nodes, edges);
  const points = nodes.map((n) => layout.positions.get(n.id)!);
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      expect(overlap(points[i], points[j])).toBe(false);
    }
  }
};

describe('computeLayout', () => {
  it('handles an empty graph', () => {
    const layout = computeLayout([], []);
    expect(layout.positions.size).toBe(0);
    expect(layout.width).toBeGreaterThan(0);
  });

  it('positions every node', () => {
    const nodes = [node('a'), node('b'), node('c')];
    const layout = computeLayout(nodes, [edge('a', 'b')]);
    for (const n of nodes) expect(layout.positions.get(n.id)).toBeTruthy();
  });

  it('never overlaps cards — dense star (many nodes on one ring)', () => {
    const nodes = Array.from({ length: 40 }, (_, i) => node(`n${i}`));
    const edges = nodes.slice(1).map((n) => edge('n0', n.id));
    assertNoOverlap(nodes, edges);
  });

  it('never overlaps cards — chain + disconnected nodes', () => {
    const nodes = Array.from({ length: 30 }, (_, i) => node(`n${i}`));
    const edges = nodes.slice(1, 20).map((n, i) => edge(`n${i}`, n.id)); // n0..n19 chain, rest disconnected
    assertNoOverlap(nodes, edges);
  });

  it('is deterministic', () => {
    const nodes = [node('a'), node('b'), node('c'), node('d')];
    const edges = [edge('a', 'b'), edge('b', 'c'), edge('c', 'd')];
    const first = computeLayout(nodes, edges);
    const second = computeLayout(nodes, edges);
    expect([...first.positions.entries()]).toEqual([...second.positions.entries()]);
  });

  it('never overlaps when one node is much taller (an expanded detail card)', () => {
    const nodes: GraphInputNode[] = Array.from({ length: 40 }, (_, i) => node(`n${i}`));
    // n0 is the expanded card: taller + wider, like a selected type listing fields.
    nodes[0] = { ...nodes[0], width: 240, height: 300 };
    const edges = nodes.slice(1).map((n) => edge('n0', n.id));
    const layout = computeLayout(nodes, edges);
    const box = (id: string) => ({
      p: layout.positions.get(id)!,
      hw: (nodes.find((n) => n.id === id)!.width ?? CARD_WIDTH) / 2,
      hh: (nodes.find((n) => n.id === id)!.height ?? CARD_HEIGHT) / 2,
    });
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = box(nodes[i].id);
        const b = box(nodes[j].id);
        const overlapping = Math.abs(a.p.x - b.p.x) < a.hw + b.hw && Math.abs(a.p.y - b.p.y) < a.hh + b.hh;
        expect(overlapping).toBe(false);
      }
    }
  });

  it('warm-starts from a seed without re-running the radial layout', () => {
    const nodes = [node('a'), node('b')];
    const seed = new Map([
      ['a', { x: 100, y: 100 }],
      ['b', { x: 400, y: 100 }], // far apart — no collision, so positions only shift by normalise offset
    ]);
    const layout = computeLayout(nodes, [edge('a', 'b')], { seed });
    // Relative spacing from the seed is preserved (b stays 300px right of a).
    const a = layout.positions.get('a')!;
    const b = layout.positions.get('b')!;
    expect(b.x - a.x).toBeCloseTo(300);
    expect(a.y).toBeCloseTo(b.y);
  });
});
