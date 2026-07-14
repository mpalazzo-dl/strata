import { PageAppSDK } from '@contentful/app-sdk';
import { Button, Flex, Heading, Note, Spinner, Text, TextInput } from '@contentful/f36-components';
import { useSDK } from '@contentful/react-apps-toolkit';
import { css } from 'emotion';
import { ReactNode, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fuzzyFilter, getCommand } from '../../../commands';
import { neighborhood, useContentModel, useSpaceGraph } from '../../../data';
import type { ContentModelGraph, ContentTypeField, ReferenceGraph, SpaceGraphModel } from '../../../data';
import { GraphCanvas, computeLayout } from '../../../graph';
import type { GraphInputEdge, GraphInputNode, NodeEmphasis, NodeRow } from '../../../graph';
import CommandFlow from '../../command/CommandFlow';
import { useShell } from '../../context/ShellContext';

type Mode = 'model' | 'instances';

/** The Model | Instances switch, rendered into each mode's header. */
const ModeToggle = ({ mode, setMode }: { mode: Mode; setMode: (m: Mode) => void }) => (
  <Flex gap="spacing2Xs">
    <Button size="small" variant={mode === 'model' ? 'primary' : 'secondary'} onClick={() => setMode('model')}>
      Model
    </Button>
    <Button size="small" variant={mode === 'instances' ? 'primary' : 'secondary'} onClick={() => setMode('instances')}>
      Instances
    </Button>
  </Flex>
);

/**
 * The reference graph view. Two modes over the same generic renderer:
 * - **Model** (default): the content model — types + reference-field edges,
 *   like Contentful's Visual Modeler. Small, meaningful, the "what is my schema".
 * - **Instances** (F4.1–4.5): the entry/asset reference graph + its integrity
 *   saved views (orphans/cycles/unused) and run-on-selection.
 */
const GraphView = () => {
  const { scope } = useShell();
  const [searchParams] = useSearchParams();

  // Arriving focused on a specific entry (sidebar `show-graph`, `?focus=`) opens
  // Instances; otherwise the content model is the more useful default.
  const initialMode: Mode = searchParams.get('focus') || scope.type === 'entry' ? 'instances' : 'model';
  const [mode, setMode] = useState<Mode>(initialMode);

  const toggle = <ModeToggle mode={mode} setMode={setMode} />;
  return mode === 'model' ? <ModelGraph modeToggle={toggle} /> : <InstancesGraph modeToggle={toggle} />;
};

export default GraphView;

// ─────────────────────────────────────────────────────────────────────────────
// Model mode — the content-model visualizer
// ─────────────────────────────────────────────────────────────────────────────

const EXPANDED_WIDTH = 264;
const HEADER_HEIGHT = 44;
const ROW_HEIGHT = 22;
const MAX_ROWS = 12; // cap inline rows so the expanded card's footprint stays bounded

const FRIENDLY_TYPE: Record<string, string> = {
  Symbol: 'Short text',
  Text: 'Long text',
  RichText: 'Rich text',
  Integer: 'Number',
  Number: 'Decimal',
  Boolean: 'Boolean',
  Date: 'Date & time',
  Location: 'Location',
  Object: 'JSON object',
};

/** Human-readable field type, mirroring Contentful's field editor labels. */
function fieldTypeLabel(f: ContentTypeField): string {
  if (f.linkType === 'Entry') return f.isArray ? 'References, many' : 'Reference';
  if (f.linkType === 'Asset') return f.isArray ? 'Media, many' : 'Media';
  if (f.isArray) return 'List';
  return FRIENDLY_TYPE[f.type] ?? f.type;
}

/** Build the compact type cards + type→type edges (selection handled separately). */
function buildModelInput(
  model: ContentModelGraph,
  focusId: string | null,
  filter: string,
): { nodes: GraphInputNode[]; edges: GraphInputEdge[]; total: number } {
  let ids = [...model.nodes.keys()];
  const total = ids.length;
  if (filter.trim()) {
    ids = fuzzyFilter(filter, ids, (id) => model.nodes.get(id)?.name ?? id, total);
  }
  const idSet = new Set(ids);

  const nodes: GraphInputNode[] = ids.map((id) => {
    const t = model.nodes.get(id)!;
    const emphasis: NodeEmphasis = id === focusId ? 'focus' : 'normal';
    return {
      id,
      label: t.name,
      kind: 'entry',
      emphasis,
      subtitle: `${t.fieldCount} field${t.fieldCount === 1 ? '' : 's'}`,
      meta: t.refFieldCount > 0 ? `${t.refFieldCount} ref${t.refFieldCount === 1 ? '' : 's'}` : undefined,
    };
  });

  const edges: GraphInputEdge[] = [];
  for (const e of model.edges) {
    if (idSet.has(e.from) && idSet.has(e.to)) edges.push({ from: e.from, to: e.to });
  }
  return { nodes, edges, total };
}

/** The selected type's fields as inline detail rows (capped; rest via the inspector). */
function fieldRows(fields: ContentTypeField[]): { rows: NodeRow[]; height: number } {
  const shown = fields.slice(0, MAX_ROWS);
  const rows: NodeRow[] = shown.map((f) => ({
    label: f.name,
    value: fieldTypeLabel(f),
    accent: f.linkType === 'Entry',
  }));
  if (fields.length > shown.length) {
    rows.push({ label: `+${fields.length - shown.length} more fields` });
  }
  return { rows, height: HEADER_HEIGHT + rows.length * ROW_HEIGHT };
}

const ModelGraph = ({ modeToggle }: { modeToggle: ReactNode }) => {
  const state = useContentModel();
  const { scope, setSelection } = useShell();

  const [filter, setFilter] = useState('');
  const [focusId, setFocusId] = useState<string | null>(scope.type === 'contentType' ? scope.id : null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => () => setSelection(null), [setSelection]);

  const model = state.status === 'ready' ? state.data : null;

  const {
    nodes: baseNodes,
    edges,
    total,
  } = useMemo(
    () => (model ? buildModelInput(model, focusId, filter) : { nodes: [], edges: [], total: 0 }),
    [model, focusId, filter],
  );

  // Compact layout is stable across selection; expanding a card warm-starts from
  // it so only the selected card's neighbours nudge (no full reflow / teleport).
  const baseLayout = useMemo(
    () => computeLayout(baseNodes, edges, { focusId: focusId ?? undefined }),
    [baseNodes, edges, focusId],
  );

  const displayNodes = useMemo(() => {
    if (!selectedId || !model) return baseNodes;
    const t = model.nodes.get(selectedId);
    if (!t) return baseNodes;
    const { rows, height } = fieldRows(t.fields);
    return baseNodes.map((n) => (n.id === selectedId ? { ...n, width: EXPANDED_WIDTH, height, rows } : n));
  }, [baseNodes, selectedId, model]);

  const layout = useMemo(
    () => (selectedId ? computeLayout(displayNodes, edges, { seed: baseLayout.positions }) : baseLayout),
    [displayNodes, edges, selectedId, baseLayout],
  );

  const selectedIds = useMemo(() => (selectedId ? new Set([selectedId]) : new Set<string>()), [selectedId]);

  const handleSelect = (id: string | null) => {
    setSelectedId(id);
    if (!id || !model) {
      setSelection(null);
      return;
    }
    const t = model.nodes.get(id);
    if (!t) return;
    // The expanded card already lists fields; the inspector adds what it can't
    // show — where each reference field actually points.
    const references = t.fields
      .filter((f) => f.linkType === 'Entry')
      .map((f) => {
        const targets = f.linkContentTypes.length
          ? f.linkContentTypes.map((tid) => model.nodes.get(tid)?.name ?? tid).join(', ')
          : 'any type';
        return `${f.name} → ${targets}`;
      });
    setSelection({
      title: t.name,
      tags: [
        `${t.fieldCount} field${t.fieldCount === 1 ? '' : 's'}`,
        ...(t.refFieldCount > 0 ? [`${t.refFieldCount} ref${t.refFieldCount === 1 ? '' : 's'}`] : []),
      ],
      note: references.length ? ['References:', ...references].join('\n') : 'No outbound references.',
      actions: [{ label: 'Focus here', onClick: () => setFocusId(id) }],
    });
  };

  return (
    <Flex flexDirection="column" gap="spacingS" className={css({ height: '100%' })}>
      <Flex alignItems="center" gap="spacingS">
        <Heading marginBottom="none">Graph</Heading>
        {modeToggle}
        {model && (
          <Text fontColor="gray500" fontSize="fontSizeS">
            {model.nodes.size} content types
          </Text>
        )}
        <div className={css({ width: 180, marginLeft: 'auto' })}>
          <TextInput
            size="small"
            placeholder="Filter types…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
      </Flex>

      {focusId && (
        <Flex alignItems="center" gap="spacingXs">
          <Text fontSize="fontSizeS" fontColor="gray600">
            Focused on {model?.nodes.get(focusId)?.name ?? focusId}
          </Text>
          <Button size="small" variant="transparent" onClick={() => setFocusId(null)}>
            clear focus
          </Button>
        </Flex>
      )}

      <div className={css({ flex: 1, minHeight: 0 })}>
        {state.status === 'loading' && (
          <Flex alignItems="center" gap="spacingXs" padding="spacingM">
            <Spinner size="small" />
            <Text fontColor="gray600">Reading the content model…</Text>
          </Flex>
        )}
        {state.status === 'error' && (
          <Note variant="negative" title="Couldn't read the content model">
            {state.error}
          </Note>
        )}
        {state.status === 'ready' && baseNodes.length === 0 && (
          <Note variant="neutral">{total === 0 ? 'No content types in scope.' : 'No types match the filter.'}</Note>
        )}
        {state.status === 'ready' && baseNodes.length > 0 && (
          <GraphCanvas
            layout={layout}
            nodes={displayNodes}
            edges={edges}
            selectedIds={selectedIds}
            onSelect={handleSelect}
          />
        )}
      </div>
    </Flex>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Instances mode — the entry/asset reference graph (F4.1–4.5), unchanged
// ─────────────────────────────────────────────────────────────────────────────

type SavedView = 'all' | 'orphans' | 'cycles' | 'unused';

/** Flagged nodes + their 1-hop neighbours, so problem nodes show in context. */
function expandWithNeighbours(graph: ReferenceGraph, ids: Set<string>): Set<string> {
  const out = new Set(ids);
  for (const id of ids) {
    for (const e of graph.outEdges.get(id) ?? []) out.add(e.to);
    for (const e of graph.inEdges.get(id) ?? []) out.add(e.from);
  }
  return out;
}

const MAX_NODES = 300;

/** Turn the data-layer graph + current view state into renderable nodes/edges. */
function buildInput(
  model: SpaceGraphModel | null,
  view: SavedView,
  focusId: string | null,
  depth: number,
  filter: string,
): { nodes: GraphInputNode[]; edges: GraphInputEdge[]; total: number } {
  if (!model) return { nodes: [], edges: [], total: 0 };
  const graph = model.graph;

  let visible: Set<string>;
  if (view === 'orphans') visible = expandWithNeighbours(graph, model.orphanIds);
  else if (view === 'cycles') visible = new Set(model.cycleIds);
  else if (view === 'unused') visible = new Set(model.unusedAssetIds);
  else visible = new Set(graph.nodes.keys());

  if (focusId && graph.nodes.has(focusId)) {
    const around = neighborhood(graph, focusId, depth);
    visible = new Set([...visible].filter((id) => around.has(id)));
    visible.add(focusId);
  }

  // F4.4 — query-driven: fuzzy-filter the visible nodes by title.
  let idList = [...visible];
  if (filter.trim()) {
    idList = fuzzyFilter(filter, idList, (id) => graph.nodes.get(id)?.title ?? id, MAX_NODES);
  }

  const total = idList.length;
  const ids = idList.slice(0, MAX_NODES);
  const idSet = new Set(ids);

  const nodes: GraphInputNode[] = ids.map((id) => {
    const node = graph.nodes.get(id)!;
    const flagged = model.orphanIds.has(id) || model.cycleIds.has(id) || model.unusedAssetIds.has(id);
    const emphasis: NodeEmphasis = id === focusId ? 'focus' : flagged ? 'warn' : 'normal';
    const inbound = graph.inEdges.get(id)?.length ?? 0;
    const outbound = graph.outEdges.get(id)?.length ?? 0;
    return {
      id,
      label: node.title,
      kind: node.kind,
      emphasis,
      subtitle: node.kind === 'asset' ? 'asset' : (node.contentTypeId ?? 'entry'),
      meta: `${inbound} in · ${outbound} out`,
    };
  });

  const edges: GraphInputEdge[] = [];
  for (const id of ids) {
    for (const e of graph.outEdges.get(id) ?? []) {
      if (idSet.has(e.to)) edges.push({ from: e.from, to: e.to });
    }
  }

  return { nodes, edges, total };
}

const viewLabel = (view: SavedView, model: SpaceGraphModel | null): string => {
  if (!model) return view;
  switch (view) {
    case 'orphans':
      return `Orphans ${model.orphanIds.size}`;
    case 'cycles':
      return `Cycles ${model.cycleIds.size}`;
    case 'unused':
      return `Unused assets ${model.unusedAssetIds.size}`;
    default:
      return 'All';
  }
};

const InstancesGraph = ({ modeToggle }: { modeToggle: ReactNode }) => {
  const state = useSpaceGraph();
  const sdk = useSDK<PageAppSDK>();
  const { scope, setSelection } = useShell();
  const [searchParams] = useSearchParams();

  const savedParam = searchParams.get('saved');
  const initialView: SavedView =
    savedParam === 'orphans' || savedParam === 'cycles' || savedParam === 'unused' ? savedParam : 'all';
  const initialFocus = searchParams.get('focus') || (scope.type === 'entry' ? scope.id : null);

  const [view, setView] = useState<SavedView>(initialView);
  const [focusId, setFocusId] = useState<string | null>(initialFocus);
  const [depth, setDepth] = useState(2);
  const [filter, setFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // F4.5 — multi-select + run on selection.
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [runCmdId, setRunCmdId] = useState<string | null>(null);

  useEffect(() => () => setSelection(null), [setSelection]);

  const model = state.status === 'ready' ? state.data : null;
  const { nodes, edges, total } = useMemo(
    () => buildInput(model, view, focusId, depth, filter),
    [model, view, focusId, depth, filter],
  );
  const layout = useMemo(() => computeLayout(nodes, edges, { focusId: focusId ?? undefined }), [nodes, edges, focusId]);

  const selectedIds = useMemo(
    () => (selectMode ? selected : selectedId ? new Set([selectedId]) : new Set<string>()),
    [selectMode, selected, selectedId],
  );

  const handleSelect = (id: string | null) => {
    if (selectMode) {
      if (!id) return;
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      return;
    }
    setSelectedId(id);
    if (!id || !model) {
      setSelection(null);
      return;
    }
    const node = model.graph.nodes.get(id);
    if (!node) return;
    const inbound = model.graph.inEdges.get(id)?.length ?? 0;
    const outbound = model.graph.outEdges.get(id)?.length ?? 0;
    setSelection({
      title: node.title,
      tags: [node.kind, ...(node.contentTypeId ? [node.contentTypeId] : [])],
      note: `${inbound} referencing · ${outbound} references out`,
      actions: [
        {
          label: 'Focus here',
          onClick: () => {
            setView('all');
            setFocusId(id);
          },
        },
        {
          label: 'Open in Contentful ↗',
          onClick: () => (node.kind === 'asset' ? sdk.navigator.openAsset(id) : sdk.navigator.openEntry(id)),
        },
      ],
    });
  };

  const selectView = (v: SavedView) => {
    setView(v);
    setFocusId(null);
    setSelectedId(null);
    setSelection(null);
  };

  const toggleSelectMode = () => {
    setSelectMode((v) => !v);
    setSelected(new Set());
    setSelectedId(null);
    setSelection(null);
  };

  const unpublishSelectionCmd = getCommand('unpublish-selection');
  const publishSelectionCmd = getCommand('publish-selection');
  const runCmd = runCmdId ? getCommand(runCmdId) : undefined;

  return (
    <Flex flexDirection="column" gap="spacingS" className={css({ height: '100%' })}>
      <Flex alignItems="center" gap="spacingS">
        <Heading marginBottom="none">Graph</Heading>
        {modeToggle}
        {model && (
          <Text fontColor="gray500" fontSize="fontSizeS">
            {model.graph.nodes.size} nodes
          </Text>
        )}
        <div className={css({ width: 180, marginLeft: 'auto' })}>
          <TextInput
            size="small"
            placeholder="Filter nodes…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
        <Button size="small" variant={selectMode ? 'primary' : 'secondary'} onClick={toggleSelectMode}>
          ▣ Select
        </Button>
        <Flex gap="spacing2Xs">
          {(['all', 'orphans', 'cycles', 'unused'] as SavedView[]).map((v) => (
            <Button key={v} size="small" variant={v === view ? 'primary' : 'secondary'} onClick={() => selectView(v)}>
              {viewLabel(v, model)}
            </Button>
          ))}
        </Flex>
      </Flex>

      {selectMode && selected.size > 0 && (
        <Flex alignItems="center" gap="spacingXs">
          <Text fontWeight="fontWeightMedium">{selected.size} selected</Text>
          {publishSelectionCmd && (
            <Button size="small" variant="positive" onClick={() => setRunCmdId('publish-selection')}>
              Publish selection →
            </Button>
          )}
          {unpublishSelectionCmd && (
            <Button size="small" variant="negative" onClick={() => setRunCmdId('unpublish-selection')}>
              Unpublish selection →
            </Button>
          )}
          <Button size="small" variant="transparent" onClick={() => setSelected(new Set())}>
            clear
          </Button>
        </Flex>
      )}

      {focusId && !selectMode && (
        <Flex alignItems="center" gap="spacingXs">
          <Text fontSize="fontSizeS" fontColor="gray600">
            Focused on {model?.graph.nodes.get(focusId)?.title ?? focusId}
          </Text>
          <Button size="small" variant="transparent" onClick={() => setFocusId(null)}>
            clear focus
          </Button>
          <Text fontSize="fontSizeS" fontColor="gray500">
            depth
          </Text>
          {[1, 2, 3].map((d) => (
            <Button key={d} size="small" variant={d === depth ? 'primary' : 'secondary'} onClick={() => setDepth(d)}>
              {d}
            </Button>
          ))}
        </Flex>
      )}

      <div className={css({ flex: 1, minHeight: 0 })}>
        {state.status === 'loading' && (
          <Flex alignItems="center" gap="spacingXs" padding="spacingM">
            <Spinner size="small" />
            <Text fontColor="gray600">Indexing references…</Text>
          </Flex>
        )}
        {state.status === 'error' && (
          <Note variant="negative" title="Couldn't build the graph">
            {state.error}
          </Note>
        )}
        {state.status === 'ready' && nodes.length === 0 && (
          <Note variant="neutral">Nothing to show for this view.</Note>
        )}
        {state.status === 'ready' && nodes.length > 0 && (
          <Flex flexDirection="column" gap="spacing2Xs" className={css({ height: '100%' })}>
            {total > nodes.length && (
              <Text fontColor="gray500" fontSize="fontSizeS">
                Showing {nodes.length} of {total} nodes — narrow with a saved view, focus, or filter.
              </Text>
            )}
            <GraphCanvas
              layout={layout}
              nodes={nodes}
              edges={edges}
              selectedIds={selectedIds}
              onSelect={handleSelect}
            />
          </Flex>
        )}
      </div>

      {/* F4.5 — run a command on the selection, through the same runner + jobs. */}
      {runCmd && (
        <CommandFlow
          command={runCmd}
          selection={[...selected]}
          onClose={() => {
            setRunCmdId(null);
            setSelected(new Set());
          }}
        />
      )}
    </Flex>
  );
};
