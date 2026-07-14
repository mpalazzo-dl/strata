import { describe, expect, it } from 'vitest';
import { searchPalette } from './search';
import type { StrataDataClient } from '../data';

const entry = (id: string, title: string, contentTypeId: string, published = true) => ({
  id,
  title,
  contentTypeId,
  published,
  archived: false,
  updatedAt: 't',
  updatedBy: null,
  refs: [],
});

const fakeData = {
  getEntries: async () => [
    entry('e1', 'Home page', 'page'),
    entry('e2', 'About page', 'page'),
    entry('e3', 'Summer post', 'blogPost'),
  ],
  getContentTypes: async () => [
    { id: 'page', name: 'Page', displayField: 'title', fieldCount: 5 },
    { id: 'blogPost', name: 'Blog post', displayField: 'title', fieldCount: 8 },
  ],
} as unknown as StrataDataClient;

describe('searchPalette', () => {
  it('@ fuzzy-searches entries and returns entry results', async () => {
    const results = await searchPalette({ mode: '@', query: 'home', scope: { type: 'space' } }, fakeData);
    expect(results[0]).toMatchObject({ kind: 'entry', title: 'Home page', entryId: 'e1' });
  });

  it('@ narrows to the scoped content type', async () => {
    const results = await searchPalette(
      { mode: '@', query: '', scope: { type: 'contentType', id: 'blogPost' } },
      fakeData,
    );
    expect(results.map((r) => r.entryId)).toEqual(['e3']);
  });

  it('> shows "New entry" for a content-type scope', async () => {
    const results = await searchPalette({ mode: '>', query: '', scope: { type: 'contentType', id: 'page' } }, fakeData);
    expect(results[0].commandId).toBe('new-entry');
  });

  it('# lists content types', async () => {
    const results = await searchPalette({ mode: '#', query: 'blog', scope: { type: 'space' } }, fakeData);
    expect(results[0]).toMatchObject({ kind: 'contentType', contentTypeId: 'blogPost' });
  });

  it('> returns scope-appropriate commands', async () => {
    const entryCmds = await searchPalette({ mode: '>', query: '', scope: { type: 'entry', id: 'e1' } }, fakeData);
    expect(entryCmds.some((r) => r.commandId === 'list-referencing')).toBe(true);
    expect(entryCmds.every((r) => r.kind === 'command')).toBe(true);
  });

  it('> lists "Go to entry" first for an entry scope', async () => {
    const entryCmds = await searchPalette({ mode: '>', query: '', scope: { type: 'entry', id: 'e1' } }, fakeData);
    expect(entryCmds[0].commandId).toBe('goto-entry');
  });
});
