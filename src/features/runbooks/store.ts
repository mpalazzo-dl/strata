/**
 * Runbook persistence — localStorage CRUD, the same client-only bucket as run
 * history (durable/shared storage + scheduling need the backend). Kept pure of
 * React so it's unit-testable against jsdom's localStorage.
 */
import type { Runbook, RunbookCell } from './types';

const KEY = 'strata:runbooks';

function makeId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `rb-${Date.now()}-${Math.round(performance.now())}`;
}

function read(): Runbook[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Runbook[]) : [];
  } catch {
    return [];
  }
}

function write(list: Runbook[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* best-effort — storage may be unavailable */
  }
}

export function listRunbooks(): Runbook[] {
  return read();
}

export function getRunbook(id: string): Runbook | undefined {
  return read().find((r) => r.id === id);
}

export function createRunbook(name: string): Runbook {
  const runbook: Runbook = { id: makeId(), name: name.trim() || 'Untitled runbook', createdAt: Date.now(), cells: [] };
  write([runbook, ...read()]);
  return runbook;
}

export function renameRunbook(id: string, name: string): void {
  write(read().map((r) => (r.id === id ? { ...r, name: name.trim() || r.name } : r)));
}

export function deleteRunbook(id: string): void {
  write(read().filter((r) => r.id !== id));
}

/** Append a cell to a runbook; returns the created cell (with its id). */
export function addCell(runbookId: string, cell: Omit<RunbookCell, 'id'>): RunbookCell | undefined {
  const created: RunbookCell = { ...cell, id: makeId() };
  let found = false;
  write(
    read().map((r) => {
      if (r.id !== runbookId) return r;
      found = true;
      return { ...r, cells: [...r.cells, created] };
    }),
  );
  return found ? created : undefined;
}

export function removeCell(runbookId: string, cellId: string): void {
  write(read().map((r) => (r.id === runbookId ? { ...r, cells: r.cells.filter((c) => c.id !== cellId) } : r)));
}
