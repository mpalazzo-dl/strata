import { describe, expect, it } from 'vitest';
import { getCommand } from '../commands';
import { parseLine } from './parse';
import { resolveLine } from './resolve';
import type { CliContext } from './types';

const ctx: CliContext = {
  getCommand,
  entries: [
    { id: 'e1', title: 'Home page', contentTypeId: 'page' },
    { id: 'e2', title: 'About', contentTypeId: 'page' },
  ],
  contentTypes: [{ id: 'page', name: 'Page' }],
};

const resolve = (line: string) => resolveLine(parseLine(line), ctx);

describe('resolveLine', () => {
  it('maps a read command to its registry def with scope', () => {
    const r = resolve('entry refs e1');
    expect(r.status).toBe('command');
    if (r.status !== 'command') return;
    expect(r.def.id).toBe('list-referencing');
    expect(r.scope).toEqual({ type: 'entry', id: 'e1', title: 'Home page' });
    expect(r.destructive).toBe(false);
  });

  it('maps unpublish to a destructive selection command', () => {
    const r = resolve('entry unpublish e1 e2');
    expect(r.status).toBe('command');
    if (r.status !== 'command') return;
    expect(r.def.id).toBe('unpublish-selection');
    expect(r.selection).toEqual(['e1', 'e2']);
    expect(r.destructive).toBe(true);
  });

  it('maps publish to the inverse selection command', () => {
    const r = resolve('entry publish e1 e2');
    expect(r.status).toBe('command');
    if (r.status !== 'command') return;
    expect(r.def.id).toBe('publish-selection');
    expect(r.selection).toEqual(['e1', 'e2']);
    expect(r.destructive).toBe(true);
  });

  it('maps archive to a destructive selection command', () => {
    const r = resolve('entry archive e1 e2');
    expect(r.status).toBe('command');
    if (r.status !== 'command') return;
    expect(r.def.id).toBe('archive-selection');
    expect(r.selection).toEqual(['e1', 'e2']);
    expect(r.destructive).toBe(true);
  });

  it('maps a structured entry query with flags → command params', () => {
    const r = resolve('entry list --type=blogPost --status=published');
    expect(r.status).toBe('command');
    if (r.status !== 'command') return;
    expect(r.def.id).toBe('list-entries');
    expect(r.scope).toEqual({ type: 'space' });
    expect(r.params).toEqual({ type: 'blogPost', status: 'published' });
  });

  it('maps --links-to to the linksTo param', () => {
    const r = resolve('entry list --links-to=e1');
    expect(r.status).toBe('command');
    if (r.status !== 'command') return;
    expect(r.params).toEqual({ linksTo: 'e1' });
  });

  it('threads a validated flag into command params', () => {
    const r = resolve('entry unpublish-referrers e1 --depth=transitive');
    expect(r.status).toBe('command');
    if (r.status !== 'command') return;
    expect(r.def.id).toBe('bulk-unpublish');
    expect(r.params).toEqual({ depth: 'transitive' });
  });

  it('rejects an out-of-range flag value', () => {
    const r = resolve('entry unpublish-referrers e1 --depth=sideways');
    expect(r.status).toBe('error');
  });

  it('maps whole-space graph to a space-scoped command', () => {
    const r = resolve('graph');
    expect(r.status).toBe('command');
    if (r.status !== 'command') return;
    expect(r.def.id).toBe('open-graph');
    expect(r.scope).toEqual({ type: 'space' });
  });

  it('resolves a content-type command', () => {
    const r = resolve('type new page');
    expect(r.status).toBe('command');
    if (r.status !== 'command') return;
    expect(r.def.id).toBe('new-entry');
    expect(r.scope).toEqual({ type: 'contentType', id: 'page', name: 'Page' });
  });

  it('marks backend-gated verbs unsupported, not errors', () => {
    expect(resolve('env diff').status).toBe('unsupported');
    expect(resolve('webhook retry').status).toBe('unsupported');
  });

  it('prints help as info', () => {
    const r = resolve('help');
    expect(r.status).toBe('info');
    if (r.status !== 'info') return;
    expect(r.detail).toContain('entry');
  });

  it('errors helpfully on partial and unknown commands', () => {
    expect(resolve('entry').status).toBe('error');
    expect(resolve('bogus').status).toBe('error');
    expect(resolve('entry refs').status).toBe('error'); // missing id, no scope
    expect(resolve('entry unpublish').status).toBe('error'); // no ids, no scope
  });
});

describe('resolveLine — ambient scope fills in the id', () => {
  const scoped: CliContext = { ...ctx, scope: { type: 'entry', id: 'e1', title: 'Home page' } };
  const resolveScoped = (line: string) => resolveLine(parseLine(line), scoped);

  it('uses the scoped entry when no id is given', () => {
    const r = resolveScoped('entry refs');
    expect(r.status).toBe('command');
    if (r.status !== 'command') return;
    expect(r.scope).toEqual({ type: 'entry', id: 'e1', title: 'Home page' });
  });

  it('uses the scoped entry as the selection for unpublish', () => {
    const r = resolveScoped('entry unpublish');
    expect(r.status).toBe('command');
    if (r.status !== 'command') return;
    expect(r.selection).toEqual(['e1']);
  });

  it('an explicit id still overrides the ambient scope', () => {
    const r = resolveScoped('entry refs e2');
    expect(r.status).toBe('command');
    if (r.status !== 'command') return;
    expect(r.scope).toMatchObject({ type: 'entry', id: 'e2' });
  });

  it('falls back to the scoped content type for `type new`', () => {
    const ctScoped: CliContext = { ...ctx, scope: { type: 'contentType', id: 'page', name: 'Page' } };
    const r = resolveLine(parseLine('type new'), ctScoped);
    expect(r.status).toBe('command');
    if (r.status !== 'command') return;
    expect(r.scope).toEqual({ type: 'contentType', id: 'page', name: 'Page' });
  });
});
