/**
 * Cross-location route hand-off via localStorage.
 *
 * All of the app's Contentful locations (sidebar, dialog, page) are iframes of
 * the SAME app origin, so they share localStorage. `openCurrentAppPage({path})`
 * changes the top-window URL, but the page iframe loads at its own root and
 * can't read that path (cross-origin) — so we stash the intended view + scope
 * here before navigating, and the page reads + clears it on mount.
 */
import type { ShellScope } from '../types';

const KEY = 'strata:pendingRoute';
const MAX_AGE_MS = 30_000;

/** Stash the intended route just before calling openCurrentAppPage. */
export function setPendingRoute(view: string, scope: ShellScope): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ view, scope, ts: Date.now() }));
  } catch {
    /* localStorage unavailable — the path fallback still applies */
  }
}

/** Read + clear the stashed route on the page. Null if absent or stale. */
export function takePendingRoute(): { view: string; scope: ShellScope } | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    localStorage.removeItem(KEY);
    const parsed = JSON.parse(raw) as { view?: string; scope?: ShellScope; ts?: number };
    if (!parsed?.view || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > MAX_AGE_MS) {
      return null;
    }
    return { view: parsed.view, scope: parsed.scope ?? { type: 'space' } };
  } catch {
    return null;
  }
}
