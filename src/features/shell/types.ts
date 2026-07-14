/**
 * Strata shell — the typed contract that future features build against.
 *
 * The scope/session that survive the sidebar → dialog → page escalation, and
 * the view-registry shape for the page rail. Command types live in the
 * `commands` feature.
 */
import type { ReactNode } from 'react';

/**
 * What the shell is currently operating on. Serialized through dialog
 * invocation parameters and page navigation params so it survives every hop.
 */
export type ShellScope =
  { type: 'space' } | { type: 'entry'; id: string; title: string } | { type: 'contentType'; id: string; name: string };

/** Continuity token generated at the first hop and carried on escalation. */
export interface SessionRef {
  id: string;
}

/**
 * A page rail destination. Features register views here later without
 * touching the shell layout.
 */
export interface ViewDef {
  /** URL path segment, e.g. "overview". */
  id: string;
  label: string;
  /** Rendered inside the rail item. */
  icon: ReactNode;
  /** Optional count badge; tone hints at severity. */
  badge?: { value: number; tone?: 'primary' | 'warning' };
  /** Pins the item to the bottom of the rail (e.g. Settings). */
  pinBottom?: boolean;
  /** Opens the app config location instead of routing to a page (host → sdk.navigator). */
  opensAppConfig?: boolean;
  render: () => ReactNode;
}
