/**
 * Data feature — F0.1 foundation.
 *
 * Reads Contentful via **app identity** (`sdk.cma`), scoped to the installed
 * space + environment. The rest of the app consumes *normalized records*
 * (below), decoupled from contentful-management's verbose shapes.
 *
 * Not available through app identity (deferred to a future secure backend):
 * webhooks, and enumerating other environments/spaces. See docs/ROADMAP.md.
 */
import type { AssetProps, ContentTypeProps, EntryProps } from 'contentful-management';

/** A page of results from a CMA collection call. */
export interface Page<T> {
  items: T[];
  total: number;
  skip: number;
  limit: number;
}

export interface EntryQuery {
  contentTypeId?: string;
  limit?: number;
  skip?: number;
  /** CMA order string, e.g. '-sys.updatedAt'. */
  order?: string;
  /** Only entries that reference this entry id (CMA `links_to_entry`). */
  linksToEntry?: string;
}

export interface AssetQuery {
  limit?: number;
  skip?: number;
  order?: string;
}

/**
 * The already-bound fetch functions the data client depends on. The React glue
 * (`hooks/useStrataData`) adapts `sdk.cma` to this; tests provide a fake. Keeps
 * the data layer free of any live-SDK / React coupling so it's unit-testable.
 */
export interface DataSource {
  fetchContentTypes(): Promise<ContentTypeProps[]>;
  fetchEntries(query: EntryQuery): Promise<Page<EntryProps>>;
  fetchAssets(query: AssetQuery): Promise<Page<AssetProps>>;
  /** Single entry by id, or null if it doesn't exist / isn't accessible. */
  fetchEntry(id: string): Promise<EntryProps | null>;
  /** Space locales (Phase 5 content health). Optional — defaults to a single locale. */
  fetchLocales?(): Promise<Locale[]>;
  // ── Mutations (Phase 1 execution) ──
  unpublishEntry(id: string): Promise<void>;
  publishEntry(id: string): Promise<void>;
  /** Phase 5 bulk ops. Optional — commands that use them require a source that provides them. */
  archiveEntry?(id: string): Promise<void>;
  unarchiveEntry?(id: string): Promise<void>;
  // ── Phase 6 env-to-env merge — raw content-type read/write (this source's env) ──
  /** Raw content type by id, or null if absent. */
  getContentTypeRaw?(id: string): Promise<ContentTypeProps | null>;
  /** Create-or-update a content type (by `props.sys.id`) and activate it. */
  putContentType?(props: ContentTypeProps): Promise<{ created: boolean }>;
  /** Unpublish (if needed) + delete a content type — the inverse of a create. */
  deleteContentType?(id: string): Promise<void>;
  // ── Phase 6 env-to-env merge — raw entry write (this source's env) ──
  /**
   * Create-or-update an entry (by `props.sys.id`). If the source was published,
   * attempts to publish; `published` is false when that failed (e.g. the entry
   * links to something not present in the target) — the draft is still written.
   */
  putEntry?(props: EntryProps): Promise<{ created: boolean; published: boolean }>;
  /** Unpublish (if needed) + delete an entry — the inverse of a create. */
  deleteEntry?(id: string): Promise<void>;
  // ── Phase 6 env-to-env merge — raw asset copy (this source's env) ──
  /** Raw asset by id, or null if absent. */
  getAssetRaw?(id: string): Promise<AssetProps | null>;
  /** Copy an asset (re-upload from the source file url, process, publish if source was). */
  putAsset?(props: AssetProps): Promise<{ created: boolean; published: boolean }>;
  /** Unpublish (if needed) + delete an asset — the inverse of a create. */
  deleteAsset?(id: string): Promise<void>;
}

/** A space locale (Phase 5). */
export interface Locale {
  code: string;
  default: boolean;
}

/** A space environment (Phase 6 — env-to-env merge). */
export interface EnvironmentSummary {
  id: string;
  name: string;
  /** True when this id is an environment alias (e.g. `master`) rather than a real env. */
  isAlias: boolean;
}

/** An entry with its raw field values kept (per field, per locale) — for health rules. */
export interface AuditEntry {
  id: string;
  contentTypeId: string;
  title: string;
  published: boolean;
  updatedAt: string;
  /** `{ fieldId: { locale: value } }` — the raw CMA field map. */
  fields: Record<string, Record<string, unknown>>;
  /** Outgoing entry/asset links (for orphan / unused-asset rules). */
  refs: ReferenceLink[];
}

/** An asset with the fields health rules care about (alt text = `description`). */
export interface AuditAsset {
  id: string;
  title: string;
  isImage: boolean;
  /** `description` per locale — Contentful's alt-text convention. */
  description: Record<string, unknown>;
  published: boolean;
}

/** Which content types the client is allowed to observe (from app config). */
export type ContentTypeScope = 'all' | string[];

// ── Normalized records the rest of the app consumes ──────────────────────────

/** One field of a content type — enough to draw the content model + its edges. */
export interface ContentTypeField {
  id: string;
  name: string;
  /** Raw CMA type: Symbol | Text | RichText | Link | Array | Integer | Boolean | ... */
  type: string;
  /** For a reference field (type 'Link', or an array of links): what it links to. */
  linkType?: 'Entry' | 'Asset';
  /** True when type === 'Array' (e.g. many-references, list-of-symbols). */
  isArray: boolean;
  required: boolean;
  /** True when the field holds a value per locale (Phase 5 — localization health). */
  localized: boolean;
  /** Allowed target content-type ids (from `validations.linkContentType`); [] = unconstrained. */
  linkContentTypes: string[];
}

export interface ContentTypeRecord {
  id: string;
  name: string;
  displayField: string | null;
  fieldCount: number;
  fields: ContentTypeField[];
}

export interface ReferenceLink {
  /** Field id the link lives in. */
  field: string;
  targetId: string;
  targetType: 'Entry' | 'Asset';
}

export interface EntryRecord {
  id: string;
  contentTypeId: string;
  title: string;
  updatedAt: string;
  updatedBy: string | null;
  published: boolean;
  archived: boolean;
  refs: ReferenceLink[];
}

export interface AssetRecord {
  id: string;
  title: string;
  fileName: string | null;
  updatedAt: string;
  updatedBy: string | null;
  published: boolean;
}

/** F0.5 — an activity item derived from recent updates. */
export interface ActivityItem {
  id: string;
  kind: 'entry' | 'asset';
  action: 'updated' | 'published';
  targetId: string;
  title: string;
  actor: string | null;
  at: string;
}

/** F0.6 — a health snapshot derived from request telemetry. */
export interface HealthSnapshot {
  /** p95 of observed CMA request latency, or null before any request. */
  cmaP95Ms: number | null;
  requestCount: number;
  /** 0..1 */
  errorRate: number;
  lastError: string | null;
}

// ── View models the UI hooks return ──────────────────────────────────────────

/** Space-level rollup for the Overview view. */
export interface SpaceOverview {
  counts: { entries: number; assets: number; contentTypes: number; published: number };
  /** Real content-integrity signals from the indexer. */
  attention: { orphans: number; cycles: number; unusedAssets: number };
  activity: ActivityItem[];
  health: HealthSnapshot;
}

/** Per-entry rollup for the sidebar widget + dialog context. */
export interface EntryInsights {
  referencedBy: number;
  referencesOut: number;
  contentTypeId: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
  published: boolean;
}
