/**
 * Content Semantics source. `unavailableSemantics` is the fallback; a **live**
 * source is built by `createSemanticsSource` from the CMA client's `raw` HTTP
 * namespace (`sdk.cma.raw`, app-identity auth) against the real Content
 * Semantics endpoints. It **auto-detects**: `status()` reads the env search
 * index and returns 'active' only when an ACTIVE index exists — otherwise (no
 * index / not master-env / no permission / not premium) any call degrades to
 * unavailable/empty, so Pillar-B rules show "needs a Content Semantics index".
 * See `docs/content-health.md`.
 */
import type { SemanticsSource, SemanticsStatus } from './types';

export const unavailableSemantics: SemanticsSource = {
  status: async () => 'unavailable',
  duplicates: async () => [],
  referenceSuggestions: async () => [],
  search: async () => [],
};

/** Minimal raw-HTTP surface — matches `sdk.cma.raw.get/post`. */
export interface SemanticsRequest {
  get<T = unknown>(url: string): Promise<T>;
  post<T = unknown>(url: string, body: unknown): Promise<T>;
}

interface SemanticItem {
  sys?: { entity?: { sys?: { id?: string } }; status?: string };
  label?: string;
}
interface SemanticList {
  items?: SemanticItem[];
}

const LABEL_SCORE: Record<string, number> = { high: 0.9, medium: 0.6, low: 0.3 };
const entityIds = (list: SemanticList | undefined): string[] =>
  (list?.items ?? []).map((i) => i.sys?.entity?.sys?.id).filter((id): id is string => typeof id === 'string');

/**
 * Build a live source. `req` absent (no `raw` on the client) ⇒ the unavailable
 * fallback. Every call is wrapped so a 4xx/permission error degrades cleanly.
 */
export function createSemanticsSource(
  req: SemanticsRequest | undefined,
  ids: { spaceId: string; environmentId: string },
): SemanticsSource {
  if (!req) return unavailableSemantics;
  const base = `/spaces/${ids.spaceId}/environments/${ids.environmentId}/semantic`;
  let statusCache: Promise<SemanticsStatus> | null = null;

  return {
    status: () => {
      if (!statusCache) {
        statusCache = (async () => {
          try {
            const res = await req.get<SemanticList>(`${base}/search-index`);
            const items = res?.items ?? [];
            if (items.some((i) => i.sys?.status === 'ACTIVE')) return 'active';
            if (items.length) return 'pending';
            return 'none';
          } catch {
            return 'unavailable';
          }
        })();
      }
      return statusCache;
    },
    duplicates: async (entryId) => {
      try {
        const res = await req.post<SemanticList>(`${base}/duplicates`, { entityId: entryId });
        return (res?.items ?? [])
          .map((i) => ({ id: i.sys?.entity?.sys?.id, score: LABEL_SCORE[i.label ?? ''] ?? 0.5 }))
          .filter((d): d is { id: string; score: number } => typeof d.id === 'string')
          .slice(0, 10);
      } catch {
        return [];
      }
    },
    referenceSuggestions: async (entryId, fieldId) => {
      try {
        const res = await req.post<SemanticList>(`${base}/reference-suggestions`, {
          entityId: entryId,
          referenceFieldId: fieldId,
        });
        return entityIds(res)
          .slice(0, 10)
          .map((id) => ({ id }));
      } catch {
        return [];
      }
    },
    search: async (query) => {
      try {
        const res = await req.post<SemanticList>(`${base}/search`, { query });
        return entityIds(res)
          .slice(0, 10)
          .map((id) => ({ id }));
      } catch {
        return [];
      }
    },
  };
}
