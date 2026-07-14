import { deriveActivity } from '../activity';
import { buildGraph, findCycles, findOrphans } from '../graph';
import type { SpaceOverview } from '../types';
import { useAsync, type AsyncState } from './useAsync';
import { useStrataData } from './useStrataData';

/**
 * Loads the real Overview rollup: entry/asset/content-type counts, the
 * content-integrity signals from the indexer (orphans, cycles, unused assets),
 * a recent-activity feed, and the current health snapshot.
 */
export function useSpaceOverview(): AsyncState<SpaceOverview> {
  const client = useStrataData();

  return useAsync<SpaceOverview>(async () => {
    const [entries, assets, contentTypes] = await Promise.all([
      client.getEntries(),
      client.getAssets(),
      client.getContentTypes(),
    ]);
    const graph = buildGraph(entries, assets);
    const orphans = findOrphans(graph);

    return {
      counts: {
        entries: entries.length,
        assets: assets.length,
        contentTypes: contentTypes.length,
        published: entries.filter((e) => e.published).length,
      },
      attention: {
        orphans: orphans.filter((n) => n.kind === 'entry').length,
        cycles: findCycles(graph).length,
        unusedAssets: orphans.filter((n) => n.kind === 'asset').length,
      },
      activity: deriveActivity(entries, assets, 8),
      health: client.getHealth(),
    };
  }, [client]);
}
