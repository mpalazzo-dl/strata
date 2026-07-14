/**
 * Graph feature (F4) — a generic, data-agnostic reference-graph renderer.
 *
 * It knows how to lay out and draw nodes + edges; it does NOT know about
 * Contentful. The shell's GraphView adapts the data feature's `ReferenceGraph`
 * into these generic inputs. Keeps this feature a leaf (no other-feature deps).
 */
export type NodeEmphasis = 'focus' | 'warn' | 'normal';

/** Rendered card size (also the collision box the layout keeps apart). */
export const CARD_WIDTH = 176;
export const CARD_HEIGHT = 48;

/** One label/value detail line rendered inside an expanded card (e.g. a field). */
export interface NodeRow {
  label: string;
  value?: string;
  /** Render with emphasis (e.g. a reference field). */
  accent?: boolean;
}

export interface GraphInputNode {
  id: string;
  label: string;
  kind: 'entry' | 'asset';
  emphasis?: NodeEmphasis;
  /** Sub-line: content type (or 'asset'). */
  subtitle?: string;
  /** Sub-line meta, e.g. "3 in · 2 out". */
  meta?: string;
  /** Override card width; defaults to CARD_WIDTH. */
  width?: number;
  /** Override card height; defaults to CARD_HEIGHT. Used by expanded detail cards. */
  height?: number;
  /** Detail rows rendered inside the card (e.g. an expanded type's field list). */
  rows?: NodeRow[];
}

export interface GraphInputEdge {
  from: string;
  to: string;
}

export interface NodePosition {
  x: number;
  y: number;
}

export interface GraphLayout {
  positions: Map<string, NodePosition>;
  width: number;
  height: number;
}

export interface LayoutOptions {
  /** Node placed at the centre; defaults to the highest-degree node. */
  focusId?: string;
  /**
   * Warm-start positions. When provided, the BFS/ring seed is skipped and only
   * collision resolution runs from these coordinates — so an already-laid-out
   * graph stays put and only re-separates where a node changed size (e.g. a card
   * expanded on select). Nodes missing from the seed fall back to the origin.
   */
  seed?: Map<string, NodePosition>;
  /** Distance between concentric rings. */
  ringRadius?: number;
  padding?: number;
}
