import { describe, expect, it } from 'vitest';
import { getCommand } from '../commands';
import { complete } from './complete';
import { parseLine } from './parse';
import type { CliContext } from './types';

const ctx: CliContext = {
  getCommand,
  entries: [
    { id: 'e1', title: 'Home page', contentTypeId: 'page' },
    { id: 'e2', title: 'About us', contentTypeId: 'page' },
  ],
  contentTypes: [
    { id: 'page', name: 'Page' },
    { id: 'blogPost', name: 'Blog post' },
  ],
};

const values = (line: string) => complete(parseLine(line), ctx).map((c) => c.value);

describe('complete', () => {
  it('offers top-level commands on an empty line', () => {
    expect(values('')).toContain('entry');
    expect(values('')).toContain('graph');
  });

  it('filters top-level commands by a partial word', () => {
    expect(values('ent')).toEqual(['entry']);
  });

  it('offers subcommands after a matched command + space', () => {
    const v = values('entry ');
    expect(v).toEqual(expect.arrayContaining(['refs', 'open', 'unpublish', 'unpublish-referrers']));
  });

  it('filters subcommands by a partial', () => {
    expect(values('entry re')).toEqual(['refs']);
  });

  it('offers live entities for an entry positional arg', () => {
    const v = values('entry refs ');
    expect(v).toEqual(expect.arrayContaining(['e1', 'e2']));
  });

  it('fuzzy-filters entities by the partial', () => {
    const v = values('entry refs Home');
    expect(v[0]).toBe('e1');
  });

  it('keeps offering entities for a variadic arg', () => {
    expect(values('entry unpublish e1 ')).toEqual(expect.arrayContaining(['e2']));
  });

  it('offers content types for a content-type arg', () => {
    expect(values('type new ')).toEqual(expect.arrayContaining(['page', 'blogPost']));
  });

  it('completes flag names then flag values', () => {
    expect(values('entry unpublish-referrers e1 --')).toEqual(['--depth=']);
    expect(values('entry unpublish-referrers e1 --depth=')).toEqual(['--depth=direct', '--depth=transitive']);
  });
});
