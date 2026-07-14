import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CommandContext, CommandDef, DryRunPlan } from '../../commands';
import type { EntryRecord } from '../../data';

/**
 * Global terminal state. The console lives inside a routed rail view, so it
 * unmounts when you switch tabs — lifting its transcript / input / history to a
 * shell-level provider (above the router, beside `JobsProvider`) makes the
 * session survive navigation. Transient UI (the completion menu) stays local to
 * the view. In-memory only: preview cards hold live closures, so this is
 * session state, not persisted (that's what runbooks + history are for).
 */
export interface TerminalCard {
  id: number;
  kind: 'input' | 'info' | 'error' | 'result' | 'preview' | 'note';
  text?: string;
  detail?: string;
  tone?: 'muted' | 'warn';
  message?: string;
  entries?: EntryRecord[];
  command?: CommandDef;
  plan?: DryRunPlan;
  ctx?: CommandContext;
  executed?: boolean;
}

const WELCOME: TerminalCard = {
  id: 0,
  kind: 'info',
  tone: 'muted',
  text: 'Strata console — type a command. `help` lists them, ⇥ completes, ↑↓ recalls history.',
};

interface TerminalStateValue {
  cards: TerminalCard[];
  setCards: React.Dispatch<React.SetStateAction<TerminalCard[]>>;
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  history: string[];
  setHistory: React.Dispatch<React.SetStateAction<string[]>>;
  histIndex: number;
  setHistIndex: React.Dispatch<React.SetStateAction<number>>;
  nextId: () => number;
}

const TerminalStateContext = createContext<TerminalStateValue | null>(null);

export const TerminalStateProvider = ({ children }: { children: ReactNode }) => {
  const [cards, setCards] = useState<TerminalCard[]>([WELCOME]);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [histIndex, setHistIndex] = useState(-1);
  const idRef = useRef(1);
  const nextId = useCallback(() => idRef.current++, []);

  const value = useMemo<TerminalStateValue>(
    () => ({ cards, setCards, input, setInput, history, setHistory, histIndex, setHistIndex, nextId }),
    [cards, input, history, histIndex, nextId],
  );

  return <TerminalStateContext.Provider value={value}>{children}</TerminalStateContext.Provider>;
};

export const useTerminalState = (): TerminalStateValue => {
  const ctx = useContext(TerminalStateContext);
  if (!ctx) throw new Error('useTerminalState must be used within a TerminalStateProvider');
  return ctx;
};
