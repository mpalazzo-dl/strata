import type { AssetProps, ContentTypeProps, EntryProps } from 'contentful-management';
import type {
  AssetRecord,
  AuditAsset,
  AuditEntry,
  ContentTypeField,
  ContentTypeRecord,
  EntryRecord,
  ReferenceLink,
} from './types';

/** Fields are keyed by locale; take the first available locale's value. */
function firstLocaleValue<T = unknown>(fieldMap: unknown): T | undefined {
  if (fieldMap && typeof fieldMap === 'object') {
    const values = Object.values(fieldMap as Record<string, T>);
    return values.length > 0 ? values[0] : undefined;
  }
  return undefined;
}

function isLink(value: unknown): value is { sys: { id: string; linkType: 'Entry' | 'Asset' } } {
  const sys = (value as { sys?: { type?: string; linkType?: string; id?: string } })?.sys;
  return !!sys && sys.type === 'Link' && (sys.linkType === 'Entry' || sys.linkType === 'Asset');
}

/** Union of every `linkContentType` constraint across a validation list. */
function linkContentTypesFrom(validations: unknown): string[] {
  if (!Array.isArray(validations)) return [];
  const out = new Set<string>();
  for (const v of validations) {
    const ids = (v as { linkContentType?: unknown })?.linkContentType;
    if (Array.isArray(ids)) for (const id of ids) if (typeof id === 'string') out.add(id);
  }
  return [...out];
}

/** Map a raw CMA field to the trimmed shape the content-model view needs. */
function normalizeField(field: Record<string, unknown>): ContentTypeField {
  const type = String(field.type ?? '');
  const isArray = type === 'Array';
  // For arrays, the reference info lives on `items`; otherwise on the field itself.
  const source = (isArray ? (field.items as Record<string, unknown> | undefined) : field) ?? {};
  const linkType = source.linkType === 'Entry' || source.linkType === 'Asset' ? source.linkType : undefined;
  return {
    id: String(field.id ?? ''),
    name: String(field.name || field.id || ''),
    type,
    linkType,
    isArray,
    required: Boolean(field.required),
    localized: Boolean(field.localized),
    linkContentTypes: linkType ? linkContentTypesFrom(source.validations) : [],
  };
}

/** Every field of a content type, trimmed to what the model visualizer needs. */
export function extractContentTypeFields(ct: ContentTypeProps): ContentTypeField[] {
  return Array.isArray(ct.fields) ? ct.fields.map((f) => normalizeField(f as unknown as Record<string, unknown>)) : [];
}

export function normalizeContentType(ct: ContentTypeProps): ContentTypeRecord {
  const fields = extractContentTypeFields(ct);
  return {
    id: ct.sys.id,
    name: ct.name || ct.sys.id,
    displayField: ct.displayField ?? null,
    fieldCount: fields.length,
    fields,
  };
}

/** Collect every entry/asset link across all fields + locales. */
export function extractRefs(fields: Record<string, unknown>): ReferenceLink[] {
  const refs: ReferenceLink[] = [];
  for (const [field, localeMap] of Object.entries(fields ?? {})) {
    for (const value of Object.values((localeMap ?? {}) as Record<string, unknown>)) {
      const candidates = Array.isArray(value) ? value : [value];
      for (const candidate of candidates) {
        if (isLink(candidate)) {
          refs.push({ field, targetId: candidate.sys.id, targetType: candidate.sys.linkType });
        }
      }
    }
  }
  return refs;
}

export function normalizeEntry(entry: EntryProps, contentType?: ContentTypeRecord): EntryRecord {
  const displayField = contentType?.displayField;
  const title = (displayField && firstLocaleValue<string>(entry.fields?.[displayField])) || entry.sys.id;
  return {
    id: entry.sys.id,
    contentTypeId: entry.sys.contentType.sys.id,
    title: String(title),
    updatedAt: entry.sys.updatedAt,
    updatedBy: entry.sys.updatedBy?.sys.id ?? null,
    published: entry.sys.publishedVersion != null,
    archived: entry.sys.archivedVersion != null,
    refs: extractRefs(entry.fields as Record<string, unknown>),
  };
}

export function normalizeAsset(asset: AssetProps): AssetRecord {
  const file = firstLocaleValue<{ fileName?: string }>(asset.fields?.file);
  return {
    id: asset.sys.id,
    title: String(firstLocaleValue<string>(asset.fields?.title) ?? asset.sys.id),
    fileName: file?.fileName ?? null,
    updatedAt: asset.sys.updatedAt,
    updatedBy: asset.sys.updatedBy?.sys.id ?? null,
    published: asset.sys.publishedVersion != null,
  };
}

/** Phase 5 — keep raw field values (per locale) for content-health rules. */
export function normalizeAuditEntry(entry: EntryProps, contentType?: ContentTypeRecord): AuditEntry {
  const displayField = contentType?.displayField;
  const title = (displayField && firstLocaleValue<string>(entry.fields?.[displayField])) || entry.sys.id;
  return {
    id: entry.sys.id,
    contentTypeId: entry.sys.contentType.sys.id,
    title: String(title),
    published: entry.sys.publishedVersion != null,
    updatedAt: entry.sys.updatedAt,
    fields: (entry.fields ?? {}) as Record<string, Record<string, unknown>>,
    refs: extractRefs(entry.fields as Record<string, unknown>),
  };
}

export function normalizeAuditAsset(asset: AssetProps): AuditAsset {
  const file = firstLocaleValue<{ contentType?: string }>(asset.fields?.file);
  const isImage = typeof file?.contentType === 'string' && file.contentType.startsWith('image/');
  return {
    id: asset.sys.id,
    title: String(firstLocaleValue<string>(asset.fields?.title) ?? asset.sys.id),
    isImage,
    description: (asset.fields?.description ?? {}) as Record<string, unknown>,
    published: asset.sys.publishedVersion != null,
  };
}
