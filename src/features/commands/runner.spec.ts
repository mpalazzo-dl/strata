import { describe, expect, it } from 'vitest';
import { dryRun, execute } from './runner';
import type { CommandContext, CommandDef, DryRunPlan } from './types';

const ctx = { data: {} as never, scope: { type: 'space' } } as CommandContext;

const destructive: CommandDef = {
  id: 'd',
  mode: '>',
  icon: 'x',
  title: 'Destructive',
  destructive: true,
  dryRun: async () => ({ summary: 'x', affected: 3, warnings: [], targets: ['a', 'b', 'c'] }),
  run: async () => ({ kind: 'text', message: 'done' }),
};

describe('command runner (dry-run gating)', () => {
  it('blocks a destructive execute with no approved plan', async () => {
    await expect(execute(destructive, ctx)).rejects.toThrow(/dry-run/i);
  });

  it('allows execute with the approved plan, but only once', async () => {
    const plan = await dryRun(destructive, ctx);
    expect(plan.token).toBeTruthy();
    expect(plan.targets).toEqual(['a', 'b', 'c']);

    const result = await execute(destructive, ctx, { plan });
    expect(result.message).toBe('done');

    // the plan's token is single-use
    await expect(execute(destructive, ctx, { plan })).rejects.toThrow(/dry-run/i);
  });

  it('rejects a plan with an unknown token', async () => {
    const forged: DryRunPlan = { summary: '', affected: 0, warnings: [], targets: [], token: 'nope' };
    await expect(execute(destructive, ctx, { plan: forged })).rejects.toThrow(/dry-run/i);
  });

  it('runs non-destructive commands directly', async () => {
    const read: CommandDef = {
      id: 'r',
      mode: '>',
      icon: 'i',
      title: 'Read',
      run: async () => ({ kind: 'text', message: 'ok' }),
    };
    expect((await execute(read, ctx)).message).toBe('ok');
  });
});
