/**
 * Public API of the data feature (F0.1 / F0.2 / F0.5 / F0.6).
 *
 * Consumers use `useStrataData()` for a live client, or import the pure
 * functions (graph indexer, normalizers, activity) directly. The data layer
 * imports nothing from other features — it's the foundation others build on.
 */
export { StrataDataClient } from './client';
export type { StrataDataClientOptions } from './client';
export { useStrataData, useEnvClients } from './hooks/useStrataData';
export type { EnvClients } from './hooks/useStrataData';
export { useEnvironments } from './hooks/useEnvironments';
export type { EnvironmentsState } from './hooks/useEnvironments';

// View-model hooks (async loading state for the UI)
export { useAsync } from './hooks/useAsync';
export type { AsyncState } from './hooks/useAsync';
export { useSpaceOverview } from './hooks/useSpaceOverview';
export { useEntryInsights } from './hooks/useEntryInsights';
export { useSpaceGraph } from './hooks/useSpaceGraph';
export type { SpaceGraphModel } from './hooks/useSpaceGraph';
export { useContentModel } from './hooks/useContentModel';

// F0.2 — space indexer
export { buildGraph, findOrphans, findCycles, blastRadius, neighborhood } from './graph';
export type { ReferenceGraph, GraphNode, GraphEdge } from './graph';

// Content-model indexer (schema-level: types + reference-field edges)
export { buildModelGraph } from './model';
export type { ContentModelGraph, ModelTypeNode, ModelEdge } from './model';

// F0.5 — activity
export { deriveActivity } from './activity';

// Normalizers
export {
  normalizeEntry,
  normalizeAsset,
  normalizeContentType,
  extractContentTypeFields,
  extractRefs,
} from './normalize';

export type {
  DataSource,
  Page,
  EntryQuery,
  AssetQuery,
  ContentTypeScope,
  EntryRecord,
  AssetRecord,
  ContentTypeRecord,
  ContentTypeField,
  ReferenceLink,
  ActivityItem,
  HealthSnapshot,
  SpaceOverview,
  EntryInsights,
  AuditEntry,
  AuditAsset,
  Locale,
  EnvironmentSummary,
} from './types';
