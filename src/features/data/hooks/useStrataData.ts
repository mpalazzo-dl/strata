import { PageAppSDK } from '@contentful/app-sdk';
import { useSDK } from '@contentful/react-apps-toolkit';
import { useMemo } from 'react';
import { useAppConfig } from '../../config';
import { StrataDataClient } from '../client';
import { createCmaClient } from '../cmaClient';
import type { DataSource } from '../types';

/** The CMA surface `buildSource` needs — satisfied by both `sdk.cma` and a token client. */
type Cma = PageAppSDK['cma'];

/**
 * Build a `DataSource` bound to one `(space, environment)` over a given CMA
 * client. Factored out so the same wiring can run over app identity (`sdk.cma`,
 * installed env) or a full token client (`useEnvClients`, any env). The
 * `environmentId` is a plain param — nothing here restricts it to the installed
 * env; foreign-env access is gated only by the CMA client's authorization.
 */
export function buildSource(cma: Cma, sdk: PageAppSDK, spaceId: string, environmentId: string): DataSource {
  return {
    fetchContentTypes: async () =>
      (
        await cma.contentType.getMany({
          spaceId,
          environmentId,
          query: { limit: 1000 },
        })
      ).items,
    fetchEntries: async (q) => {
      const res = await cma.entry.getMany({
        spaceId,
        environmentId,
        query: {
          ...(q.contentTypeId ? { content_type: q.contentTypeId } : {}),
          ...(q.linksToEntry ? { links_to_entry: q.linksToEntry } : {}),
          ...(q.order ? { order: q.order } : {}),
          limit: q.limit,
          skip: q.skip,
        },
      });
      return { items: res.items, total: res.total, skip: res.skip, limit: res.limit };
    },
    fetchEntry: async (id) => {
      try {
        return await cma.entry.get({ spaceId, environmentId, entryId: id });
      } catch {
        return null;
      }
    },
    unpublishEntry: async (id) => {
      await cma.entry.unpublish({ spaceId, environmentId, entryId: id });
    },
    publishEntry: async (id) => {
      // Re-publishing requires the current entry (for its version) — used for undo.
      const raw = await cma.entry.get({ spaceId, environmentId, entryId: id });
      await cma.entry.publish({ spaceId, environmentId, entryId: id }, raw);
    },
    archiveEntry: async (id) => {
      await cma.entry.archive({ spaceId, environmentId, entryId: id });
    },
    unarchiveEntry: async (id) => {
      await cma.entry.unarchive({ spaceId, environmentId, entryId: id });
    },
    fetchAssets: async (q) => {
      const res = await cma.asset.getMany({
        spaceId,
        environmentId,
        query: {
          ...(q.order ? { order: q.order } : {}),
          limit: q.limit,
          skip: q.skip,
        },
      });
      return { items: res.items, total: res.total, skip: res.skip, limit: res.limit };
    },
    // From the App SDK (no CMA call) — the space's available locales + default.
    fetchLocales: async () => sdk.locales.available.map((code) => ({ code, default: code === sdk.locales.default })),

    // ── Phase 6 env merge — content-type read/write in this source's env ──
    getContentTypeRaw: async (id) => {
      try {
        return await cma.contentType.get({ spaceId, environmentId, contentTypeId: id });
      } catch {
        return null;
      }
    },
    putContentType: async (props) => {
      const contentTypeId = props.sys.id;
      const shape = {
        name: props.name,
        displayField: props.displayField,
        description: props.description,
        fields: props.fields,
      };
      const existing = await cma.contentType.get({ spaceId, environmentId, contentTypeId }).catch(() => null);
      if (existing) {
        const updated = await cma.contentType.update(
          { spaceId, environmentId, contentTypeId },
          { ...existing, ...shape },
        );
        await cma.contentType.publish({ spaceId, environmentId, contentTypeId }, updated);
        return { created: false };
      }
      const created = await cma.contentType.createWithId({ spaceId, environmentId, contentTypeId }, shape);
      await cma.contentType.publish({ spaceId, environmentId, contentTypeId }, created);
      return { created: true };
    },
    deleteContentType: async (id) => {
      const existing = await cma.contentType.get({ spaceId, environmentId, contentTypeId: id }).catch(() => null);
      if (!existing) return;
      try {
        await cma.contentType.unpublish({ spaceId, environmentId, contentTypeId: id });
      } catch {
        /* already unpublished — fine */
      }
      await cma.contentType.delete({ spaceId, environmentId, contentTypeId: id });
    },
    putEntry: async (props) => {
      const entryId = props.sys.id;
      const contentTypeId = props.sys.contentType.sys.id;
      const existing = await cma.entry.get({ spaceId, environmentId, entryId }).catch(() => null);
      const saved = existing
        ? await cma.entry.update({ spaceId, environmentId, entryId }, { ...existing, fields: props.fields })
        : await cma.entry.createWithId({ spaceId, environmentId, entryId, contentTypeId }, { fields: props.fields });
      // Mirror the source's published state, but don't fail the whole merge if
      // publish is rejected (e.g. the entry links to something not yet in target).
      let published = false;
      if (props.sys.publishedVersion != null) {
        try {
          await cma.entry.publish({ spaceId, environmentId, entryId }, saved);
          published = true;
        } catch {
          published = false;
        }
      }
      return { created: !existing, published };
    },
    deleteEntry: async (id) => {
      const existing = await cma.entry.get({ spaceId, environmentId, entryId: id }).catch(() => null);
      if (!existing) return;
      if (existing.sys.publishedVersion != null) {
        try {
          await cma.entry.unpublish({ spaceId, environmentId, entryId: id });
        } catch {
          /* already unpublished — fine */
        }
      }
      await cma.entry.delete({ spaceId, environmentId, entryId: id });
    },
    getAssetRaw: async (id) => {
      try {
        return await cma.asset.get({ spaceId, environmentId, assetId: id });
      } catch {
        return null;
      }
    },
    putAsset: async (props) => {
      const assetId = props.sys.id;
      // Re-point each locale's file at the source's processed URL as an upload.
      const file: Record<string, { fileName: string; contentType: string; upload: string }> = {};
      for (const [locale, f] of Object.entries(props.fields.file ?? {})) {
        const src = f?.url ? `https:${f.url}` : f?.upload;
        if (f && src) file[locale] = { fileName: f.fileName, contentType: f.contentType, upload: src };
      }
      const fields = { title: props.fields.title, description: props.fields.description, file } as typeof props.fields;
      const existing = await cma.asset.get({ spaceId, environmentId, assetId }).catch(() => null);
      let saved = existing
        ? await cma.asset.update({ spaceId, environmentId, assetId }, { ...existing, fields })
        : await cma.asset.createWithId({ spaceId, environmentId, assetId }, { fields });
      // Process the uploads into managed files, then wait until they resolve.
      saved = await cma.asset.processForAllLocales({ spaceId, environmentId, assetId }, saved);
      for (let i = 0; i < 20; i++) {
        const cur = await cma.asset.get({ spaceId, environmentId, assetId }).catch(() => null);
        if (cur && Object.values(cur.fields.file ?? {}).every((f) => f?.url)) {
          saved = cur;
          break;
        }
        await wait(1500);
      }
      let published = false;
      if (props.sys.publishedVersion != null) {
        try {
          await cma.asset.publish({ spaceId, environmentId, assetId }, saved);
          published = true;
        } catch {
          published = false;
        }
      }
      return { created: !existing, published };
    },
    deleteAsset: async (id) => {
      const existing = await cma.asset.get({ spaceId, environmentId, assetId: id }).catch(() => null);
      if (!existing) return;
      if (existing.sys.publishedVersion != null) {
        try {
          await cma.asset.unpublish({ spaceId, environmentId, assetId: id });
        } catch {
          /* already unpublished — fine */
        }
      }
      await cma.asset.delete({ spaceId, environmentId, assetId: id });
    },
  };
}

/**
 * React glue: builds a scope-aware `StrataDataClient` from the app-identity
 * `sdk.cma` and the persisted observation scope. This is the only file in the
 * data feature coupled to the live SDK — the client itself is unit-tested with
 * a fake `DataSource`.
 *
 * Available in the Page / Home / Sidebar locations (which expose `sdk.cma` +
 * `sdk.ids.space/environment`). Consumed by Phase 3/4 views.
 */
export function useStrataData(): StrataDataClient {
  const sdk = useSDK<PageAppSDK>();
  const config = useAppConfig();

  return useMemo(() => {
    const source = buildSource(sdk.cma, sdk, sdk.ids.space, sdk.ids.environment);
    return new StrataDataClient({ source, scope: { contentTypes: config.scope.contentTypes } });
  }, [sdk, config]);
}

/**
 * Env-aware client factory for env-to-env merge (Phase 6). `clientFor(envId)`
 * returns a `StrataDataClient` bound to that environment, with **full** content
 * scope (a merge diff must see the whole model, not the observation allow-list).
 *
 * When a **CMA token** is configured it is used for all env clients (so foreign
 * envs, branching and cross-env writes are authorized); otherwise it falls back
 * to app identity (`sdk.cma`), which only reliably reaches the installed env.
 * `hasCmaToken` lets the UI explain which mode is active. `activeEnvId` is the
 * installed environment (the default target / branch source).
 */
/** Environment-lifecycle surface — not on the restricted app-identity type, so cast. */
interface EnvAdmin {
  createWithId(
    params: { spaceId: string; environmentId: string; sourceEnvironmentId?: string },
    rawData: { name: string },
  ): Promise<EnvStatusProps>;
  get(params: { spaceId: string; environmentId: string }): Promise<EnvStatusProps>;
  delete(params: { spaceId: string; environmentId: string }): Promise<unknown>;
}
interface EnvStatusProps {
  sys: { id: string; status?: { sys?: { id?: string } } };
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface EnvClients {
  activeEnvId: string;
  hasCmaToken: boolean;
  clientFor: (envId: string) => StrataDataClient;
  /** Branch a new env off `sourceEnvId` and wait until it's ready; returns its id. */
  createIntegrationEnv: (newEnvId: string, sourceEnvId: string) => Promise<string>;
  deleteEnvironment: (envId: string) => Promise<void>;
}

export function useEnvClients(): EnvClients {
  const sdk = useSDK<PageAppSDK>();
  const config = useAppConfig();

  return useMemo(() => {
    const spaceId = sdk.ids.space;
    const cma: Cma = config.cmaToken ? createCmaClient(config.cmaToken) : sdk.cma;
    const cache = new Map<string, StrataDataClient>();
    const clientFor = (envId: string): StrataDataClient => {
      let client = cache.get(envId);
      if (!client) {
        client = new StrataDataClient({
          source: buildSource(cma, sdk, spaceId, envId),
          scope: { contentTypes: 'all' },
        });
        cache.set(envId, client);
      }
      return client;
    };

    const admin = cma.environment as unknown as EnvAdmin;
    const createIntegrationEnv = async (newEnvId: string, sourceEnvId: string): Promise<string> => {
      await admin.createWithId(
        { spaceId, environmentId: newEnvId, sourceEnvironmentId: sourceEnvId },
        { name: newEnvId },
      );
      // Branching is async — poll until the new env reports ready.
      for (let i = 0; i < 30; i++) {
        const env = await admin.get({ spaceId, environmentId: newEnvId }).catch(() => null);
        if (env && (env.sys.status?.sys?.id ?? 'ready') === 'ready') return newEnvId;
        await wait(2000);
      }
      throw new Error(`Environment "${newEnvId}" was not ready after branching`);
    };
    const deleteEnvironment = async (envId: string): Promise<void> => {
      await admin.delete({ spaceId, environmentId: envId });
    };

    return {
      activeEnvId: sdk.ids.environment,
      hasCmaToken: !!config.cmaToken,
      clientFor,
      createIntegrationEnv,
      deleteEnvironment,
    };
  }, [sdk, config]);
}
