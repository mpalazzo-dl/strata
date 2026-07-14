import { beforeEach, describe, expect, it } from 'vitest';
import { setPendingRoute, takePendingRoute } from './pendingRoute';

describe('pendingRoute (cross-location hand-off)', () => {
  beforeEach(() => localStorage.clear());

  it('round-trips view + scope and clears on take', () => {
    setPendingRoute('graph', { type: 'entry', id: 'e1', title: 'Home' });
    expect(takePendingRoute()).toEqual({ view: 'graph', scope: { type: 'entry', id: 'e1', title: 'Home' } });
    // single-use: cleared after reading
    expect(takePendingRoute()).toBeNull();
  });

  it('returns null when nothing is pending', () => {
    expect(takePendingRoute()).toBeNull();
  });

  it('ignores a stale entry', () => {
    localStorage.setItem(
      'strata:pendingRoute',
      JSON.stringify({ view: 'graph', scope: { type: 'space' }, ts: Date.now() - 60_000 }),
    );
    expect(takePendingRoute()).toBeNull();
  });
});
