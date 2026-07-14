import { blastRadius, buildGraph } from '../data';
import type { StrataDataClient } from '../data';
import type { CommandContext, CommandDef, CommandResult, CommandScope, RunOptions } from './types';

/** Read + validate the env-merge params carried on a merge command's invocation. */
function mergeParams(ctx: CommandContext): { sourceEnv: string; targetEnv: string; typeId: string } {
  const sourceEnv = ctx.params?.sourceEnv;
  const targetEnv = ctx.params?.targetEnv;
  const typeId = ctx.params?.typeId;
  if (!sourceEnv || !targetEnv || !typeId) throw new Error('Merge command missing sourceEnv/targetEnv/typeId');
  return { sourceEnv, targetEnv, typeId };
}

/** Same, for an entry merge. */
function entryMergeParams(ctx: CommandContext): { sourceEnv: string; targetEnv: string; entryId: string } {
  const sourceEnv = ctx.params?.sourceEnv;
  const targetEnv = ctx.params?.targetEnv;
  const entryId = ctx.params?.entryId;
  if (!sourceEnv || !targetEnv || !entryId) throw new Error('Merge command missing sourceEnv/targetEnv/entryId');
  return { sourceEnv, targetEnv, entryId };
}

/** Same, for an asset merge. */
function assetMergeParams(ctx: CommandContext): { sourceEnv: string; targetEnv: string; assetId: string } {
  const sourceEnv = ctx.params?.sourceEnv;
  const targetEnv = ctx.params?.targetEnv;
  const assetId = ctx.params?.assetId;
  if (!sourceEnv || !targetEnv || !assetId) throw new Error('Merge command missing sourceEnv/targetEnv/assetId');
  return { sourceEnv, targetEnv, assetId };
}

/** The env-aware client a merge command must run against. */
function envClient(ctx: CommandContext, envId: string): StrataDataClient {
  if (!ctx.clientFor) throw new Error('Merge command requires an env-aware context (clientFor)');
  return ctx.clientFor(envId);
}

/** Shared unpublish batch: acts on exactly `plan.targets`, reports progress, returns undo. */
async function unpublishTargets(ctx: CommandContext, opts?: RunOptions): Promise<CommandResult> {
  const targets = opts?.plan?.targets ?? [];
  const done: string[] = [];
  for (let i = 0; i < targets.length; i++) {
    if (opts?.signal?.aborted) break;
    await ctx.data.unpublishEntry(targets[i]);
    done.push(targets[i]);
    opts?.onProgress?.(i + 1, targets.length);
  }
  return {
    kind: 'text',
    message: `Unpublished ${done.length} of ${targets.length} ${targets.length === 1 ? 'entry' : 'entries'}`,
    affected: done.length,
    undo: done.length
      ? async () => {
          for (const id of done) await ctx.data.publishEntry(id);
        }
      : undefined,
  };
}

/** Shared publish batch: the inverse of `unpublishTargets` — undo re-unpublishes. */
async function publishTargets(ctx: CommandContext, opts?: RunOptions): Promise<CommandResult> {
  const targets = opts?.plan?.targets ?? [];
  const done: string[] = [];
  for (let i = 0; i < targets.length; i++) {
    if (opts?.signal?.aborted) break;
    await ctx.data.publishEntry(targets[i]);
    done.push(targets[i]);
    opts?.onProgress?.(i + 1, targets.length);
  }
  return {
    kind: 'text',
    message: `Published ${done.length} of ${targets.length} ${targets.length === 1 ? 'entry' : 'entries'}`,
    affected: done.length,
    undo: done.length
      ? async () => {
          for (const id of done) await ctx.data.unpublishEntry(id);
        }
      : undefined,
  };
}

/** Shared archive batch: acts on `plan.targets`; undo unarchives. */
async function archiveTargets(ctx: CommandContext, opts?: RunOptions): Promise<CommandResult> {
  const targets = opts?.plan?.targets ?? [];
  const done: string[] = [];
  for (let i = 0; i < targets.length; i++) {
    if (opts?.signal?.aborted) break;
    await ctx.data.archiveEntry(targets[i]);
    done.push(targets[i]);
    opts?.onProgress?.(i + 1, targets.length);
  }
  return {
    kind: 'text',
    message: `Archived ${done.length} of ${targets.length} ${targets.length === 1 ? 'entry' : 'entries'}`,
    affected: done.length,
    undo: done.length
      ? async () => {
          for (const id of done) await ctx.data.unarchiveEntry(id);
        }
      : undefined,
  };
}

const entryScoped = (scope: CommandScope) => scope.type === 'entry';
const spaceScoped = (scope: CommandScope) => scope.type === 'space';
const contentTypeScoped = (scope: CommandScope) => scope.type === 'contentType';

/**
 * The commands the palette lists today. Read commands (`list-referencing`) run
 * against the live data client; destructive commands ship a real `dryRun`.
 * Placeholders needing the deferred backend are marked `disabled` with a note.
 */
export const BUILTIN_COMMANDS: CommandDef[] = [
  // ── > commands, entry-scoped ────────────────────────────────────────────
  {
    id: 'goto-entry',
    mode: '>',
    icon: '↗',
    title: 'Go to entry',
    description: 'open in Contentful',
    keys: ['↵'],
    availableInScope: entryScoped,
    opensScopedEntry: true,
  },
  {
    id: 'show-graph',
    mode: '>',
    icon: '◉',
    title: 'Show reference graph',
    description: 'scoped to this entry',
    keys: ['↵'],
    availableInScope: entryScoped,
    navigatesTo: { view: 'graph' },
  },
  {
    id: 'list-referencing',
    mode: '>',
    icon: '⬡',
    title: 'List entries referencing this',
    availableInScope: entryScoped,
    run: async (ctx) => {
      if (ctx.scope.type !== 'entry') return { kind: 'none' };
      const [entries, assets] = await Promise.all([ctx.data.getEntries(), ctx.data.getAssets()]);
      const graph = buildGraph(entries, assets);
      const inboundIds = new Set((graph.inEdges.get(ctx.scope.id) ?? []).map((e) => e.from));
      const referencing = entries.filter((e) => inboundIds.has(e.id));
      return {
        kind: 'entries',
        entries: referencing,
        message: `${referencing.length} entries reference this`,
      };
    },
  },
  // Entry-scoped publish/unpublish — the palette GUI shortcut for the CLI's
  // `entry publish` / `entry unpublish` on the *scoped* entry. Same engine +
  // dry-run + undo + history (⇒ runbook capture) as every other run.
  {
    id: 'publish-entry',
    mode: '>',
    icon: '⬆',
    title: 'Publish',
    description: 'this entry',
    meta: 'mutation',
    keys: ['⌘↵ dry-run', '↵'],
    destructive: true,
    availableInScope: entryScoped,
    dryRun: async (ctx) => {
      if (ctx.scope.type !== 'entry') return { summary: 'Nothing in scope', affected: 0, warnings: [], targets: [] };
      const { id } = ctx.scope;
      const title = ctx.scope.title || id;
      const entry = (await ctx.data.getEntries()).find((e) => e.id === id);
      const targets = entry && !entry.published ? [id] : [];
      return {
        summary: targets.length ? `Publish “${title}”` : `“${title}” is already published`,
        affected: targets.length,
        warnings: targets.length ? ['this entry becomes publicly live'] : [],
        targets,
      };
    },
    run: publishTargets,
  },
  {
    id: 'unpublish-entry',
    mode: '>',
    icon: '⬇',
    title: 'Unpublish',
    description: 'this entry',
    meta: 'mutation',
    keys: ['⌘↵ dry-run', '↵'],
    destructive: true,
    availableInScope: entryScoped,
    dryRun: async (ctx) => {
      if (ctx.scope.type !== 'entry') return { summary: 'Nothing in scope', affected: 0, warnings: [], targets: [] };
      const { id } = ctx.scope;
      const title = ctx.scope.title || id;
      const entry = (await ctx.data.getEntries()).find((e) => e.id === id);
      const targets = entry && entry.published ? [id] : [];
      return {
        summary: targets.length ? `Unpublish “${title}”` : `“${title}” is already unpublished`,
        affected: targets.length,
        warnings: targets.length ? ['references to this entry will break'] : [],
        targets,
      };
    },
    run: unpublishTargets,
  },
  {
    id: 'bulk-unpublish',
    mode: '>',
    icon: '⬡',
    title: 'Bulk unpublish',
    description: 'entries linking to this',
    meta: 'destructive',
    keys: ['⌘↵ dry-run', '↵'],
    destructive: true,
    availableInScope: entryScoped,
    // F2.2 — multi-step param collected before the dry-run.
    params: [
      {
        id: 'depth',
        label: 'Unpublish which entries?',
        options: [
          { value: 'direct', label: 'Direct referrers only' },
          { value: 'transitive', label: 'All transitive dependents' },
        ],
      },
    ],
    dryRun: async (ctx) => {
      if (ctx.scope.type !== 'entry') return { summary: 'Nothing in scope', affected: 0, warnings: [], targets: [] };
      const [entries, assets] = await Promise.all([ctx.data.getEntries(), ctx.data.getAssets()]);
      const graph = buildGraph(entries, assets);
      const byId = new Map(entries.map((e) => [e.id, e]));
      const transitive = ctx.params?.depth === 'transitive';
      const candidates = transitive
        ? [...blastRadius(graph, ctx.scope.id)]
        : [...new Set((graph.inEdges.get(ctx.scope.id) ?? []).map((e) => e.from))];
      const targets = candidates.filter((id) => byId.get(id)?.published);
      return {
        summary: `Unpublish ${targets.length} published ${transitive ? 'dependent ' : ''}${targets.length === 1 ? 'entry' : 'entries'} linking to this`,
        affected: targets.length,
        warnings: targets.length ? ['entries referencing these will lose a published link'] : [],
        targets,
      };
    },
    run: unpublishTargets,
  },

  // Invoked from the graph (F4.5), not listed in the palette — acts on an
  // explicit multi-selection instead of the scope.
  {
    id: 'unpublish-selection',
    mode: '>',
    icon: '⬡',
    title: 'Unpublish selection',
    meta: 'destructive',
    destructive: true,
    availableInScope: () => false,
    dryRun: async (ctx) => {
      const ids = ctx.selection ?? [];
      const entries = await ctx.data.getEntries();
      const byId = new Map(entries.map((e) => [e.id, e]));
      const targets = ids.filter((id) => byId.get(id)?.published);
      return {
        summary: `Unpublish ${targets.length} selected published ${targets.length === 1 ? 'entry' : 'entries'}`,
        affected: targets.length,
        warnings: targets.length ? ['references to these will break'] : [],
        targets,
      };
    },
    run: unpublishTargets,
  },
  // The inverse of unpublish-selection — publish currently-unpublished entries.
  // Same dry-run gate + undo (→ unpublish) so it's reversible and previewable.
  {
    id: 'publish-selection',
    mode: '>',
    icon: '⬆',
    title: 'Publish selection',
    meta: 'mutation',
    destructive: true,
    availableInScope: () => false,
    dryRun: async (ctx) => {
      const ids = ctx.selection ?? [];
      const entries = await ctx.data.getEntries();
      const byId = new Map(entries.map((e) => [e.id, e]));
      const targets = ids.filter((id) => byId.has(id) && !byId.get(id)!.published);
      return {
        summary: `Publish ${targets.length} unpublished ${targets.length === 1 ? 'entry' : 'entries'}`,
        affected: targets.length,
        warnings: targets.length ? ['these entries become publicly live'] : [],
        targets,
      };
    },
    run: publishTargets,
  },
  // Bulk archive a selection (F5.3) — invoked with explicit ids (graph / content
  // health findings). Reversible: undo unarchives.
  {
    id: 'archive-selection',
    mode: '>',
    icon: '⧉',
    title: 'Archive selection',
    meta: 'destructive',
    destructive: true,
    availableInScope: () => false,
    dryRun: async (ctx) => {
      const ids = ctx.selection ?? [];
      const entries = await ctx.data.getEntries();
      const byId = new Map(entries.map((e) => [e.id, e]));
      const targets = ids.filter((id) => byId.has(id) && !byId.get(id)!.archived);
      const published = targets.filter((id) => byId.get(id)!.published);
      const warnings = [];
      if (targets.length) warnings.push('archived entries are hidden from the delivery API');
      if (published.length) warnings.push(`${published.length} still published — unpublish first or archive may fail`);
      return {
        summary: `Archive ${targets.length} selected ${targets.length === 1 ? 'entry' : 'entries'}`,
        affected: targets.length,
        warnings,
        targets,
      };
    },
    run: archiveTargets,
  },
  // F5.2 — structured entry query. Read command driven by flags via the CLI
  // (`entry list --type=… --links-to=… --status=…`) or run from the palette.
  {
    id: 'list-entries',
    mode: '>',
    icon: '▤',
    title: 'List entries',
    description: 'query by type / links-to / status',
    availableInScope: spaceScoped,
    run: async (ctx) => {
      const type = ctx.params?.type;
      const linksTo = ctx.params?.linksTo;
      const status = ctx.params?.status;
      let entries = await ctx.data.getEntries();
      if (type) entries = entries.filter((e) => e.contentTypeId === type);
      if (linksTo) entries = entries.filter((e) => e.refs.some((r) => r.targetId === linksTo));
      if (status === 'published') entries = entries.filter((e) => e.published);
      else if (status === 'unpublished') entries = entries.filter((e) => !e.published);
      const filters = [type, linksTo && `→ ${linksTo}`, status].filter(Boolean).join(' · ');
      return { kind: 'entries', entries, message: `${entries.length} entries${filters ? ` · ${filters}` : ''}` };
    },
  },
  {
    id: 'ask-agent-entry',
    mode: '>',
    icon: '✦',
    title: 'Ask Agent',
    description: '“what breaks if I unpublish this?”',
    keys: ['⌘A'],
    availableInScope: entryScoped,
    disabled: true,
    meta: 'Phase 9',
  },

  // ── > commands, content-type-scoped ─────────────────────────────────────
  {
    id: 'new-entry',
    mode: '>',
    icon: '＋',
    title: 'New entry of this type',
    description: 'create in Contentful',
    keys: ['↵'],
    availableInScope: contentTypeScoped,
    opensNewEntry: true,
  },

  // ── > commands, space-scoped ────────────────────────────────────────────
  {
    id: 'open-graph',
    mode: '>',
    icon: '◉',
    title: 'Open reference graph',
    description: 'whole space',
    keys: ['↵'],
    availableInScope: spaceScoped,
    navigatesTo: { view: 'graph' },
  },
  // Available in every scope — the console inherits the current scope as the
  // default id (so `entry refs` needs no id when scoped to an entry).
  {
    id: 'open-terminal',
    mode: '>',
    icon: '›',
    title: 'Open terminal',
    description: 'CLI console over the command engine',
    keys: ['↵'],
    navigatesTo: { view: 'terminal' },
  },
  {
    id: 'env-diff',
    mode: '>',
    icon: '⇄',
    title: 'Merge environments',
    description: 'diff + merge models & content',
    keys: ['↵'],
    availableInScope: spaceScoped,
    navigatesTo: { view: 'environments' },
  },
  {
    // Driven by the env-merge applier (not palette-listed). One content type,
    // source env → target env; reversible (delete if created, restore if updated).
    id: 'merge-content-type',
    mode: '>',
    icon: '⇄',
    title: 'Merge content type',
    destructive: true,
    availableInScope: () => false,
    dryRun: async (ctx) => {
      const { sourceEnv, targetEnv, typeId } = mergeParams(ctx);
      const source = envClient(ctx, sourceEnv);
      const target = envClient(ctx, targetEnv);
      const [src, tgt] = await Promise.all([source.getContentTypeRaw(typeId), target.getContentTypeRaw(typeId)]);
      if (!src) throw new Error(`Content type "${typeId}" not found in ${sourceEnv}`);
      return {
        summary: `${tgt ? 'Update' : 'Create'} "${typeId}" in ${targetEnv}`,
        affected: 1,
        warnings: [],
        targets: [typeId],
      };
    },
    run: async (ctx, opts) => {
      const { sourceEnv, targetEnv, typeId } = mergeParams(ctx);
      const source = envClient(ctx, sourceEnv);
      const target = envClient(ctx, targetEnv);
      const src = await source.getContentTypeRaw(typeId);
      if (!src) throw new Error(`Content type "${typeId}" not found in ${sourceEnv}`);
      // Capture the target's prior state so the inverse can restore or delete it.
      const prior = await target.getContentTypeRaw(typeId);
      await target.putContentType(src);
      opts?.onProgress?.(1, 1);
      return {
        kind: 'text',
        message: `Merged "${typeId}" into ${targetEnv}`,
        affected: 1,
        undo: prior
          ? async () => {
              await target.putContentType(prior);
            }
          : async () => {
              await target.deleteContentType(typeId);
            },
      };
    },
  },
  {
    // Driven by the env-merge applier (not palette-listed). One entry,
    // source env → target env; reversible (delete if created, restore if updated).
    id: 'merge-entry',
    mode: '>',
    icon: '⇄',
    title: 'Merge entry',
    destructive: true,
    availableInScope: () => false,
    dryRun: async (ctx) => {
      const { sourceEnv, targetEnv, entryId } = entryMergeParams(ctx);
      const [src, tgt] = await Promise.all([
        envClient(ctx, sourceEnv).getEntryRaw(entryId),
        envClient(ctx, targetEnv).getEntryRaw(entryId),
      ]);
      if (!src) throw new Error(`Entry "${entryId}" not found in ${sourceEnv}`);
      return {
        summary: `${tgt ? 'Update' : 'Create'} entry "${entryId}" in ${targetEnv}`,
        affected: 1,
        warnings: [],
        targets: [entryId],
      };
    },
    run: async (ctx, opts) => {
      const { sourceEnv, targetEnv, entryId } = entryMergeParams(ctx);
      const source = envClient(ctx, sourceEnv);
      const target = envClient(ctx, targetEnv);
      const src = await source.getEntryRaw(entryId);
      if (!src) throw new Error(`Entry "${entryId}" not found in ${sourceEnv}`);
      const prior = await target.getEntryRaw(entryId);
      const { published } = await target.putEntry(src);
      opts?.onProgress?.(1, 1);
      const wanted = src.sys.publishedVersion != null;
      return {
        kind: 'text',
        message:
          wanted && !published
            ? `Merged entry "${entryId}" as draft — publish skipped (check its references exist in ${targetEnv})`
            : `Merged entry "${entryId}" into ${targetEnv}`,
        affected: 1,
        undo: prior
          ? async () => {
              await target.putEntry(prior);
            }
          : async () => {
              await target.deleteEntry(entryId);
            },
      };
    },
  },
  {
    // Driven by the applier (auto-included for assets a merged entry references).
    // Copies the file across envs; reversible (delete if created, restore if updated).
    id: 'merge-asset',
    mode: '>',
    icon: '⇄',
    title: 'Merge asset',
    destructive: true,
    availableInScope: () => false,
    dryRun: async (ctx) => {
      const { sourceEnv, targetEnv, assetId } = assetMergeParams(ctx);
      const [src, tgt] = await Promise.all([
        envClient(ctx, sourceEnv).getAssetRaw(assetId),
        envClient(ctx, targetEnv).getAssetRaw(assetId),
      ]);
      if (!src) throw new Error(`Asset "${assetId}" not found in ${sourceEnv}`);
      return {
        summary: `${tgt ? 'Update' : 'Create'} asset "${assetId}" in ${targetEnv}`,
        affected: 1,
        warnings: [],
        targets: [assetId],
      };
    },
    run: async (ctx, opts) => {
      const { sourceEnv, targetEnv, assetId } = assetMergeParams(ctx);
      const source = envClient(ctx, sourceEnv);
      const target = envClient(ctx, targetEnv);
      const src = await source.getAssetRaw(assetId);
      if (!src) throw new Error(`Asset "${assetId}" not found in ${sourceEnv}`);
      const prior = await target.getAssetRaw(assetId);
      const { published } = await target.putAsset(src);
      opts?.onProgress?.(1, 1);
      const wanted = src.sys.publishedVersion != null;
      return {
        kind: 'text',
        message:
          wanted && !published
            ? `Copied asset "${assetId}" as draft — processing/publish incomplete`
            : `Merged asset "${assetId}" into ${targetEnv}`,
        affected: 1,
        undo: prior
          ? async () => {
              await target.putAsset(prior);
            }
          : async () => {
              await target.deleteAsset(assetId);
            },
      };
    },
  },
  {
    id: 'retry-hooks',
    mode: '>',
    icon: '⚡',
    title: 'Retry failing webhooks',
    meta: 'needs backend',
    destructive: true,
    disabled: true,
    availableInScope: spaceScoped,
  },
  {
    id: 'ask-agent-space',
    mode: '>',
    icon: '✦',
    title: 'Ask Agent',
    description: '“plan a safe migration”',
    keys: ['⌘A'],
    disabled: true,
    meta: 'Phase 9',
    availableInScope: spaceScoped,
  },

  // ── @ entries · # types · $ envs · ! jobs · ? help (Phase 2 makes live) ──
  {
    id: 'at-hint',
    mode: '@',
    icon: '@',
    title: 'Search entries',
    description: 'live entry search',
    meta: 'Phase 2',
    disabled: true,
  },

  { id: 'ct-page', mode: '#', icon: '#', title: 'page', meta: '38' },
  { id: 'ct-blog', mode: '#', icon: '#', title: 'blogPost', meta: '412' },
  { id: 'ct-hero', mode: '#', icon: '#', title: 'hero', meta: '9' },
  { id: 'ct-nav', mode: '#', icon: '#', title: 'navigation', meta: '3' },

  { id: 'env-master', mode: '$', icon: '⇄', title: 'master', description: 'default environment' },
  {
    id: 'env-staging',
    mode: '$',
    icon: '⇄',
    title: 'staging',
    description: '1 breaking drift',
    meta: 'needs backend',
    disabled: true,
  },

  {
    id: 'job-1',
    mode: '!',
    icon: '⟳',
    title: 'bulk unpublish',
    description: 'running',
    meta: 'needs backend',
    disabled: true,
  },
  { id: 'job-2', mode: '!', icon: '✓', title: 'env diff', description: 'done', meta: 'needs backend', disabled: true },

  { id: 'help-modes', mode: '?', icon: '?', title: 'Prefix modes', description: '> @ # $ ! ? switch what you search' },
  { id: 'help-keys', mode: '?', icon: '?', title: 'Keyboard', description: '↑↓ navigate · ↵ run · esc close' },
  {
    id: 'help-scope',
    mode: '?',
    icon: '?',
    title: 'Scope chip',
    description: 'remove it to operate on the whole space',
  },
];
