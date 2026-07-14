import { describe, expect, it } from 'vitest';
import { BUILTIN_COMMANDS } from './builtins';
import type { CommandContext, DryRunPlan } from './types';

const bulkUnpublish = BUILTIN_COMMANDS.find((c) => c.id === 'bulk-unpublish')!;

const entry = (id: string, refs: string[], published: boolean) => ({
  id,
  contentTypeId: 'page',
  title: id,
  updatedAt: 't',
  updatedBy: null,
  published,
  archived: false,
  refs: refs.map((targetId) => ({ field: 'link', targetId, targetType: 'Entry' as const })),
});

const plan = (targets: string[]): DryRunPlan => ({
  summary: '',
  affected: targets.length,
  warnings: [],
  targets,
  token: 't',
});

describe('bulk-unpublish command (real execution)', () => {
  it('dry-run targets = published entries directly linking to the scoped entry', async () => {
    // A is referenced by B (published), C (draft), D (published)
    const entries = [entry('A', [], true), entry('B', ['A'], true), entry('C', ['A'], false), entry('D', ['A'], true)];
    const ctx = {
      data: { getEntries: async () => entries, getAssets: async () => [] },
      scope: { type: 'entry', id: 'A' },
    } as unknown as CommandContext;

    const result = await bulkUnpublish.dryRun!(ctx);
    expect([...result.targets].sort()).toEqual(['B', 'D']); // published referrers only
    expect(result.affected).toBe(2);
  });

  it('run unpublishes exactly the plan targets, reports progress, and returns an undo', async () => {
    const unpublished: string[] = [];
    const republished: string[] = [];
    const progress: number[] = [];
    const ctx = {
      data: {
        unpublishEntry: async (id: string) => {
          unpublished.push(id);
        },
        publishEntry: async (id: string) => {
          republished.push(id);
        },
      },
      scope: { type: 'entry', id: 'A' },
    } as unknown as CommandContext;

    const result = await bulkUnpublish.run!(ctx, { plan: plan(['B', 'D']), onProgress: (d) => progress.push(d) });
    expect(unpublished).toEqual(['B', 'D']);
    expect(result.affected).toBe(2);
    expect(progress).toEqual([1, 2]);

    await result.undo!();
    expect(republished).toEqual(['B', 'D']); // undo re-publishes what it unpublished
  });

  it('unpublish-selection targets = published entries in the selection (F4.5)', async () => {
    const cmd = BUILTIN_COMMANDS.find((c) => c.id === 'unpublish-selection')!;
    const entries = [entry('A', [], true), entry('B', [], false), entry('C', [], true)];
    const ctx = {
      data: { getEntries: async () => entries },
      scope: { type: 'space' },
      selection: ['A', 'B', 'C', 'missing'],
    } as unknown as CommandContext;
    const result = await cmd.dryRun!(ctx);
    expect([...result.targets].sort()).toEqual(['A', 'C']); // published + in selection only
  });

  it('publish-selection targets = currently-unpublished entries in the selection', async () => {
    const cmd = BUILTIN_COMMANDS.find((c) => c.id === 'publish-selection')!;
    const entries = [entry('A', [], true), entry('B', [], false), entry('C', [], false)];
    const unpublished: string[] = [];
    const published: string[] = [];
    const ctx = {
      data: {
        getEntries: async () => entries,
        publishEntry: async (id: string) => void published.push(id),
        unpublishEntry: async (id: string) => void unpublished.push(id),
      },
      scope: { type: 'space' },
      selection: ['A', 'B', 'C', 'missing'],
    } as unknown as CommandContext;

    const preview = await cmd.dryRun!(ctx);
    expect([...preview.targets].sort()).toEqual(['B', 'C']); // unpublished + in selection only

    const result = await cmd.run!(ctx, { plan: plan(['B', 'C']) });
    expect(published).toEqual(['B', 'C']);
    expect(result.affected).toBe(2);
    await result.undo!();
    expect(unpublished).toEqual(['B', 'C']); // undo re-unpublishes
  });

  it('bulk-unpublish depth param: direct vs transitive targets (F2.2)', async () => {
    // A <- B <- C (all published): direct referrers of A = {B}; transitive = {B, C}.
    const entries = [entry('A', [], true), entry('B', ['A'], true), entry('C', ['B'], true)];
    const base = {
      data: { getEntries: async () => entries, getAssets: async () => [] },
      scope: { type: 'entry', id: 'A' },
    };
    const direct = await bulkUnpublish.dryRun!({ ...base, params: { depth: 'direct' } } as unknown as CommandContext);
    const transitive = await bulkUnpublish.dryRun!({
      ...base,
      params: { depth: 'transitive' },
    } as unknown as CommandContext);
    expect([...direct.targets].sort()).toEqual(['B']);
    expect([...transitive.targets].sort()).toEqual(['B', 'C']);
  });

  it('publish-entry / unpublish-entry derive the target from the entry scope', async () => {
    const publishEntry = BUILTIN_COMMANDS.find((c) => c.id === 'publish-entry')!;
    const unpublishEntry = BUILTIN_COMMANDS.find((c) => c.id === 'unpublish-entry')!;
    const entries = [entry('A', [], false), entry('B', [], true)];
    const ctxFor = (id: string) =>
      ({
        data: { getEntries: async () => entries },
        scope: { type: 'entry', id, title: id },
      }) as unknown as CommandContext;

    // A is unpublished → publish targets [A], unpublish targets [] (nothing to do)
    expect((await publishEntry.dryRun!(ctxFor('A'))).targets).toEqual(['A']);
    expect((await unpublishEntry.dryRun!(ctxFor('A'))).targets).toEqual([]);
    // B is published → the inverse
    expect((await publishEntry.dryRun!(ctxFor('B'))).targets).toEqual([]);
    expect((await unpublishEntry.dryRun!(ctxFor('B'))).targets).toEqual(['B']);
  });

  it('archive-selection targets non-archived entries; undo unarchives (F5.3)', async () => {
    const cmd = BUILTIN_COMMANDS.find((c) => c.id === 'archive-selection')!;
    const entries = [entry('A', [], true), entry('B', [], false)];
    const archived: string[] = [];
    const unarchived: string[] = [];
    const ctx = {
      data: {
        getEntries: async () => entries,
        archiveEntry: async (id: string) => void archived.push(id),
        unarchiveEntry: async (id: string) => void unarchived.push(id),
      },
      scope: { type: 'space' },
      selection: ['A', 'B', 'missing'],
    } as unknown as CommandContext;

    expect([...(await cmd.dryRun!(ctx)).targets].sort()).toEqual(['A', 'B']);
    const result = await cmd.run!(ctx, { plan: plan(['A', 'B']) });
    expect(archived).toEqual(['A', 'B']);
    await result.undo!();
    expect(unarchived).toEqual(['A', 'B']);
  });

  it('list-entries filters by type / status / links-to (F5.2)', async () => {
    const cmd = BUILTIN_COMMANDS.find((c) => c.id === 'list-entries')!;
    const e = (id: string, ct: string, pub: boolean, refs: string[] = []) => ({
      ...entry(id, refs, pub),
      contentTypeId: ct,
    });
    const entries = [e('a', 'page', true), e('b', 'blog', false), e('c', 'page', true, ['a'])];
    const base = { data: { getEntries: async () => entries }, scope: { type: 'space' } };
    const runWith = (params: Record<string, string>) => cmd.run!({ ...base, params } as unknown as CommandContext);

    expect((await runWith({ type: 'page' })).entries!.map((x) => x.id)).toEqual(['a', 'c']);
    expect((await runWith({ status: 'unpublished' })).entries!.map((x) => x.id)).toEqual(['b']);
    expect((await runWith({ linksTo: 'a' })).entries!.map((x) => x.id)).toEqual(['c']);
  });

  it('run stops when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const unpublished: string[] = [];
    const ctx = {
      data: { unpublishEntry: async (id: string) => void unpublished.push(id) },
      scope: { type: 'entry', id: 'A' },
    } as unknown as CommandContext;

    const result = await bulkUnpublish.run!(ctx, { plan: plan(['B', 'D']), signal: controller.signal });
    expect(unpublished).toEqual([]);
    expect(result.affected).toBe(0);
  });
});
