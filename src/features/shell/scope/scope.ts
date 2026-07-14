/**
 * Serialization for the cross-location escalation flow (Sidebar/Dialog → Page).
 *
 * Contentful reflects `openCurrentAppPage({ path })` in the URL **path**
 * (`/app_installations/{id}{path}`), read on the page via
 * `window.location.pathname`. The query string is NOT reliably preserved, and
 * a `?` in the path can break navigation — so everything (target view + scoped
 * entry id + title) is encoded as **path segments only**, no query.
 *
 * (Intent for *internal* page navigation — a saved graph view, a focus node —
 * travels as react-router search params instead; see GraphView.)
 */
import type { ShellScope, SessionRef } from '../types';

/** Generate a fresh session id at the first hop. */
export function newSession(): SessionRef {
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `sess-${Math.abs(hashString(String(performance.now())))}`;
  return { id };
}

/**
 * Build the `openCurrentAppPage` path for a target rail view + scope.
 * `/graph` (space) or `/graph/entry/<id>/<title>` (entry) — path segments only.
 */
export function escalationPath(view: string, scope: ShellScope): string {
  let path = `/${view}`;
  if (scope.type === 'entry') {
    path += `/entry/${encodeURIComponent(scope.id)}/${encodeURIComponent(scope.title)}`;
  }
  return path;
}

export interface ParsedRoute {
  /** The target view id, or null if the path holds no known view. */
  view: string | null;
  scope: ShellScope;
}

/**
 * Parse the page's initial route from the iframe pathname. `knownViews` lets us
 * find the view segment regardless of any host base path.
 */
export function parseRoute(pathname: string, knownViews: string[]): ParsedRoute {
  const segments = pathname.split('/').filter(Boolean);

  // The view is the last segment that matches a known view id.
  let view: string | null = null;
  let viewIndex = -1;
  for (let i = segments.length - 1; i >= 0; i--) {
    if (knownViews.includes(segments[i])) {
      view = segments[i];
      viewIndex = i;
      break;
    }
  }

  // Entry scope: an `entry/<id>/<title>` triple after the view segment.
  let scope: ShellScope = { type: 'space' };
  const entryIndex = segments.indexOf('entry', viewIndex + 1);
  if (entryIndex !== -1 && segments[entryIndex + 1]) {
    const id = decodeURIComponent(segments[entryIndex + 1]);
    const title = segments[entryIndex + 2] ? decodeURIComponent(segments[entryIndex + 2]) : id;
    scope = { type: 'entry', id, title };
  }

  return { view, scope };
}

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}
