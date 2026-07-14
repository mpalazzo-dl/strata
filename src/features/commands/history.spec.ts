import { beforeEach, describe, expect, it } from 'vitest';
import { clearHistory, getHistory, recordRun } from './history';

describe('run history', () => {
  beforeEach(() => clearHistory());

  it('records runs newest-first and returns them', () => {
    recordRun({ commandId: 'a', title: 'A', kind: 'dry-run', outcome: 'ok' });
    recordRun({ commandId: 'b', title: 'B', kind: 'read', outcome: 'ok' });
    const history = getHistory();
    expect(history.map((r) => r.commandId)).toEqual(['b', 'a']);
    expect(history[0].id).toBeTruthy();
    expect(history[0].at).toBeGreaterThan(0);
  });

  it('caps history length', () => {
    for (let i = 0; i < 60; i++) recordRun({ commandId: `c${i}`, title: `C${i}`, kind: 'read', outcome: 'ok' });
    expect(getHistory().length).toBe(50);
  });

  it('clears history', () => {
    recordRun({ commandId: 'a', title: 'A', kind: 'read', outcome: 'ok' });
    clearHistory();
    expect(getHistory()).toEqual([]);
  });
});
