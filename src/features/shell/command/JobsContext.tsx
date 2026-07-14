import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

/**
 * F1.2/F1.3/F1.4 — client-side jobs. A job runs a batch with progress + abort,
 * and (if it returns an inverse) offers a timed **undo** window. Jobs live at
 * the shell level so a run survives closing the CommandFlow modal — it keeps
 * going in the floating job pill.
 *
 * Client-only: progress is lost if the tab closes (durable/background jobs +
 * notify-on-finish need the backend — ROADMAP open decision #1).
 */
export interface Job {
  id: string;
  label: string;
  status: 'running' | 'done' | 'error' | 'aborted';
  done: number;
  total: number;
  error?: string;
  /** Inverse op + when the undo window closes (epoch ms). */
  undo?: () => Promise<void>;
  undoUntil?: number;
  undone?: boolean;
}

export interface JobSpec {
  label: string;
  total: number;
  /** Perform the work; report(done) drives progress; honour the signal. */
  run: (report: (done: number) => void, signal: AbortSignal) => Promise<{ undo?: () => Promise<void> }>;
}

interface JobsValue {
  jobs: Job[];
  start: (spec: JobSpec) => string;
  abort: (id: string) => void;
  runUndo: (id: string) => Promise<void>;
  dismiss: (id: string) => void;
}

const UNDO_WINDOW_MS = 60_000;
const JobsContext = createContext<JobsValue | null>(null);

function makeId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `job-${Date.now()}-${Math.round(performance.now())}`;
}

export const JobsProvider = ({ children }: { children: ReactNode }) => {
  const [jobs, setJobs] = useState<Job[]>([]);
  const controllers = useRef<Map<string, AbortController>>(new Map());

  const update = useCallback((id: string, patch: Partial<Job>) => {
    setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...patch } : j)));
  }, []);

  const start = useCallback(
    (spec: JobSpec) => {
      const id = makeId();
      const controller = new AbortController();
      controllers.current.set(id, controller);
      setJobs((prev) => [{ id, label: spec.label, status: 'running', done: 0, total: spec.total }, ...prev]);

      spec
        .run((done) => update(id, { done }), controller.signal)
        .then(({ undo }) => {
          update(id, {
            status: controller.signal.aborted ? 'aborted' : 'done',
            undo,
            undoUntil: undo ? Date.now() + UNDO_WINDOW_MS : undefined,
          });
        })
        .catch((e) => {
          update(id, { status: 'error', error: e instanceof Error ? e.message : String(e) });
        })
        .finally(() => controllers.current.delete(id));

      return id;
    },
    [update],
  );

  const abort = useCallback((id: string) => {
    controllers.current.get(id)?.abort();
  }, []);

  const runUndo = useCallback(
    async (id: string) => {
      const job = jobs.find((j) => j.id === id);
      if (!job?.undo) return;
      try {
        await job.undo();
        update(id, { undone: true, undo: undefined, undoUntil: undefined });
      } catch (e) {
        update(id, { status: 'error', error: e instanceof Error ? e.message : String(e) });
      }
    },
    [jobs, update],
  );

  const dismiss = useCallback((id: string) => {
    setJobs((prev) => prev.filter((j) => j.id !== id));
  }, []);

  const value = useMemo<JobsValue>(
    () => ({ jobs, start, abort, runUndo, dismiss }),
    [jobs, start, abort, runUndo, dismiss],
  );

  return <JobsContext.Provider value={value}>{children}</JobsContext.Provider>;
};

export const useJobs = (): JobsValue => {
  const ctx = useContext(JobsContext);
  if (!ctx) throw new Error('useJobs must be used within a JobsProvider');
  return ctx;
};
