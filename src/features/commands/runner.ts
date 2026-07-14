import type { CommandContext, CommandDef, CommandResult, DryRunPlan, RunOptions } from './types';

/**
 * The runner enforces "dry-run first": a destructive command can only
 * `execute` with the approved plan whose token a prior `dryRun` minted, and
 * each token is single-use. Execute acts on exactly `plan.targets`, so the
 * preview and the mutation can't diverge. Read commands run directly.
 */
const issuedTokens = new Set<string>();
let tokenCounter = 0;

function makeToken(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  tokenCounter += 1;
  return `tok-${tokenCounter}`;
}

/** Produce a preview and mint a single-use execution token. */
export async function dryRun(def: CommandDef, ctx: CommandContext): Promise<DryRunPlan> {
  if (!def.dryRun) {
    throw new Error(`Command "${def.id}" has no dry run`);
  }
  const partial = await def.dryRun(ctx);
  const token = makeToken();
  issuedTokens.add(token);
  return { ...partial, token };
}

/**
 * Execute a command. Destructive commands require `opts.plan` carrying a valid,
 * unused dry-run token; that token is consumed here.
 */
export async function execute(def: CommandDef, ctx: CommandContext, opts?: RunOptions): Promise<CommandResult> {
  if (!def.run) {
    throw new Error(`Command "${def.id}" is not executable`);
  }
  if (def.destructive) {
    const token = opts?.plan?.token;
    if (!token || !issuedTokens.has(token)) {
      throw new Error(`Command "${def.id}" is destructive — a dry-run is required before execute`);
    }
    issuedTokens.delete(token);
  }
  return def.run(ctx, opts);
}
