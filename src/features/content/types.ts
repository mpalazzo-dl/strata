/**
 * Content health (Phase 5, see `docs/content-health.md`). Schema-aware +
 * (backend-gated) Content-Semantics rules that scan the space and yield
 * observable **findings**, each a launch point for a command. A **report** is a
 * named, re-runnable set of rules. Pure: rules are functions over normalized
 * audit records + the content model + locales; the data layer supplies those.
 */
import type { AuditAsset, AuditEntry, ContentTypeRecord, Locale } from '../data';

export type Severity = 'info' | 'warn' | 'error';

export interface Finding {
  ruleId: string;
  /** 'none' = a placeholder (e.g. "semantics unavailable"), not a real hit. */
  targetType: 'entry' | 'asset' | 'none';
  targetId: string;
  title: string;
  detail: string;
  /** How to fix — open in Contentful, or run an existing command. */
  fix?: { kind: 'open' } | { kind: 'command'; commandId: string };
}

// ── Content Semantics seam (Pillar B) — feature-detected, backend-gated ──────

export type SemanticsStatus = 'active' | 'pending' | 'none' | 'unavailable';

/**
 * The Contentful **Content Semantics** API surface we consume (each ≤10 results).
 * Default impl is `unavailableSemantics`; a live impl calls the endpoints via
 * `sdk.cmaAdapter` once a backend/entitlement grants access.
 */
export interface SemanticsSource {
  status(): Promise<SemanticsStatus>;
  duplicates(entryId: string): Promise<Array<{ id: string; score: number }>>;
  referenceSuggestions(entryId: string, fieldId: string): Promise<Array<{ id: string }>>;
  search(query: string): Promise<Array<{ id: string }>>;
}

// ── Rules ────────────────────────────────────────────────────────────────────

export interface AuditContent {
  entries: AuditEntry[];
  assets: AuditAsset[];
}

export interface RuleContext {
  contentTypes: ContentTypeRecord[];
  locales: Locale[];
  semantics: SemanticsSource;
}

export interface Rule {
  id: string;
  title: string;
  description: string;
  severity: Severity;
  pillar: 'schema' | 'semantics';
  evaluate(content: AuditContent, ctx: RuleContext): Promise<Finding[]>;
}

// ── Reports (saved, re-runnable) ─────────────────────────────────────────────

export interface Report {
  id: string;
  name: string;
  ruleIds: string[];
  createdAt: number;
  /** Trend: counts per rule from the last run. */
  lastRun?: { at: number; counts: Record<string, number> };
}

export interface ReportResult {
  at: number;
  findings: Finding[];
  /** Real-hit count per rule (placeholders excluded). */
  counts: Record<string, number>;
}
