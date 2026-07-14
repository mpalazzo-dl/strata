import { PageAppSDK } from '@contentful/app-sdk';
import { Badge, Button, Flex, Heading, Note, Text } from '@contentful/f36-components';
import tokens from '@contentful/f36-tokens';
import { useSDK } from '@contentful/react-apps-toolkit';
import { css } from 'emotion';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { dryRun, execute, getCommand, recordRun } from '../../../commands';
import type { CommandContext, CommandDef } from '../../../commands';
import { CLI_DOCS_LABEL, CLI_DOCS_URL, activeToken, complete, parseLine, resolveLine } from '../../../cli';
import type { CliContext, Completion } from '../../../cli';
import { useStrataData, useAsync } from '../../../data';
import { useJobs } from '../../command/JobsContext';
import { useShell } from '../../context/ShellContext';
import { useTerminalState } from '../TerminalStateContext';
import type { TerminalCard } from '../TerminalStateContext';

/**
 * F10.1–F10.3 — the terminal console. A **thin driver** over the ONE command
 * pipeline: it parses a line, resolves it to an existing `CommandDef` (via the
 * `cli` grammar), and runs it through the SAME `dryRun`/`execute`/jobs/undo/
 * history core the palette uses. No parallel execution path lives here — this
 * file only formats input/output; the engine does the work.
 */

const mono = tokens.fontStackMonospace;

const styles = {
  root: css({ display: 'flex', flexDirection: 'column', height: '100%', gap: tokens.spacingS }),
  bodyRow: css({ display: 'flex', flex: 1, minHeight: 0, gap: tokens.spacingS }),
  console: css({
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    background: tokens.gray900,
    borderRadius: tokens.borderRadiusMedium,
    overflow: 'hidden',
  }),
  help: css({
    width: 380,
    minWidth: 300,
    display: 'flex',
    flexDirection: 'column',
    background: tokens.colorWhite,
    border: `1px solid ${tokens.gray200}`,
    borderRadius: tokens.borderRadiusMedium,
    overflow: 'hidden',
  }),
  helpHead: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingXs,
    padding: `${tokens.spacing2Xs} ${tokens.spacingS}`,
    borderBottom: `1px solid ${tokens.gray200}`,
    background: tokens.gray100,
  }),
  helpHint: css({
    padding: `${tokens.spacing2Xs} ${tokens.spacingS}`,
    fontSize: 11,
    color: tokens.gray500,
    borderBottom: `1px solid ${tokens.gray100}`,
  }),
  iframe: css({ flex: 1, width: '100%', border: 'none', background: tokens.colorWhite }),
  scroll: css({
    flex: 1,
    overflowY: 'auto',
    padding: tokens.spacingM,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacing2Xs,
    fontFamily: mono,
    fontSize: 12.5,
    lineHeight: 1.5,
  }),
  promptRow: css({
    position: 'relative',
    borderTop: `1px solid ${tokens.gray700}`,
    padding: `${tokens.spacingXs} ${tokens.spacingM}`,
    background: tokens.gray800,
  }),
  scopeHint: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacing2Xs,
    marginBottom: tokens.spacing2Xs,
    fontFamily: mono,
    fontSize: 11,
    color: tokens.gray400,
  }),
  scopeChip: css({
    color: tokens.blue200,
    background: tokens.gray700,
    borderRadius: tokens.borderRadiusSmall,
    padding: '0 6px',
  }),
  inputWrap: css({ display: 'flex', alignItems: 'center', gap: tokens.spacingXs, fontFamily: mono }),
  sigil: css({ color: tokens.green400, fontWeight: 700 }),
  input: css({
    flex: 1,
    background: 'transparent',
    border: 'none',
    outline: 'none',
    color: tokens.gray100,
    fontFamily: mono,
    fontSize: 13,
  }),
  menu: css({
    position: 'absolute',
    left: tokens.spacingM,
    right: tokens.spacingM,
    bottom: '100%',
    marginBottom: tokens.spacing2Xs,
    background: tokens.gray800,
    border: `1px solid ${tokens.gray700}`,
    borderRadius: tokens.borderRadiusMedium,
    boxShadow: tokens.boxShadowHeavy,
    overflow: 'hidden',
    maxHeight: 240,
    overflowY: 'auto',
    zIndex: 5,
  }),
  menuRow: css({
    display: 'flex',
    alignItems: 'baseline',
    gap: tokens.spacingS,
    padding: `${tokens.spacing2Xs} ${tokens.spacingS}`,
    fontFamily: mono,
    fontSize: 12.5,
    cursor: 'pointer',
    color: tokens.gray200,
  }),
  menuRowActive: css({ background: tokens.gray700 }),
  menuVal: css({ color: tokens.blue200, minWidth: 140 }),
  menuDetail: css({
    color: tokens.gray400,
    fontSize: 11,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  }),
  cardInput: css({ color: tokens.gray400 }),
  cardError: css({ color: tokens.red300 }),
  cardInfo: css({ color: tokens.gray200, whiteSpace: 'pre-wrap' }),
  cardWarn: css({ color: tokens.orange300, whiteSpace: 'pre-wrap' }),
  cardNote: css({ color: tokens.green300 }),
  previewBox: css({
    border: `1px solid ${tokens.gray700}`,
    borderRadius: tokens.borderRadiusMedium,
    padding: tokens.spacingS,
    background: tokens.gray800,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacing2Xs,
    color: tokens.gray100,
  }),
  entryRow: css({ display: 'flex', alignItems: 'center', gap: tokens.spacingXs, color: tokens.gray200 }),
  kbd: css({
    fontFamily: mono,
    fontSize: 10.5,
    border: `1px solid ${tokens.gray600}`,
    borderRadius: tokens.borderRadiusSmall,
    padding: '0 5px',
    color: tokens.gray400,
  }),
};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const suffixFor = (value: string) => (value.endsWith('=') ? '' : ' ');

const TerminalView = () => {
  const data = useStrataData();
  const sdk = useSDK<PageAppSDK>();
  const jobs = useJobs();
  const navigate = useNavigate();
  const { scope } = useShell();

  // Autocomplete + resolution sources: the live space, loaded once.
  const entities = useAsync(async () => {
    const [entries, contentTypes] = await Promise.all([data.getEntries(), data.getContentTypes()]);
    return {
      entries: entries.map((e) => ({ id: e.id, title: e.title, contentTypeId: e.contentTypeId })),
      contentTypes: contentTypes.map((c) => ({ id: c.id, name: c.name })),
    };
  }, [data]);

  const cliCtx: CliContext = useMemo(
    () => ({
      getCommand,
      entries: entities.status === 'ready' ? entities.data.entries : [],
      contentTypes: entities.status === 'ready' ? entities.data.contentTypes : [],
      // The ambient shell scope becomes the default id — `entry refs` (no id)
      // resolves against the scoped entry, matching the palette's scope chip.
      scope,
    }),
    [entities, scope],
  );

  // Transcript / input / history are shell-global (survive tab switches); only
  // the completion menu is transient view state.
  const { cards, setCards, input, setInput, history, setHistory, histIndex, setHistIndex, nextId } = useTerminalState();
  const [menuIndex, setMenuIndex] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // "Pop out" the docs into their own window — the reliable path when the site
  // refuses to be embedded (X-Frame-Options).
  const popOutDocs = () => window.open(CLI_DOCS_URL, 'strata-cli-docs', 'width=980,height=820');

  const push = useCallback(
    (card: Omit<TerminalCard, 'id'>) => {
      setCards((prev) => [...prev, { ...card, id: nextId() }]);
      requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight }));
    },
    [setCards, nextId],
  );

  const completions: Completion[] = useMemo(
    () => (input.trim() || /\s$/.test(input) ? complete(parseLine(input), cliCtx) : []),
    [input, cliCtx],
  );

  const applyCompletion = (comp: Completion) => {
    const parsed = parseLine(input);
    const act = activeToken(parsed);
    const base = act ? input.slice(0, input.length - act.length) : input;
    setInput(base + comp.value + suffixFor(comp.value));
    setMenuOpen(false);
    setMenuIndex(0);
  };

  const record = (
    command: CommandDef,
    ctx: CommandContext,
    kind: 'dry-run' | 'read' | 'execute',
    outcome: 'ok' | 'error',
    detail?: string,
  ) =>
    recordRun({
      commandId: command.id,
      title: command.title,
      kind,
      outcome,
      detail,
      invocation: { commandId: command.id, scope: ctx.scope, selection: ctx.selection, params: ctx.params },
    });

  const executePreview = (card: TerminalCard) => {
    if (!card.command || !card.plan || !card.ctx) return;
    const { command, plan, ctx } = card;
    jobs.start({
      label: command.title,
      total: plan.affected,
      run: async (report, signal) => {
        try {
          const result = await execute(command, ctx, { plan, signal, onProgress: (done) => report(done) });
          record(command, ctx, 'execute', 'ok', result.message);
          return { undo: result.undo };
        } catch (e) {
          record(command, ctx, 'execute', 'error', message(e));
          throw e;
        }
      },
    });
    setCards((prev) => prev.map((c) => (c.id === card.id ? { ...c, executed: true } : c)));
    push({ kind: 'note', text: `▶ ${command.title} — running in the job pill (progress · abort · undo)` });
  };

  const runCommand = async (def: CommandDef, ctx: CommandContext) => {
    // Navigation / host intents resolve exactly as they do from the palette.
    if (def.opensScopedEntry && ctx.scope.type === 'entry') {
      sdk.navigator.openEntry(ctx.scope.id);
      push({ kind: 'note', text: `↗ opened ${ctx.scope.title ?? ctx.scope.id} in Contentful` });
      return;
    }
    if (def.opensNewEntry && ctx.scope.type === 'contentType') {
      sdk.navigator.openNewEntry(ctx.scope.id);
      push({ kind: 'note', text: `＋ new ${ctx.scope.name ?? ctx.scope.id} entry` });
      return;
    }
    if (def.navigatesTo) {
      navigate(`/${def.navigatesTo.view}`);
      push({ kind: 'note', text: `◉ opened ${def.navigatesTo.view}` });
      return;
    }
    if (def.destructive) {
      try {
        const plan = await dryRun(def, ctx);
        record(def, ctx, 'dry-run', 'ok', plan.summary);
        push({ kind: 'preview', command: def, plan, ctx });
      } catch (e) {
        record(def, ctx, 'dry-run', 'error', message(e));
        push({ kind: 'error', text: message(e) });
      }
      return;
    }
    if (def.run) {
      try {
        const result = await execute(def, ctx);
        record(def, ctx, 'read', 'ok', result.message);
        push({ kind: 'result', message: result.message, entries: result.entries });
      } catch (e) {
        record(def, ctx, 'read', 'error', message(e));
        push({ kind: 'error', text: message(e) });
      }
      return;
    }
    push({ kind: 'info', tone: 'muted', text: `"${def.title}" has nothing to run yet.` });
  };

  const submit = async () => {
    const line = input.trim();
    if (!line) return;
    push({ kind: 'input', text: line });
    setHistory((prev) => [line, ...prev].slice(0, 50));
    setHistIndex(-1);
    setInput('');
    setMenuOpen(false);

    const resolved = resolveLine(parseLine(line), cliCtx);
    switch (resolved.status) {
      case 'error':
        push({ kind: 'error', text: resolved.message });
        return;
      case 'info':
        push({ kind: 'info', text: resolved.detail ?? resolved.title });
        return;
      case 'unsupported':
        push({ kind: 'info', tone: 'warn', text: `${resolved.title}: ${resolved.detail ?? 'not available yet'}` });
        return;
      case 'command':
        await runCommand(resolved.def, {
          data,
          scope: resolved.scope,
          selection: resolved.selection,
          params: resolved.params,
        });
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const hasMenu = menuOpen && completions.length > 0;
    if (e.key === 'Tab') {
      e.preventDefault();
      if (completions.length) applyCompletion(completions[hasMenu ? menuIndex : 0]);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      void submit();
      return;
    }
    if (e.key === 'Escape') {
      setMenuOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (hasMenu) setMenuIndex((i) => Math.min(i + 1, completions.length - 1));
      else if (history.length) {
        const next = Math.max(histIndex - 1, -1);
        setHistIndex(next);
        setInput(next === -1 ? '' : history[next]);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (hasMenu) setMenuIndex((i) => Math.max(i - 1, 0));
      else if (history.length) {
        const next = Math.min(histIndex + 1, history.length - 1);
        setHistIndex(next);
        setInput(history[next]);
      }
    }
  };

  return (
    <Flex flexDirection="column" gap="spacingS" className={styles.root}>
      <Flex alignItems="center" gap="spacingS">
        <Heading marginBottom="none">Terminal</Heading>
        <Text fontColor="gray500" fontSize="fontSizeS">
          text driver over the same command engine — dry-run · execute · undo · history
        </Text>
        <Button
          size="small"
          variant={helpOpen ? 'primary' : 'secondary'}
          className={css({ marginLeft: 'auto' })}
          onClick={() => setHelpOpen((v) => !v)}
        >
          ? Docs
        </Button>
      </Flex>

      <div className={styles.bodyRow}>
        <div className={styles.console}>
          <div className={styles.scroll} ref={scrollRef}>
            {cards.map((card) => (
              <TranscriptCard key={card.id} card={card} onExecute={() => executePreview(card)} />
            ))}
          </div>

          <div className={styles.promptRow}>
            {scope.type !== 'space' && (
              <div className={styles.scopeHint}>
                scope
                <span className={styles.scopeChip}>{scope.type === 'entry' ? scope.title : scope.name}</span>
                <span>· {scope.type} — the default id when you omit one (e.g. `entry refs`)</span>
              </div>
            )}
            {menuOpen && completions.length > 0 && (
              <div className={styles.menu}>
                {completions.map((c, i) => (
                  <div
                    key={`${c.kind}:${c.value}`}
                    className={css(styles.menuRow, i === menuIndex && styles.menuRowActive)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyCompletion(c);
                    }}
                    onMouseEnter={() => setMenuIndex(i)}
                  >
                    <span className={styles.menuVal}>{c.display}</span>
                    {c.detail && <span className={styles.menuDetail}>{c.detail}</span>}
                  </div>
                ))}
              </div>
            )}
            <div className={styles.inputWrap}>
              <span className={styles.sigil}>›</span>
              <input
                className={styles.input}
                value={input}
                autoFocus
                spellCheck={false}
                placeholder={
                  entities.status !== 'ready'
                    ? 'loading space…'
                    : scope.type === 'entry'
                      ? 'entry refs   ·   entry graph   ·   entry unpublish   ·   help'
                      : scope.type === 'contentType'
                        ? 'type new   ·   graph   ·   help'
                        : 'entry refs <id>   ·   graph   ·   help'
                }
                onChange={(e) => {
                  setInput(e.target.value);
                  setMenuOpen(true);
                  setMenuIndex(0);
                }}
                onKeyDown={onKeyDown}
                onFocus={() => setMenuOpen(true)}
              />
              <span className={styles.kbd}>⇥ complete</span>
              <span className={styles.kbd}>↵ run</span>
            </div>
          </div>
        </div>

        {helpOpen && (
          <aside className={styles.help}>
            <div className={styles.helpHead}>
              <Text fontWeight="fontWeightMedium" className={css({ flex: 1 })}>
                {CLI_DOCS_LABEL}
              </Text>
              <Button size="small" variant="secondary" onClick={popOutDocs}>
                Pop out ↗
              </Button>
              <Button size="small" variant="transparent" onClick={() => setHelpOpen(false)}>
                ✕
              </Button>
            </div>
            <div className={styles.helpHint}>
              Live docs — if the panel stays blank, the site blocks embedding; use “Pop out ↗”.
            </div>
            <iframe
              className={styles.iframe}
              src={CLI_DOCS_URL}
              title={CLI_DOCS_LABEL}
              sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
              referrerPolicy="no-referrer"
            />
          </aside>
        )}
      </div>
    </Flex>
  );
};

/** Renders one transcript line. Kept dumb — all state lives in the view. */
const TranscriptCard = ({ card, onExecute }: { card: TerminalCard; onExecute: () => void }) => {
  switch (card.kind) {
    case 'input':
      return (
        <div className={styles.cardInput}>
          <span className={styles.sigil}>›</span> {card.text}
        </div>
      );
    case 'error':
      return <div className={styles.cardError}>✕ {card.text}</div>;
    case 'note':
      return <div className={styles.cardNote}>{card.text}</div>;
    case 'info':
      return <div className={card.tone === 'warn' ? styles.cardWarn : styles.cardInfo}>{card.text}</div>;
    case 'result':
      return (
        <div className={styles.cardInfo}>
          {card.message && <div>{card.message}</div>}
          {card.entries?.map((entry) => (
            <div key={entry.id} className={styles.entryRow}>
              <Badge variant={entry.published ? 'positive' : 'secondary'}>
                {entry.published ? 'published' : 'draft'}
              </Badge>
              <span>{entry.title}</span>
              <span className={css({ color: tokens.gray500 })}>{entry.contentTypeId}</span>
            </div>
          ))}
        </div>
      );
    case 'preview':
      if (!card.plan) return null;
      return (
        <div className={styles.previewBox}>
          <Flex alignItems="center" gap="spacingXs">
            <Badge variant="negative">dry-run</Badge>
            <Text fontColor="gray100">{card.plan.summary}</Text>
          </Flex>
          {card.plan.warnings.map((w) => (
            <Note key={w} variant="warning">
              {w}
            </Note>
          ))}
          {card.executed ? (
            <Text fontColor="gray400" fontSize="fontSizeS">
              ▶ handed to the job pill.
            </Text>
          ) : (
            <Flex gap="spacingXs">
              <Button size="small" variant="negative" isDisabled={card.plan.affected === 0} onClick={onExecute}>
                Execute {card.plan.affected} →
              </Button>
            </Flex>
          )}
        </div>
      );
    default:
      return null;
  }
};

export default TerminalView;
