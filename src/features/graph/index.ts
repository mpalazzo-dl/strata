/**
 * Public API of the graph feature — a generic reference-graph renderer.
 * The shell's GraphView adapts Contentful data into these inputs.
 */
export { computeLayout } from './layout';
export { default as GraphCanvas } from './GraphCanvas';
export type {
  GraphInputNode,
  GraphInputEdge,
  GraphLayout,
  NodePosition,
  NodeEmphasis,
  NodeRow,
  LayoutOptions,
} from './types';
