/**
 * F1.5 — run history. Every dry-run / read / execute is recorded so runs are
 * reviewable and (later) replayable. Client-only for now: persisted in
 * localStorage (survives reloads, not a shared/durable log — that needs the
 * backend, same bucket as durable jobs).
 */
import type { CommandInvocation } from './types';

export interface RunRecord {
  id: string;
  commandId: string;
  title: string;
  kind: 'dry-run' | 'read' | 'execute';
  at: number;
  outcome: 'ok' | 'error';
  detail?: string;
  /** The invocation that produced this run — present ⇒ the run is replayable. */
  invocation?: CommandInvocation;
}

const KEY = 'strata:runHistory';
const MAX = 50;

export function recordRun(record: Omit<RunRecord, 'id' | 'at'>): RunRecord {
  const full: RunRecord = { ...record, id: makeId(), at: Date.now() };
  try {
    localStorage.setItem(KEY, JSON.stringify([full, ...getHistory()].slice(0, MAX)));
  } catch {
    /* localStorage unavailable — history is best-effort */
  }
  return full;
}

export function getHistory(): RunRecord[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as RunRecord[]) : [];
  } catch {
    return [];
  }
}

export function clearHistory(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

function makeId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `run-${Date.now()}-${Math.round(performance.now())}`;
}
