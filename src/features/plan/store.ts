/**
 * Persistence for the single active draft plan (v1: one global plan). Same
 * client-only localStorage bucket as history/runbooks; durable/multi-plan needs
 * the backend. Pure of React so it's unit-testable against jsdom's localStorage.
 */
import type { Plan } from './types';

const KEY = 'strata:plan';

function makeId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `plan-${Date.now()}-${Math.round(performance.now())}`;
}

export function emptyPlan(): Plan {
  return { id: makeId(), status: 'draft', steps: [], createdAt: Date.now() };
}

export function loadPlan(): Plan | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Plan) : null;
  } catch {
    return null;
  }
}

export function savePlan(plan: Plan): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(plan));
  } catch {
    /* best-effort */
  }
}

export function clearStoredPlan(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export { makeId as makeStepId };
