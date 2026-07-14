/**
 * Runbooks (Phase 8) — a re-runnable, ordered list of command invocations. A
 * runbook is captured from real runs (`recordRun` history) and replays them
 * through the SAME `dryRun`/`execute` core — palette runs, CLI one-liners, and
 * (later) agent plans all serialize to this one format. Not a parallel path:
 * a cell just holds a `CommandInvocation` the shell runs via `CommandFlow`.
 *
 * Client-only for now (localStorage). Scheduling + sharing (F8.4) need the
 * backend — see ROADMAP open decision #1.
 */
import type { CommandInvocation } from '../commands';

export interface RunbookCell {
  id: string;
  /** Human label (the command title at capture time). */
  title: string;
  invocation: CommandInvocation;
  destructive?: boolean;
  note?: string;
}

export interface Runbook {
  id: string;
  name: string;
  createdAt: number;
  cells: RunbookCell[];
}
