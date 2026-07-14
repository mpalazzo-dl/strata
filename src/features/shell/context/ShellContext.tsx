import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { CommandItem } from '../../commands';
import type { ShellScope } from '../types';

/** What a view can push into the shell-level right context panel. */
export interface SelectionContext {
  title: string;
  subtitle?: string;
  tags?: string[];
  note?: string;
  /** Real actions with handlers (e.g. focus, open in Contentful). */
  actions?: { label: string; onClick: () => void }[];
}

interface ShellContextValue {
  scope: ShellScope;
  setScope: (scope: ShellScope) => void;
  /** Right context panel content; null hides the panel (per 3a). */
  selection: SelectionContext | null;
  setSelection: (selection: SelectionContext | null) => void;
  /** No execution layer — surfaces a "Not built yet"-style toast. */
  notify: (message: string) => void;
  /** Convenience: notify that a command/action isn't built yet. */
  runStub: (item: CommandItem | string) => void;
}

const ShellContext = createContext<ShellContextValue | null>(null);

interface ShellProviderProps {
  initialScope: ShellScope;
  notify: (message: string) => void;
  children: ReactNode;
}

/** Holds shell-wide state (scope + selection slot) for the page location. */
export const ShellProvider = ({ initialScope, notify, children }: ShellProviderProps) => {
  const [scope, setScope] = useState<ShellScope>(initialScope);
  const [selection, setSelection] = useState<SelectionContext | null>(null);

  const value = useMemo<ShellContextValue>(
    () => ({
      scope,
      setScope,
      selection,
      setSelection,
      notify,
      runStub: (item) => {
        const label = typeof item === 'string' ? item : item.title;
        notify(`"${label}" — not built yet`);
      },
    }),
    [scope, selection, notify],
  );

  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
};

export const useShell = (): ShellContextValue => {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error('useShell must be used within a ShellProvider');
  return ctx;
};

/** Non-throwing variant — for components (e.g. CommandFlow) that can run in the
 * Dialog location outside the page's ShellProvider, given an explicit scope. */
export const useOptionalShell = (): ShellContextValue | null => useContext(ShellContext);
