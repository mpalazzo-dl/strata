import { Badge, Spinner, Text } from '@contentful/f36-components';
import tokens from '@contentful/f36-tokens';
import { css } from 'emotion';
import { forwardRef, useEffect, useRef, useState } from 'react';
import { MODE_LEGEND, MODE_NAMES, VALID_MODES, searchPalette } from '../../commands';
import type { CommandMode, PaletteResult } from '../../commands';
import { useStrataData } from '../../data';
import type { ShellScope } from '../types';

const styles = {
  inputRow: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingXs,
    padding: `${tokens.spacingS} ${tokens.spacingM}`,
    borderBottom: `1px solid ${tokens.gray200}`,
    background: tokens.gray100,
  }),
  sigil: css({
    fontFamily: tokens.fontStackMonospace,
    fontWeight: 600,
    color: tokens.blue600,
    fontSize: tokens.fontSizeL,
  }),
  input: css({
    flex: 1,
    border: 'none',
    outline: 'none',
    background: 'transparent',
    fontFamily: tokens.fontStackMonospace,
    fontSize: tokens.fontSizeM,
    color: tokens.gray900,
    '&::placeholder': { color: tokens.gray500 },
  }),
  scopeTag: css({
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacing2Xs,
    maxWidth: 240,
    padding: '2px 4px 2px 8px',
    borderRadius: '999px',
    background: tokens.blue100,
    color: tokens.blue600,
    border: `1px solid ${tokens.blue200}`,
    fontSize: '11px',
    lineHeight: 1,
    whiteSpace: 'nowrap',
    outline: 'none',
  }),
  scopeTagFocused: css({ background: tokens.blue200, boxShadow: `0 0 0 2px ${tokens.blue400}` }),
  scopeValue: css({ fontFamily: tokens.fontStackMonospace, overflow: 'hidden', textOverflow: 'ellipsis' }),
  scopeClear: css({
    border: 'none',
    background: 'transparent',
    color: tokens.blue600,
    cursor: 'pointer',
    borderRadius: '50%',
    lineHeight: 1,
    padding: '0 3px',
    '&:hover': { background: tokens.blue200 },
  }),
  list: css({
    display: 'flex',
    flexDirection: 'column',
    padding: tokens.spacing2Xs,
    maxHeight: 'min(60vh, 520px)',
    overflowY: 'auto',
  }),
  row: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingXs,
    padding: `${tokens.spacingXs} ${tokens.spacingS}`,
    borderRadius: tokens.borderRadiusMedium,
    cursor: 'pointer',
    textAlign: 'left',
    border: 'none',
    background: 'transparent',
    width: '100%',
  }),
  rowActive: css({ background: tokens.blue100 }),
  rowDisabled: css({ opacity: 0.55, cursor: 'default' }),
  rowIcon: css({
    width: 18,
    textAlign: 'center',
    color: tokens.blue600,
    fontFamily: tokens.fontStackMonospace,
    flex: 'none',
  }),
  rowIconMuted: css({ color: tokens.gray600 }),
  kbd: css({
    fontFamily: tokens.fontStackMonospace,
    fontSize: '10.5px',
    border: `1px solid ${tokens.gray300}`,
    borderBottomWidth: 2,
    borderRadius: tokens.borderRadiusSmall,
    padding: '0 5px',
    background: tokens.colorWhite,
    color: tokens.gray600,
    whiteSpace: 'nowrap',
  }),
  status: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingXs,
    padding: `${tokens.spacingS} ${tokens.spacingM}`,
    color: tokens.gray500,
    fontSize: tokens.fontSizeS,
  }),
};

const PLACEHOLDERS: Record<CommandMode, string> = {
  '>': 'Type a command…',
  '@': 'Search entries…',
  '#': 'Search content types…',
  $: 'Environments…',
  '!': 'Run history…',
  '?': 'Help…',
};

interface PaletteProps {
  scope: ShellScope;
  /** Change the shell scope (pick an entry / content type, or clear to space). */
  onScope: (scope: ShellScope) => void;
  /** Run a command (host resolves it — dry-run/execute flow, navigate, etc.). */
  onRunCommand: (commandId: string) => void;
  onClose?: () => void;
  autoFocus?: boolean;
}

function parseInput(raw: string): { mode: CommandMode | null; query: string } {
  if (raw.length > 0 && VALID_MODES.includes(raw[0] as CommandMode)) {
    return { mode: raw[0] as CommandMode, query: raw.slice(1).replace(/^\s+/, '') };
  }
  return { mode: null, query: raw };
}

/**
 * Compact "what am I scoped to" indicator. Focusable so Backspace can walk out
 * of the scope: empty field → focuses the pill → Backspace again clears it.
 */
const ScopeIndicator = forwardRef<
  HTMLSpanElement,
  { scope: ShellScope; focused: boolean; onClear: () => void; onKeyDown: (e: React.KeyboardEvent) => void }
>(({ scope, focused, onClear, onKeyDown }, ref) => {
  if (scope.type === 'space') return null;
  const icon = scope.type === 'entry' ? '▤' : '#';
  const value = scope.type === 'entry' ? scope.title : scope.name;
  return (
    <span
      ref={ref}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className={css(styles.scopeTag, focused && styles.scopeTagFocused)}
    >
      <span>{icon}</span>
      <span className={styles.scopeValue}>{value}</span>
      <button type="button" aria-label="Clear scope" className={styles.scopeClear} onClick={onClear}>
        ✕
      </button>
    </span>
  );
});

/** The 2b command palette — live, fuzzy search over the space + command registry. */
const Palette = ({ scope, onScope, onRunCommand, onClose, autoFocus = true }: PaletteProps) => {
  const data = useStrataData();
  const [mode, setMode] = useState<CommandMode>('>');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PaletteResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pillFocused, setPillFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  // Move focus onto the scope pill when Backspace steps out of the empty field.
  useEffect(() => {
    if (pillFocused) pillRef.current?.focus();
  }, [pillFocused]);

  const returnToInput = () => {
    setPillFocused(false);
    inputRef.current?.focus();
  };

  // Keys while the scope pill is focused: Backspace/Delete/Enter clears it; anything else returns to the input.
  const handlePillKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Backspace' || e.key === 'Delete' || e.key === 'Enter') {
      e.preventDefault();
      onScope({ type: 'space' });
      returnToInput();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      returnToInput();
    } else if (e.key !== 'Tab') {
      returnToInput();
    }
  };

  // Keep the highlighted row visible as you arrow through a scrolling list.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, results]);

  // Debounced live search.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const handle = setTimeout(() => {
      searchPalette({ mode, query, scope }, data)
        .then((r) => {
          if (!cancelled) {
            setResults(r);
            setActiveIndex(0);
            setLoading(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setResults([]);
            setLoading(false);
          }
        });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [mode, query, scope, data]);

  const select = (result: PaletteResult) => {
    if (result.disabled) return;
    switch (result.kind) {
      case 'command':
        onRunCommand(result.commandId!);
        break;
      case 'entry':
        onScope({ type: 'entry', id: result.entryId!, title: result.entryTitle ?? result.title });
        setMode('>');
        setQuery('');
        break;
      case 'contentType':
        onScope({ type: 'contentType', id: result.contentTypeId!, name: result.title });
        setMode('@'); // browse entries of this type
        setQuery('');
        break;
      default:
        break; // help / job / info — not actionable yet
    }
  };

  const handleChange = (raw: string) => {
    const parsed = parseInput(raw);
    if (parsed.mode) setMode(parsed.mode);
    setQuery(parsed.query);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const result = results[activeIndex];
      if (result) select(result);
    } else if (e.key === 'Tab') {
      // ⇥ scopes the active result in place (Enter also switches mode + browses).
      e.preventDefault();
      const result = results[activeIndex];
      if (result?.kind === 'entry') {
        onScope({ type: 'entry', id: result.entryId!, title: result.entryTitle ?? result.title });
      } else if (result?.kind === 'contentType') {
        onScope({ type: 'contentType', id: result.contentTypeId!, name: result.title });
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose?.();
    } else if (e.key === 'Backspace' && query === '') {
      // Empty field: first peel off a prefix mode, else step onto the scope pill.
      if (mode !== '>') {
        setMode('>');
      } else if (scope.type !== 'space') {
        e.preventDefault();
        setPillFocused(true);
      }
    }
  };

  return (
    <div>
      <div className={styles.inputRow}>
        <span className={styles.sigil}>{mode}</span>
        <ScopeIndicator
          ref={pillRef}
          scope={scope}
          focused={pillFocused}
          onClear={() => onScope({ type: 'space' })}
          onKeyDown={handlePillKeyDown}
        />
        <input
          ref={inputRef}
          className={styles.input}
          value={query}
          placeholder={PLACEHOLDERS[mode]}
          onChange={(e) => handleChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => setPillFocused(false)}
          aria-label="Strata command palette"
          spellCheck={false}
        />
        <Badge variant="secondary">{MODE_NAMES[mode]}</Badge>
      </div>

      <div className={styles.list} role="listbox" ref={listRef}>
        {loading && results.length === 0 && (
          <div className={styles.status}>
            <Spinner size="small" /> Searching…
          </div>
        )}
        {!loading && results.length === 0 && <div className={styles.status}>No matches</div>}
        {results.map((result, i) => (
          <button
            key={result.id}
            type="button"
            role="option"
            data-idx={i}
            aria-selected={i === activeIndex}
            className={css(styles.row, i === activeIndex && styles.rowActive, result.disabled && styles.rowDisabled)}
            onMouseEnter={() => setActiveIndex(i)}
            onClick={() => select(result)}
          >
            <span className={css(styles.rowIcon, !result.destructive && i !== activeIndex && styles.rowIconMuted)}>
              {result.icon}
            </span>
            <span className={css({ flex: 1, minWidth: 0 })}>
              <Text fontWeight="fontWeightMedium" fontColor="gray900">
                {result.title}
              </Text>
              {result.description && (
                <Text fontColor="gray600" fontSize="fontSizeS">
                  {' — '}
                  {result.description}
                </Text>
              )}
            </span>
            {result.meta && (
              <Text fontColor="gray500" fontSize="fontSizeS" className={css({ whiteSpace: 'nowrap' })}>
                {result.meta}
              </Text>
            )}
            {result.destructive && <Badge variant="negative">destructive</Badge>}
            {result.keys?.map((k) => (
              <span key={k} className={styles.kbd}>
                {k}
              </span>
            ))}
          </button>
        ))}
      </div>
    </div>
  );
};

/** The prefix-mode legend row, shared by the dialog + page palette footers. */
export const ModeLegend = ({ hint }: { hint?: string }) => (
  <div
    className={css({
      display: 'flex',
      alignItems: 'center',
      gap: tokens.spacingM,
      padding: `${tokens.spacingXs} ${tokens.spacingM}`,
      background: tokens.gray100,
      borderTop: `1px solid ${tokens.gray200}`,
      fontSize: tokens.fontSizeS,
      color: tokens.gray500,
      flexWrap: 'wrap',
    })}
  >
    {MODE_LEGEND.map((m) => (
      <span key={m.sigil}>
        <span className={css({ fontFamily: tokens.fontStackMonospace, color: tokens.gray900 })}>{m.sigil}</span>{' '}
        {m.label}
      </span>
    ))}
    {hint && <span className={css({ marginLeft: 'auto' })}>{hint}</span>}
  </div>
);

export default Palette;
