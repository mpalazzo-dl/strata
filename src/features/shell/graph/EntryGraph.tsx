import { Flex, Note, Spinner, Text } from '@contentful/f36-components';
import { useMemo } from 'react';
import { buildGraph, neighborhood, useAsync, useStrataData } from '../../data';
import { GraphCanvas, computeLayout } from '../../graph';
import type { GraphInputEdge, GraphInputNode, NodeEmphasis } from '../../graph';

/**
 * A compact, self-contained reference graph centred on one entry — the data →
 * generic-graph mapping the full GraphView does, packaged for inline use (the
 * Dialog preview). Loads the space graph via the shared client (cached), takes
 * the entry's depth-N neighbourhood, and renders it. Selecting a node emits it
 * so the host can re-centre / open.
 */

const MAX_NODES = 60;

export interface GraphSelection {
  id: string;
  kind: 'entry' | 'asset';
  title: string;
}

interface EntryGraphProps {
  entryId: string;
  depth?: number;
  onSelect?: (sel: GraphSelection | null) => void;
}

const EntryGraph = ({ entryId, depth = 2, onSelect }: EntryGraphProps) => {
  const data = useStrataData();
  const state = useAsync(async () => {
    const [entries, assets] = await Promise.all([data.getEntries(), data.getAssets()]);
    return buildGraph(entries, assets);
  }, [data]);

  const graph = state.status === 'ready' ? state.data : null;

  const { nodes, edges } = useMemo(() => {
    if (!graph || !graph.nodes.has(entryId)) return { nodes: [] as GraphInputNode[], edges: [] as GraphInputEdge[] };
    const around = [...neighborhood(graph, entryId, depth)].slice(0, MAX_NODES);
    const idSet = new Set(around);
    const inputNodes: GraphInputNode[] = around.map((id) => {
      const n = graph.nodes.get(id)!;
      const inbound = graph.inEdges.get(id)?.length ?? 0;
      const outbound = graph.outEdges.get(id)?.length ?? 0;
      const emphasis: NodeEmphasis = id === entryId ? 'focus' : 'normal';
      return {
        id,
        label: n.title,
        kind: n.kind,
        emphasis,
        subtitle: n.kind === 'asset' ? 'asset' : (n.contentTypeId ?? 'entry'),
        meta: `${inbound} in · ${outbound} out`,
      };
    });
    const inputEdges: GraphInputEdge[] = [];
    for (const id of around)
      for (const e of graph.outEdges.get(id) ?? []) if (idSet.has(e.to)) inputEdges.push({ from: e.from, to: e.to });
    return { nodes: inputNodes, edges: inputEdges };
  }, [graph, entryId, depth]);

  const layout = useMemo(() => computeLayout(nodes, edges, { focusId: entryId }), [nodes, edges, entryId]);
  const selectedIds = useMemo(() => new Set([entryId]), [entryId]);

  if (state.status === 'loading')
    return (
      <Flex alignItems="center" gap="spacingXs">
        <Spinner size="small" />
        <Text fontColor="gray600">Building graph…</Text>
      </Flex>
    );
  if (state.status === 'error') return <Note variant="negative">{state.error}</Note>;
  if (!nodes.length)
    return (
      <Text fontColor="gray500" fontSize="fontSizeS">
        No references found for this entry.
      </Text>
    );

  return (
    <GraphCanvas
      layout={layout}
      nodes={nodes}
      edges={edges}
      selectedIds={selectedIds}
      onSelect={(id) => {
        if (!id || !graph) return onSelect?.(null);
        const n = graph.nodes.get(id);
        if (n) onSelect?.({ id, kind: n.kind, title: n.title });
      }}
    />
  );
};

export default EntryGraph;
