import { buildGraph, findCycles, findOrphans } from '../graph';
import type { ReferenceGraph } from '../graph';
import { useAsync, type AsyncState } from './useAsync';
import { useStrataData } from './useStrataData';

export interface SpaceGraphModel {
  graph: ReferenceGraph;
  /** Entry ids with no inbound references. */
  orphanIds: Set<string>;
  /** Asset ids nothing references. */
  unusedAssetIds: Set<string>;
  /** Node ids that participate in a reference cycle. */
  cycleIds: Set<string>;
}

/**
 * Loads the whole-space reference graph (entries + assets, in scope) plus the
 * derived integrity signals the Graph view needs for its saved views.
 */
export function useSpaceGraph(): AsyncState<SpaceGraphModel> {
  const client = useStrataData();

  return useAsync<SpaceGraphModel>(async () => {
    const [entries, assets] = await Promise.all([client.getEntries(), client.getAssets()]);
    const graph = buildGraph(entries, assets);
    const orphans = findOrphans(graph);
    return {
      graph,
      orphanIds: new Set(orphans.filter((n) => n.kind === 'entry').map((n) => n.id)),
      unusedAssetIds: new Set(orphans.filter((n) => n.kind === 'asset').map((n) => n.id)),
      cycleIds: new Set(findCycles(graph).flat()),
    };
  }, [client]);
}
