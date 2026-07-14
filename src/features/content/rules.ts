/**
 * The content-health rule set. Pillar A (schema-aware) runs on data we fetch
 * today; Pillar B (Content Semantics) evaluates the `SemanticsSource` seam and
 * degrades to an "unavailable" placeholder when there's no live index. Adding a
 * rule = adding one entry here; the engine doesn't change.
 */
import type { Finding, Rule, SemanticsStatus } from './types';

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** A field value counts as empty for null/''/[]/{} — but not false or 0. */
export function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true;
  if (Array.isArray(value)) return value.length === 0;
  if (isPlainObject(value)) return Object.keys(value).length === 0;
  return false;
}

const defaultLocaleCode = (locales: { code: string; default: boolean }[]): string =>
  locales.find((l) => l.default)?.code ?? locales[0]?.code ?? 'en-US';

/** Semantic endpoints are per-entry (≤10 results each); cap how many we probe per run. */
const SEMANTIC_SCAN_CAP = 100;

/** Pillar-B placeholder when there's no active semantics index. */
const semanticsUnavailable = (ruleId: string, status: SemanticsStatus): Finding => ({
  ruleId,
  targetType: 'none',
  targetId: '',
  title: 'Content Semantics unavailable',
  detail:
    status === 'unavailable' ? 'needs a Content Semantics index (premium / backend)' : `search index is ${status}`,
});

// ── Pillar A — schema-aware ──────────────────────────────────────────────────

const imagesMissingAlt: Rule = {
  id: 'images-missing-alt',
  title: 'Images missing alt text',
  description: 'Image assets whose description (Contentful’s alt-text field) is empty.',
  severity: 'warn',
  pillar: 'schema',
  evaluate: async ({ assets }, { locales }) => {
    const findings: Finding[] = [];
    for (const a of assets) {
      if (!a.isImage) continue;
      const missing = locales.filter((l) => isEmpty(a.description[l.code]));
      if (missing.length === 0) continue;
      findings.push({
        ruleId: 'images-missing-alt',
        targetType: 'asset',
        targetId: a.id,
        title: a.title,
        detail:
          missing.length === locales.length
            ? 'no alt text'
            : `missing alt text (${missing.map((l) => l.code).join(', ')})`,
        fix: { kind: 'open' },
      });
    }
    return findings;
  },
};

const entriesMissingLocalization: Rule = {
  id: 'entries-missing-localization',
  title: 'Entries missing localization',
  description: 'Localized fields populated in the default locale but empty in another.',
  severity: 'warn',
  pillar: 'schema',
  evaluate: async ({ entries }, { contentTypes, locales }) => {
    if (locales.length < 2) return [];
    const def = defaultLocaleCode(locales);
    const others = locales.filter((l) => l.code !== def);
    const byType = new Map(contentTypes.map((ct) => [ct.id, ct]));
    const findings: Finding[] = [];
    for (const e of entries) {
      const ct = byType.get(e.contentTypeId);
      if (!ct) continue;
      const missing = new Set<string>();
      for (const f of ct.fields) {
        if (!f.localized) continue;
        const map = e.fields[f.id] ?? {};
        if (isEmpty(map[def])) continue; // nothing to translate
        for (const l of others) if (isEmpty(map[l.code])) missing.add(l.code);
      }
      if (missing.size) {
        findings.push({
          ruleId: 'entries-missing-localization',
          targetType: 'entry',
          targetId: e.id,
          title: e.title,
          detail: `missing ${[...missing].join(', ')}`,
          fix: { kind: 'open' },
        });
      }
    }
    return findings;
  },
};

const requiredFieldEmpty: Rule = {
  id: 'required-field-empty',
  title: 'Required field empty',
  description: 'Required fields with no value in the default locale (a publish blocker).',
  severity: 'error',
  pillar: 'schema',
  evaluate: async ({ entries }, { contentTypes, locales }) => {
    const def = defaultLocaleCode(locales);
    const byType = new Map(contentTypes.map((ct) => [ct.id, ct]));
    const findings: Finding[] = [];
    for (const e of entries) {
      const ct = byType.get(e.contentTypeId);
      if (!ct) continue;
      const empty = ct.fields.filter((f) => f.required && isEmpty((e.fields[f.id] ?? {})[def]));
      if (empty.length) {
        findings.push({
          ruleId: 'required-field-empty',
          targetType: 'entry',
          targetId: e.id,
          title: e.title,
          detail: `empty: ${empty.map((f) => f.name).join(', ')}`,
          fix: { kind: 'open' },
        });
      }
    }
    return findings;
  },
};

const orphanedEntries: Rule = {
  id: 'orphaned-entries',
  title: 'Orphaned entries',
  description: 'Published entries that no other entry references.',
  severity: 'info',
  pillar: 'schema',
  evaluate: async ({ entries }) => {
    const referenced = new Set<string>();
    for (const e of entries) for (const r of e.refs) if (r.targetType === 'Entry') referenced.add(r.targetId);
    return entries
      .filter((e) => e.published && !referenced.has(e.id))
      .map((e) => ({
        ruleId: 'orphaned-entries',
        targetType: 'entry' as const,
        targetId: e.id,
        title: e.title,
        detail: 'not referenced by any entry',
        fix: { kind: 'open' as const },
      }));
  },
};

const unusedAssets: Rule = {
  id: 'unused-assets',
  title: 'Unused assets',
  description: 'Assets not referenced by any entry.',
  severity: 'info',
  pillar: 'schema',
  evaluate: async ({ entries, assets }) => {
    const referenced = new Set<string>();
    for (const e of entries) for (const r of e.refs) if (r.targetType === 'Asset') referenced.add(r.targetId);
    return assets
      .filter((a) => !referenced.has(a.id))
      .map((a) => ({
        ruleId: 'unused-assets',
        targetType: 'asset' as const,
        targetId: a.id,
        title: a.title,
        detail: 'not used by any entry',
        fix: { kind: 'open' as const },
      }));
  },
};

// ── Pillar B — Content Semantics (backend-gated) ─────────────────────────────

const duplicateContent: Rule = {
  id: 'duplicate-content',
  title: 'Duplicate content',
  description: 'Entries that Content Semantics flags as likely duplicates.',
  severity: 'info',
  pillar: 'semantics',
  evaluate: async ({ entries }, { semantics }) => {
    const status = await semantics.status();
    if (status !== 'active') return [semanticsUnavailable('duplicate-content', status)];
    const findings: Finding[] = [];
    for (const e of entries.slice(0, SEMANTIC_SCAN_CAP)) {
      const dups = await semantics.duplicates(e.id);
      if (dups.length) {
        findings.push({
          ruleId: 'duplicate-content',
          targetType: 'entry',
          targetId: e.id,
          title: e.title,
          detail: `${dups.length} likely duplicate${dups.length > 1 ? 's' : ''}`,
          fix: { kind: 'open' },
        });
      }
    }
    return findings;
  },
};

const shouldLink: Rule = {
  id: 'should-link',
  title: 'Should-link (reference suggestions)',
  description: 'Empty reference fields that Content Semantics suggests links for.',
  severity: 'info',
  pillar: 'semantics',
  evaluate: async ({ entries }, { contentTypes, semantics }) => {
    const status = await semantics.status();
    if (status !== 'active') return [semanticsUnavailable('should-link', status)];
    const byType = new Map(contentTypes.map((ct) => [ct.id, ct]));
    const findings: Finding[] = [];
    for (const e of entries.slice(0, SEMANTIC_SCAN_CAP)) {
      const ct = byType.get(e.contentTypeId);
      if (!ct) continue;
      for (const f of ct.fields.filter((x) => x.linkType === 'Entry')) {
        const map = e.fields[f.id] ?? {};
        const empty = Object.keys(map).length === 0 || Object.values(map).every(isEmpty);
        if (!empty) continue;
        const sugg = await semantics.referenceSuggestions(e.id, f.id);
        if (sugg.length) {
          findings.push({
            ruleId: 'should-link',
            targetType: 'entry',
            targetId: e.id,
            title: e.title,
            detail: `${f.name}: ${sugg.length} suggestion${sugg.length > 1 ? 's' : ''}`,
            fix: { kind: 'open' },
          });
        }
      }
    }
    return findings;
  },
};

export const RULES: Rule[] = [
  imagesMissingAlt,
  entriesMissingLocalization,
  requiredFieldEmpty,
  orphanedEntries,
  unusedAssets,
  duplicateContent,
  shouldLink,
];

export const getRule = (id: string): Rule | undefined => RULES.find((r) => r.id === id);
