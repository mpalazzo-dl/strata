/**
 * Content-model diff (Phase 6, M1) — pure.
 *
 * Compares two environments' content types and describes what merging `source`
 * INTO `target` would do, classified safe / review / breaking. The mergeable
 * unit is the whole content type; per-field changes are carried as detail.
 */
import type { ContentTypeField, ContentTypeRecord } from '../data';
import { maxImpact, type DiffImpact, type DiffItem, type FieldChange } from './types';

/** Short human field type, mirroring Contentful's field editor labels. */
function fieldTypeLabel(f: ContentTypeField): string {
  if (f.linkType === 'Entry') return f.isArray ? 'References, many' : 'Reference';
  if (f.linkType === 'Asset') return f.isArray ? 'Media, many' : 'Media';
  if (f.isArray) return 'List';
  const friendly: Record<string, string> = {
    Symbol: 'Short text',
    Text: 'Long text',
    RichText: 'Rich text',
    Integer: 'Number',
    Number: 'Decimal',
    Boolean: 'Boolean',
    Date: 'Date & time',
    Location: 'Location',
    Object: 'JSON object',
  };
  return friendly[f.type] ?? f.type;
}

/** Same set of ids, order-independent. */
function sameSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((x) => set.has(x));
}

/** True if `source`'s allowed link targets are a strict subset of `target`'s (narrowing). */
function isNarrowed(source: string[], target: string[]): boolean {
  // Unconstrained ([]) means "any"; narrowing from any → specific is a tightening.
  if (target.length === 0 && source.length > 0) return true;
  if (source.length === 0) return false;
  const t = new Set(target);
  return source.every((x) => t.has(x)) && source.length < target.length;
}

/** Classify what merging source-field `s` over target-field `t` does. */
function classifyChange(s: ContentTypeField, t: ContentTypeField): { impact: DiffImpact; detail: string } | null {
  const notes: string[] = [];
  let impact: DiffImpact = 'safe';
  const worse = (i: DiffImpact) => (impact = maxImpact([impact, i]));

  if (s.type !== t.type || s.isArray !== t.isArray || s.linkType !== t.linkType) {
    worse('breaking');
    notes.push(`type ${fieldTypeLabel(t)} → ${fieldTypeLabel(s)}`);
  }
  if (!sameSet(s.linkContentTypes, t.linkContentTypes)) {
    if (isNarrowed(s.linkContentTypes, t.linkContentTypes)) {
      worse('breaking');
      notes.push('reference targets narrowed');
    } else {
      worse('review');
      notes.push('reference targets changed');
    }
  }
  if (s.required !== t.required) {
    if (s.required) {
      worse('review');
      notes.push('now required');
    } else {
      notes.push('now optional');
    }
  }
  if (s.localized !== t.localized) {
    worse('review');
    notes.push(s.localized ? 'now localized' : 'no longer localized');
  }

  if (!notes.length) return null;
  return { impact, detail: `~ ${s.name}: ${notes.join(', ')}` };
}

/** Field-level changes applying `source` type over `target` type would produce. */
function diffFields(source: ContentTypeRecord, target: ContentTypeRecord): FieldChange[] {
  const targetFields = new Map(target.fields.map((f) => [f.id, f]));
  const sourceFields = new Map(source.fields.map((f) => [f.id, f]));
  const changes: FieldChange[] = [];

  for (const s of source.fields) {
    const t = targetFields.get(s.id);
    if (!t) {
      const impact: DiffImpact = s.required ? 'review' : 'safe';
      changes.push({
        fieldId: s.id,
        op: 'add',
        impact,
        detail: `+ ${s.name} (${fieldTypeLabel(s)}, ${s.required ? 'required' : 'optional'})`,
      });
      continue;
    }
    const changed = classifyChange(s, t);
    if (changed) changes.push({ fieldId: s.id, op: 'change', impact: changed.impact, detail: changed.detail });
  }

  // Fields in target but not source — a full type update would drop them.
  for (const t of target.fields) {
    if (!sourceFields.has(t.id)) {
      changes.push({ fieldId: t.id, op: 'remove', impact: 'breaking', detail: `− ${t.name} removed` });
    }
  }

  return changes;
}

export function diffContentTypes(source: ContentTypeRecord[], target: ContentTypeRecord[]): DiffItem[] {
  const targetById = new Map(target.map((t) => [t.id, t]));
  const sourceById = new Map(source.map((t) => [t.id, t]));
  const items: DiffItem[] = [];

  for (const s of source) {
    const t = targetById.get(s.id);
    if (!t) {
      items.push({
        key: `contentType:add:${s.id}`,
        section: 'contentType',
        op: 'add',
        impact: 'safe',
        id: s.id,
        title: s.name,
        detail: `+ new content type (${s.fields.length} field${s.fields.length === 1 ? '' : 's'})`,
        // A new type's fields all arrive — list them so the card can expand.
        fieldChanges: s.fields.map((f) => ({
          fieldId: f.id,
          op: 'add' as const,
          impact: 'safe' as const,
          detail: `+ ${f.name} (${fieldTypeLabel(f)}${f.required ? ', required' : ''})`,
        })),
      });
      continue;
    }
    const fieldChanges = diffFields(s, t);
    if (fieldChanges.length) {
      items.push({
        key: `contentType:change:${s.id}`,
        section: 'contentType',
        op: 'change',
        impact: maxImpact(fieldChanges.map((c) => c.impact)),
        id: s.id,
        title: s.name,
        detail: `${fieldChanges.length} field change${fieldChanges.length === 1 ? '' : 's'}`,
        fieldChanges,
      });
    }
  }

  // Types present in target but absent from source — merging would remove them.
  for (const t of target) {
    if (!sourceById.has(t.id)) {
      items.push({
        key: `contentType:remove:${t.id}`,
        section: 'contentType',
        op: 'remove',
        impact: 'breaking',
        id: t.id,
        title: t.name,
        detail: '− content type not in source',
      });
    }
  }

  return items;
}
