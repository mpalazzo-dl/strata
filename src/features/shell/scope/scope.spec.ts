import { describe, expect, it } from 'vitest';
import { escalationPath, parseRoute } from './scope';

const VIEWS = ['overview', 'graph', 'content'];

describe('escalation routing (path-only)', () => {
  it('encodes a space-scoped view as a clean path', () => {
    expect(escalationPath('graph', { type: 'space' })).toBe('/graph');
  });

  it('encodes an entry-scoped view with id + title as path segments', () => {
    expect(escalationPath('graph', { type: 'entry', id: 'e-1', title: 'Home page' })).toBe(
      '/graph/entry/e-1/Home%20page',
    );
  });

  it('round-trips space scope', () => {
    const parsed = parseRoute(escalationPath('graph', { type: 'space' }), VIEWS);
    expect(parsed.view).toBe('graph');
    expect(parsed.scope).toEqual({ type: 'space' });
  });

  it('round-trips entry scope (incl. a title with spaces/slashes)', () => {
    const scope = { type: 'entry' as const, id: 'e/1', title: 'Home & Away' };
    const parsed = parseRoute(escalationPath('graph', scope), VIEWS);
    expect(parsed.view).toBe('graph');
    expect(parsed.scope).toEqual(scope);
  });

  it('finds the view segment under a host base path', () => {
    const parsed = parseRoute('/app_installations/abc123/graph/entry/e-1/Home', VIEWS);
    expect(parsed.view).toBe('graph');
    expect(parsed.scope).toEqual({ type: 'entry', id: 'e-1', title: 'Home' });
  });

  it('returns null view + space scope when the path has no known view', () => {
    const parsed = parseRoute('/app_installations/abc123', VIEWS);
    expect(parsed.view).toBeNull();
    expect(parsed.scope).toEqual({ type: 'space' });
  });
});
