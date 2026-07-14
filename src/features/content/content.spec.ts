import { describe, expect, it } from 'vitest';
import { getRule, isEmpty } from './rules';
import { runReport } from './report';
import { createSemanticsSource, unavailableSemantics } from './semantics';
import type { SemanticsRequest } from './semantics';
import type { AuditContent, RuleContext, SemanticsSource } from './types';
import type { AuditAsset, AuditEntry, ContentTypeRecord } from '../data';

const locales = [
  { code: 'en-US', default: true },
  { code: 'de-DE', default: false },
];

const field = (id: string, over: Partial<ContentTypeRecord['fields'][number]> = {}) => ({
  id,
  name: id,
  type: 'Symbol',
  isArray: false,
  required: false,
  localized: false,
  linkContentTypes: [],
  ...over,
});

const ct = (id: string, fields: ContentTypeRecord['fields']): ContentTypeRecord => ({
  id,
  name: id,
  displayField: 'title',
  fieldCount: fields.length,
  fields,
});

const entry = (
  id: string,
  contentTypeId: string,
  fields: AuditEntry['fields'],
  refs: AuditEntry['refs'] = [],
): AuditEntry => ({
  id,
  contentTypeId,
  title: id,
  published: true,
  updatedAt: 't',
  fields,
  refs,
});

const asset = (id: string, over: Partial<AuditAsset> = {}): AuditAsset => ({
  id,
  title: id,
  isImage: true,
  description: {},
  published: true,
  ...over,
});

const ctx = (contentTypes: ContentTypeRecord[], semantics: SemanticsSource = unavailableSemantics): RuleContext => ({
  contentTypes,
  locales,
  semantics,
});

const run = (ruleId: string, content: AuditContent, context: RuleContext) =>
  getRule(ruleId)!.evaluate(content, context);
const empty: AuditContent = { entries: [], assets: [] };

describe('isEmpty', () => {
  it('treats null/""/[]/{} as empty, but not false or 0', () => {
    expect(isEmpty(null)).toBe(true);
    expect(isEmpty('')).toBe(true);
    expect(isEmpty([])).toBe(true);
    expect(isEmpty({})).toBe(true);
    expect(isEmpty(false)).toBe(false);
    expect(isEmpty(0)).toBe(false);
    expect(isEmpty('x')).toBe(false);
  });
});

describe('images-missing-alt', () => {
  it('flags images with an empty description, per missing locale', async () => {
    const content = { entries: [], assets: [asset('a1', { description: { 'en-US': 'alt' } }), asset('a2')] };
    const f = await run('images-missing-alt', content, ctx([]));
    expect(f.map((x) => x.targetId)).toEqual(['a1', 'a2']); // a1 missing de-DE, a2 missing both
    expect(f[0].detail).toContain('de-DE');
    expect(f[1].detail).toBe('no alt text');
  });
  it('ignores non-image assets', async () => {
    const f = await run('images-missing-alt', { entries: [], assets: [asset('a1', { isImage: false })] }, ctx([]));
    expect(f).toEqual([]);
  });
});

describe('entries-missing-localization', () => {
  it('flags localized fields present in default locale but empty elsewhere', async () => {
    const model = [ct('page', [field('title', { localized: true })])];
    const content = { assets: [], entries: [entry('e1', 'page', { title: { 'en-US': 'Home' } })] };
    const f = await run('entries-missing-localization', content, ctx(model));
    expect(f).toHaveLength(1);
    expect(f[0].detail).toBe('missing de-DE');
  });
  it('does not flag when the default locale is itself empty', async () => {
    const model = [ct('page', [field('title', { localized: true })])];
    const content = { assets: [], entries: [entry('e1', 'page', { title: {} })] };
    expect(await run('entries-missing-localization', content, ctx(model))).toEqual([]);
  });
});

describe('required-field-empty', () => {
  it('flags required fields empty in the default locale', async () => {
    const model = [ct('page', [field('slug', { required: true })])];
    const content = {
      assets: [],
      entries: [entry('e1', 'page', {}), entry('e2', 'page', { slug: { 'en-US': '/home' } })],
    };
    const f = await run('required-field-empty', content, ctx(model));
    expect(f.map((x) => x.targetId)).toEqual(['e1']);
    expect(f[0].detail).toContain('slug');
  });
});

describe('orphaned-entries', () => {
  it('flags published entries nothing references', async () => {
    const ref = (id: string) => ({ field: 'link', targetId: id, targetType: 'Entry' as const });
    const content = {
      assets: [],
      entries: [entry('home', 'page', {}, [ref('about')]), entry('about', 'page', {}), entry('lonely', 'page', {})],
    };
    const f = await run('orphaned-entries', content, ctx([]));
    expect(f.map((x) => x.targetId).sort()).toEqual(['home', 'lonely']); // 'about' is referenced
  });
});

describe('unused-assets', () => {
  it('flags assets no entry references', async () => {
    const ref = (id: string) => ({ field: 'img', targetId: id, targetType: 'Asset' as const });
    const content = { assets: [asset('a1'), asset('a2')], entries: [entry('e1', 'page', {}, [ref('a1')])] };
    const f = await run('unused-assets', content, ctx([]));
    expect(f.map((x) => x.targetId)).toEqual(['a2']);
  });
});

describe('semantics rules degrade when unavailable', () => {
  it('duplicate-content yields a single "unavailable" placeholder (not a real hit)', async () => {
    const f = await run('duplicate-content', empty, ctx([]));
    expect(f).toHaveLength(1);
    expect(f[0].targetType).toBe('none');
    expect(f[0].detail).toContain('needs a Content Semantics index');
  });

  it('uses live semantics when the index is active', async () => {
    const live: SemanticsSource = {
      status: async () => 'active',
      duplicates: async (id) => (id === 'e1' ? [{ id: 'e9', score: 0.98 }] : []),
      referenceSuggestions: async () => [],
      search: async () => [],
    };
    const content = { assets: [], entries: [entry('e1', 'page', {}), entry('e2', 'page', {})] };
    const f = await run('duplicate-content', content, ctx([], live));
    expect(f.map((x) => x.targetId)).toEqual(['e1']);
  });
});

describe('createSemanticsSource (live, via cma.raw)', () => {
  const ids = { spaceId: 's1', environmentId: 'master' };

  it('falls back to unavailable when there is no raw client', async () => {
    expect(await createSemanticsSource(undefined, ids).status()).toBe('unavailable');
  });

  it('detects an ACTIVE index and maps duplicate results', async () => {
    const req = {
      get: async () => ({ items: [{ sys: { status: 'ACTIVE' } }] }),
      post: async () => ({ items: [{ sys: { entity: { sys: { id: 'e9' } } }, label: 'high' }] }),
    } as unknown as SemanticsRequest;
    const src = createSemanticsSource(req, ids);
    expect(await src.status()).toBe('active');
    expect(await src.duplicates('e1')).toEqual([{ id: 'e9', score: 0.9 }]);
  });

  it('reports none when the index list is empty, and degrades on error', async () => {
    const noneReq = { get: async () => ({ items: [] }), post: async () => ({}) } as unknown as SemanticsRequest;
    expect(await createSemanticsSource(noneReq, ids).status()).toBe('none');
    const throwing = {
      get: async () => {
        throw new Error('403');
      },
      post: async () => {
        throw new Error('403');
      },
    } as unknown as SemanticsRequest;
    const src = createSemanticsSource(throwing, ids);
    expect(await src.status()).toBe('unavailable');
    expect(await src.duplicates('e1')).toEqual([]);
    expect(await src.search('hi')).toEqual([]);
  });
});

describe('runReport', () => {
  it('runs multiple rules, counting only real hits (placeholders excluded)', async () => {
    const model = [ct('page', [field('slug', { required: true })])];
    const content = { assets: [asset('a1')], entries: [entry('e1', 'page', {})] };
    const result = await runReport(
      ['images-missing-alt', 'required-field-empty', 'duplicate-content'],
      content,
      ctx(model),
      123,
    );
    expect(result.at).toBe(123);
    expect(result.counts).toEqual({ 'images-missing-alt': 1, 'required-field-empty': 1, 'duplicate-content': 0 });
    // findings still include the placeholder, but it isn't counted
    expect(result.findings.some((f) => f.targetType === 'none')).toBe(true);
  });
});
