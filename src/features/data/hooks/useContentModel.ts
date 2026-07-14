import { buildModelGraph, type ContentModelGraph } from '../model';
import { useAsync, type AsyncState } from './useAsync';
import { useStrataData } from './useStrataData';

/**
 * Loads the content **model** graph (types + their reference-field edges) the
 * Graph view's Model mode renders. `getContentTypes()` already fetches the
 * fields we need (cached); this just indexes them into type→type relationships.
 */
export function useContentModel(): AsyncState<ContentModelGraph> {
  const client = useStrataData();
  return useAsync<ContentModelGraph>(async () => buildModelGraph(await client.getContentTypes()), [client]);
}
