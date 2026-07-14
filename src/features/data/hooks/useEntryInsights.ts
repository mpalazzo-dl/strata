import type { EntryInsights } from '../types';
import { useAsync, type AsyncState } from './useAsync';
import { useStrataData } from './useStrataData';

/**
 * Real blast-radius facts for one entry: how many entries reference it
 * (`links_to_entry`), how many it references out, and last-touch metadata.
 * Used by the sidebar widget and the dialog's entry context.
 */
export function useEntryInsights(entryId: string): AsyncState<EntryInsights> {
  const client = useStrataData();

  return useAsync<EntryInsights>(async () => {
    if (!entryId) {
      return {
        referencedBy: 0,
        referencesOut: 0,
        contentTypeId: null,
        updatedAt: null,
        updatedBy: null,
        published: false,
      };
    }
    const [entry, referencedBy] = await Promise.all([
      client.getEntry(entryId),
      client.countReferencingEntries(entryId),
    ]);
    return {
      referencedBy,
      referencesOut: entry?.refs.length ?? 0,
      contentTypeId: entry?.contentTypeId ?? null,
      updatedAt: entry?.updatedAt ?? null,
      updatedBy: entry?.updatedBy ?? null,
      published: entry?.published ?? false,
    };
  }, [client, entryId]);
}
