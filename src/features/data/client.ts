import type { AssetProps, ContentTypeProps, EntryProps } from 'contentful-management';
import { deriveActivity } from './activity';
import { TtlCache } from './cache';
import {
  normalizeAsset,
  normalizeAuditAsset,
  normalizeAuditEntry,
  normalizeContentType,
  normalizeEntry,
} from './normalize';
import { Telemetry } from './telemetry';
import type {
  ActivityItem,
  AssetRecord,
  AuditAsset,
  AuditEntry,
  ContentTypeRecord,
  ContentTypeScope,
  DataSource,
  EntryQuery,
  EntryRecord,
  HealthSnapshot,
  Locale,
} from './types';

export interface StrataDataClientOptions {
  source: DataSource;
  scope: { contentTypes: ContentTypeScope };
  cacheTtlMs?: number;
  /** Safety cap on how many entries a full read pulls (large-space guard). */
  maxEntries?: number;
  pageSize?: number;
}

const DEFAULT_CACHE_TTL = 30_000;
const DEFAULT_MAX_ENTRIES = 2_000;
const DEFAULT_PAGE_SIZE = 100;

/**
 * F0.1 — scope-aware read client over a `DataSource`. Normalizes results,
 * caches content types, records latency/error telemetry (→ health), and
 * paginates full reads up to a safety cap. Free of React / live-SDK coupling.
 */
export class StrataDataClient {
  readonly telemetry = new Telemetry();
  private readonly cache: TtlCache;
  private readonly maxEntries: number;
  private readonly pageSize: number;

  constructor(private readonly opts: StrataDataClientOptions) {
    this.cache = new TtlCache(opts.cacheTtlMs ?? DEFAULT_CACHE_TTL);
    this.maxEntries = opts.maxEntries ?? DEFAULT_MAX_ENTRIES;
    this.pageSize = opts.pageSize ?? DEFAULT_PAGE_SIZE;
  }

  private async timed<T>(fn: () => Promise<T>): Promise<T> {
    const started = Date.now();
    try {
      const result = await fn();
      this.telemetry.record(Date.now() - started);
      return result;
    } catch (error) {
      this.telemetry.recordError(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }

  private inScope(contentTypeId: string): boolean {
    const scope = this.opts.scope.contentTypes;
    return scope === 'all' || scope.includes(contentTypeId);
  }

  async getContentTypes(): Promise<ContentTypeRecord[]> {
    const cached = this.cache.get<ContentTypeRecord[]>('contentTypes');
    if (cached) return cached;
    const raw = await this.timed(() => this.opts.source.fetchContentTypes());
    const records = raw.map(normalizeContentType).filter((ct) => this.inScope(ct.id));
    this.cache.set('contentTypes', records);
    return records;
  }

  private async paginateEntries(query: EntryQuery): Promise<EntryProps[]> {
    const items: EntryProps[] = [];
    let skip = 0;
    for (;;) {
      const page = await this.timed(() => this.opts.source.fetchEntries({ ...query, limit: this.pageSize, skip }));
      items.push(...page.items);
      skip += this.pageSize;
      if (page.items.length < this.pageSize || skip >= page.total || items.length >= this.maxEntries) {
        break;
      }
    }
    return items.slice(0, this.maxEntries);
  }

  /** All entries within the observation scope, as normalized records (cached). */
  async getEntries(): Promise<EntryRecord[]> {
    const cached = this.cache.get<EntryRecord[]>('entries');
    if (cached) return cached;

    const contentTypes = await this.getContentTypes();
    const byId = new Map(contentTypes.map((ct) => [ct.id, ct]));
    const scope = this.opts.scope.contentTypes;

    const raw =
      scope === 'all'
        ? await this.paginateEntries({})
        : (await Promise.all(scope.map((id) => this.paginateEntries({ contentTypeId: id })))).flat();

    const records = raw
      .filter((e) => this.inScope(e.sys.contentType.sys.id))
      .map((e) => normalizeEntry(e, byId.get(e.sys.contentType.sys.id)));
    this.cache.set('entries', records);
    return records;
  }

  /** Invalidate cached reads (e.g. after a mutation) so the next read is fresh. */
  invalidate(): void {
    this.cache.clear();
  }

  async getAssets(): Promise<AssetRecord[]> {
    const page = await this.timed(() => this.opts.source.fetchAssets({ limit: this.pageSize }));
    return page.items.map(normalizeAsset);
  }

  // ── Phase 5 content health — raw field values kept for schema-aware rules ──

  /** Entries in scope with raw field values (per locale) preserved. Cached. */
  async getAuditEntries(): Promise<AuditEntry[]> {
    const cached = this.cache.get<AuditEntry[]>('auditEntries');
    if (cached) return cached;

    const contentTypes = await this.getContentTypes();
    const byId = new Map(contentTypes.map((ct) => [ct.id, ct]));
    const scope = this.opts.scope.contentTypes;
    const raw =
      scope === 'all'
        ? await this.paginateEntries({})
        : (await Promise.all(scope.map((id) => this.paginateEntries({ contentTypeId: id })))).flat();

    const records = raw
      .filter((e) => this.inScope(e.sys.contentType.sys.id))
      .map((e) => normalizeAuditEntry(e, byId.get(e.sys.contentType.sys.id)));
    this.cache.set('auditEntries', records);
    return records;
  }

  /** Assets with alt-text (`description`) + image detection preserved. */
  async getAuditAssets(): Promise<AuditAsset[]> {
    const page = await this.timed(() => this.opts.source.fetchAssets({ limit: this.pageSize }));
    return page.items.map(normalizeAuditAsset);
  }

  /** Space locales; defaults to a single `en-US` when the source can't provide them. */
  async getLocales(): Promise<Locale[]> {
    const locales = this.opts.source.fetchLocales ? await this.opts.source.fetchLocales() : null;
    return locales && locales.length ? locales : [{ code: 'en-US', default: true }];
  }

  /** A single entry as a normalized record, or null if not found. */
  async getEntry(id: string): Promise<EntryRecord | null> {
    const contentTypes = await this.getContentTypes();
    const byId = new Map(contentTypes.map((ct) => [ct.id, ct]));
    const raw = await this.timed(() => this.opts.source.fetchEntry(id));
    return raw ? normalizeEntry(raw, byId.get(raw.sys.contentType.sys.id)) : null;
  }

  /** How many entries reference the given entry (efficient CMA `links_to_entry`). */
  async countReferencingEntries(id: string): Promise<number> {
    const page = await this.timed(() => this.opts.source.fetchEntries({ linksToEntry: id, limit: 1 }));
    return page.total;
  }

  /** F0.5 — recent activity derived from newest entry/asset updates in scope. */
  async getActivity(limit = 20): Promise<ActivityItem[]> {
    const contentTypes = await this.getContentTypes();
    const byId = new Map(contentTypes.map((ct) => [ct.id, ct]));
    const [entryPage, assetPage] = await Promise.all([
      this.timed(() => this.opts.source.fetchEntries({ order: '-sys.updatedAt', limit })),
      this.timed(() => this.opts.source.fetchAssets({ order: '-sys.updatedAt', limit })),
    ]);
    const entries = entryPage.items
      .filter((e) => this.inScope(e.sys.contentType.sys.id))
      .map((e) => normalizeEntry(e, byId.get(e.sys.contentType.sys.id)));
    const assets = assetPage.items.map(normalizeAsset);
    return deriveActivity(entries, assets, limit);
  }

  // ── Mutations (Phase 1) — timed like reads so they feed health telemetry ──

  async unpublishEntry(id: string): Promise<void> {
    await this.timed(() => this.opts.source.unpublishEntry(id));
    this.cache.clear(); // cached reads are now stale
  }

  async archiveEntry(id: string): Promise<void> {
    if (!this.opts.source.archiveEntry) throw new Error('Archiving is not available');
    await this.timed(() => this.opts.source.archiveEntry!(id));
    this.invalidate();
  }

  async unarchiveEntry(id: string): Promise<void> {
    if (!this.opts.source.unarchiveEntry) throw new Error('Unarchiving is not available');
    await this.timed(() => this.opts.source.unarchiveEntry!(id));
    this.invalidate();
  }

  async publishEntry(id: string): Promise<void> {
    await this.timed(() => this.opts.source.publishEntry(id));
    this.cache.clear();
  }

  // ── Phase 6 env-to-env merge — content-type read/write in this client's env ──

  /** Raw content type by id (full fields/validations), or null if absent. */
  async getContentTypeRaw(id: string): Promise<ContentTypeProps | null> {
    if (!this.opts.source.getContentTypeRaw) throw new Error('Raw content-type read not available');
    return this.timed(() => this.opts.source.getContentTypeRaw!(id));
  }

  /** Create-or-update + activate a content type; returns whether it was newly created. */
  async putContentType(props: ContentTypeProps): Promise<{ created: boolean }> {
    if (!this.opts.source.putContentType) throw new Error('Content-type write not available');
    const res = await this.timed(() => this.opts.source.putContentType!(props));
    this.invalidate();
    return res;
  }

  /** Unpublish (if needed) + delete a content type. */
  async deleteContentType(id: string): Promise<void> {
    if (!this.opts.source.deleteContentType) throw new Error('Content-type delete not available');
    await this.timed(() => this.opts.source.deleteContentType!(id));
    this.invalidate();
  }

  /** Raw entry by id (full field values), or null if absent. */
  async getEntryRaw(id: string): Promise<EntryProps | null> {
    return this.timed(() => this.opts.source.fetchEntry(id));
  }

  /** Create-or-update an entry (mirroring publish state); reports created + published. */
  async putEntry(props: EntryProps): Promise<{ created: boolean; published: boolean }> {
    if (!this.opts.source.putEntry) throw new Error('Entry write not available');
    const res = await this.timed(() => this.opts.source.putEntry!(props));
    this.invalidate();
    return res;
  }

  /** Unpublish (if needed) + delete an entry. */
  async deleteEntry(id: string): Promise<void> {
    if (!this.opts.source.deleteEntry) throw new Error('Entry delete not available');
    await this.timed(() => this.opts.source.deleteEntry!(id));
    this.invalidate();
  }

  /** Raw asset by id, or null if absent. */
  async getAssetRaw(id: string): Promise<AssetProps | null> {
    if (!this.opts.source.getAssetRaw) throw new Error('Raw asset read not available');
    return this.timed(() => this.opts.source.getAssetRaw!(id));
  }

  /** Copy an asset into this client's env (re-upload + process); reports created + published. */
  async putAsset(props: AssetProps): Promise<{ created: boolean; published: boolean }> {
    if (!this.opts.source.putAsset) throw new Error('Asset write not available');
    const res = await this.timed(() => this.opts.source.putAsset!(props));
    this.invalidate();
    return res;
  }

  /** Unpublish (if needed) + delete an asset. */
  async deleteAsset(id: string): Promise<void> {
    if (!this.opts.source.deleteAsset) throw new Error('Asset delete not available');
    await this.timed(() => this.opts.source.deleteAsset!(id));
    this.invalidate();
  }

  /** F0.6 — current health snapshot from accumulated request telemetry. */
  getHealth(): HealthSnapshot {
    return this.telemetry.snapshot();
  }
}
