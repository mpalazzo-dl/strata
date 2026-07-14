import { describe, expect, it } from 'vitest';
import { listCommandItems } from './registry';

describe('command registry listing', () => {
  it('lists entry-scoped and space-scoped > commands by scope', () => {
    const entry = listCommandItems({ mode: '>', query: '', scope: { type: 'entry', id: 'x' } }).map((i) => i.id);
    const space = listCommandItems({ mode: '>', query: '', scope: { type: 'space' } }).map((i) => i.id);

    expect(entry).toContain('list-referencing');
    expect(entry).not.toContain('open-graph');
    expect(space).toContain('open-graph');
    expect(space).not.toContain('list-referencing');
  });

  it('filters by query text', () => {
    const items = listCommandItems({ mode: '>', query: 'referencing', scope: { type: 'entry', id: 'x' } });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => /refer/i.test(i.title))).toBe(true);
  });

  it('marks backend-dependent commands disabled', () => {
    const items = listCommandItems({ mode: '>', query: '', scope: { type: 'space' } });
    // retry-hooks still needs the webhook backend; env-diff is now the live merge view.
    expect(items.find((i) => i.id === 'retry-hooks')?.disabled).toBe(true);
    expect(items.find((i) => i.id === 'env-diff')?.disabled).toBeFalsy();
  });

  it('returns help items for ? mode', () => {
    expect(listCommandItems({ mode: '?', query: '', scope: { type: 'space' } }).length).toBeGreaterThan(0);
  });
});
