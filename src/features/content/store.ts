/**
 * Saved reports — named, re-runnable rule sets (same client-only localStorage
 * pattern as runbooks/plans). `recordRun` stamps the last-run counts so the UI
 * shows a trend. Pure of React; unit-testable against jsdom's localStorage.
 */
import type { Report } from './types';

const KEY = 'strata:reports';

function makeId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `rep-${Date.now()}-${Math.round(performance.now())}`;
}

function read(): Report[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Report[]) : [];
  } catch {
    return [];
  }
}

function write(list: Report[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* best-effort */
  }
}

export function listReports(): Report[] {
  return read();
}

export function createReport(name: string, ruleIds: string[]): Report {
  const report: Report = { id: makeId(), name: name.trim() || 'Untitled report', ruleIds, createdAt: Date.now() };
  write([report, ...read()]);
  return report;
}

export function deleteReport(id: string): void {
  write(read().filter((r) => r.id !== id));
}

export function recordReportRun(id: string, counts: Record<string, number>, at: number = Date.now()): void {
  write(read().map((r) => (r.id === id ? { ...r, lastRun: { at, counts } } : r)));
}
