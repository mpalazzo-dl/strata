import { beforeEach, describe, expect, it } from 'vitest';
import { summarize, targetsDiverged } from './aggregate';
import { clearStoredPlan, emptyPlan, loadPlan, savePlan } from './store';
import type { Plan, PlanStep } from './types';

const step = (id: string, targets: string[], warnings: string[] = []): PlanStep => ({
  id,
  invocation: { commandId: 'unpublish-selection', scope: { type: 'space' }, selection: targets },
  title: 'Unpublish',
  destructive: true,
  status: 'planned',
  preview: { summary: '', affected: targets.length, warnings, targets },
});

const planWith = (steps: PlanStep[]): Plan => ({ ...emptyPlan(), steps });

describe('summarize', () => {
  it('counts distinct affected targets across steps and dedupes warnings', () => {
    const plan = planWith([step('a', ['e1', 'e2'], ['refs break']), step('b', ['e2', 'e3'], ['refs break'])]);
    const s = summarize(plan);
    expect(s.stepCount).toBe(2);
    expect(s.affected).toBe(3); // e1,e2,e3 union
    expect(s.warnings).toEqual(['refs break']); // deduped
  });

  it('flags a target acted on by more than one step as a conflict', () => {
    const plan = planWith([step('a', ['e2']), step('b', ['e2'])]);
    expect(summarize(plan).conflicts).toEqual([{ targetId: 'e2', steps: [1, 2] }]);
  });

  it('has no conflicts when targets are disjoint', () => {
    expect(summarize(planWith([step('a', ['e1']), step('b', ['e2'])])).conflicts).toEqual([]);
  });
});

describe('targetsDiverged (strict drift)', () => {
  const prev = { summary: '', affected: 2, warnings: [], targets: ['e1', 'e2'] };
  it('is false when the fresh target set matches', () => {
    expect(targetsDiverged(prev, { targets: ['e2', 'e1'] })).toBe(false);
  });
  it('is true when targets are added or removed', () => {
    expect(targetsDiverged(prev, { targets: ['e1'] })).toBe(true);
    expect(targetsDiverged(prev, { targets: ['e1', 'e2', 'e3'] })).toBe(true);
  });
  it('treats a missing prior preview as diverged', () => {
    expect(targetsDiverged(undefined, { targets: ['e1'] })).toBe(true);
  });
});

describe('plan store', () => {
  beforeEach(() => localStorage.clear());
  it('round-trips and clears the active plan', () => {
    const plan = planWith([step('a', ['e1'])]);
    savePlan(plan);
    expect(loadPlan()?.steps).toHaveLength(1);
    clearStoredPlan();
    expect(loadPlan()).toBeNull();
  });
  it('emptyPlan starts a fresh draft', () => {
    const p = emptyPlan();
    expect(p.status).toBe('draft');
    expect(p.steps).toEqual([]);
  });
});
