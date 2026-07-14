import { PageAppSDK } from '@contentful/app-sdk';
import { Badge, Button, Flex, Heading, Note, Spinner, Text } from '@contentful/f36-components';
import tokens from '@contentful/f36-tokens';
import { useSDK } from '@contentful/react-apps-toolkit';
import { css } from 'emotion';
import { useEffect, useRef, useState } from 'react';
import { dryRun, execute, recordRun } from '../../commands';
import type { CommandContext, CommandDef, CommandResult, CommandScope, DryRunPlan } from '../../commands';
import { useStrataData } from '../../data';
import { useOptionalShell } from '../context/ShellContext';
import { useOptionalPlan } from '../plan/PlanContext';
import { useJobs } from './JobsContext';

interface CommandFlowProps {
  command: CommandDef;
  onClose: () => void;
  /** Explicit target ids (e.g. from a graph multi-selection) — F4.5. */
  selection?: string[];
  /** Run against this scope instead of the ambient shell scope (runbook replay). */
  scope?: CommandScope;
  /** Pre-filled params — skips the quick-input step (runbook replay). */
  initialParams?: Record<string, string>;
  /** Force execute even in plan mode (runbook replay is an explicit "run now"). */
  disableStaging?: boolean;
}

type ParamValues = Record<string, string>;

type FlowState =
  | { phase: 'loading' }
  | { phase: 'params'; index: number; values: ParamValues; highlight: number }
  | { phase: 'preview'; plan: DryRunPlan; values: ParamValues }
  | { phase: 'result'; result: CommandResult }
  | { phase: 'info' }
  | { phase: 'error'; error: string };

const styles = {
  overlay: css({
    position: 'fixed',
    inset: 0,
    background: 'rgba(25, 37, 50, 0.35)',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingTop: '12vh',
    zIndex: 30,
  }),
  card: css({
    width: 560,
    maxWidth: '92vw',
    maxHeight: '70vh',
    overflow: 'auto',
    background: tokens.colorWhite,
    borderRadius: tokens.borderRadiusMedium,
    boxShadow: tokens.boxShadowHeavy,
    padding: tokens.spacingL,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingM,
    outline: 'none',
  }),
  entryList: css({
    border: `1px solid ${tokens.gray200}`,
    borderRadius: tokens.borderRadiusMedium,
    maxHeight: 220,
    overflow: 'auto',
  }),
  entryRow: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingXs,
    padding: `${tokens.spacing2Xs} ${tokens.spacingS}`,
    borderBottom: `1px solid ${tokens.gray100}`,
    fontSize: tokens.fontSizeS,
  }),
  kbd: css({
    fontFamily: tokens.fontStackMonospace,
    fontSize: '10.5px',
    border: '1px solid currentColor',
    borderRadius: tokens.borderRadiusSmall,
    padding: '0 4px',
    marginLeft: tokens.spacing2Xs,
    opacity: 0.55,
  }),
};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * F1.1 + F2.2 — the command flow. Collects any multi-step params (quick-input),
 * then for destructive commands shows a dry-run preview (exact targets);
 * confirming hands the batch to a **job** (progress + abort + undo in the pill).
 * Read commands run and show their result inline.
 */
const CommandFlow = ({
  command,
  onClose,
  selection,
  scope: scopeProp,
  initialParams,
  disableStaging,
}: CommandFlowProps) => {
  const data = useStrataData();
  const sdk = useSDK<PageAppSDK>();
  const shell = useOptionalShell();
  const scope = scopeProp ?? shell?.scope ?? { type: 'space' };
  const jobs = useJobs();
  const plan = useOptionalPlan();
  // In plan mode, a destructive command is *staged* (reviewed together, applied later)
  // instead of executed now. Replays force execution.
  const staging = !disableStaging && !!plan?.planMode && !!command.destructive;
  const [state, setState] = useState<FlowState>({ phase: 'loading' });
  const mounted = useRef(true);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Keep focus on the modal card so every keystroke is ours — not the palette
  // input sitting behind the overlay. Re-focus on each panel (and param step),
  // e.g. after a mouse click unmounts the option that had focus.
  const focusKey = state.phase === 'params' ? `params-${state.index}` : state.phase;
  useEffect(() => {
    cardRef.current?.focus();
  }, [focusKey]);

  const ctxWith = (values: ParamValues): CommandContext => ({ data, scope, selection, params: values });

  const record = (
    kind: 'dry-run' | 'read' | 'execute',
    outcome: 'ok' | 'error',
    detail: string | undefined,
    values: ParamValues,
  ) =>
    recordRun({
      commandId: command.id,
      title: command.title,
      kind,
      outcome,
      detail,
      invocation: { commandId: command.id, scope, selection, params: values },
    });

  // Run the dry-run (destructive) or the read command, once params are collected.
  const proceed = async (values: ParamValues) => {
    try {
      if (command.destructive) {
        const plan = await dryRun(command, ctxWith(values));
        record('dry-run', 'ok', plan.summary, values);
        if (mounted.current) setState({ phase: 'preview', plan, values });
      } else if (command.run) {
        const result = await execute(command, ctxWith(values));
        record('read', 'ok', result.message, values);
        if (mounted.current) setState({ phase: 'result', result });
      } else if (mounted.current) {
        setState({ phase: 'info' });
      }
    } catch (e) {
      record(command.destructive ? 'dry-run' : 'read', 'error', message(e), values);
      if (mounted.current) setState({ phase: 'error', error: message(e) });
    }
  };

  useEffect(() => {
    // A runbook replay supplies params up front — skip the quick-input step.
    if (initialParams) void proceed(initialParams);
    else if (command.params && command.params.length > 0)
      setState({ phase: 'params', index: 0, values: {}, highlight: 0 });
    else void proceed({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command]);

  const pickParam = (paramId: string, value: string) => {
    if (state.phase !== 'params' || !command.params) return;
    const values = { ...state.values, [paramId]: value };
    const next = state.index + 1;
    if (next < command.params.length) setState({ phase: 'params', index: next, values, highlight: 0 });
    else {
      setState({ phase: 'loading' });
      void proceed(values);
    }
  };

  // Confirm → run as a background job, then hand off to the pill.
  const runAsJob = (plan: DryRunPlan, values: ParamValues) => {
    jobs.start({
      label: command.title,
      total: plan.affected,
      run: async (report, signal) => {
        try {
          const result = await execute(command, ctxWith(values), { plan, signal, onProgress: (done) => report(done) });
          record('execute', 'ok', result.message, values);
          return { undo: result.undo };
        } catch (e) {
          record('execute', 'error', message(e), values);
          throw e;
        }
      },
    });
    onClose();
  };

  // Plan mode: stage this command (its reviewed preview) instead of executing.
  const addToPlan = (plan_ = plan) => {
    if (state.phase !== 'preview' || !plan_) return;
    plan_.addStep({
      invocation: { commandId: command.id, scope, selection, params: state.values },
      title: command.title,
      destructive: true,
      preview: {
        summary: state.plan.summary,
        affected: state.plan.affected,
        warnings: state.plan.warnings,
        targets: state.plan.targets,
      },
    });
    onClose();
  };

  // ── Keyboard model ──────────────────────────────────────────────────────
  // Esc = back a panel (or close); Enter = primary action; in params, ↑↓ move
  // the highlight, 1–9 pick an option directly.
  const goBack = () => {
    if (state.phase === 'params' && state.index > 0) {
      setState({ phase: 'params', index: state.index - 1, values: state.values, highlight: 0 });
    } else if (state.phase === 'preview' && command.params && command.params.length > 0) {
      // Back from the preview → re-open the last param step (keep choices).
      setState({ phase: 'params', index: command.params.length - 1, values: state.values, highlight: 0 });
    } else {
      onClose();
    }
  };

  const doPrimary = () => {
    if (state.phase === 'preview' && state.plan.affected > 0) {
      if (staging) addToPlan();
      else runAsJob(state.plan, state.values);
    } else if (state.phase === 'result' || state.phase === 'info' || state.phase === 'error') onClose();
    else if (state.phase === 'params' && command.params) {
      const param = command.params[state.index];
      pickParam(param.id, param.options[state.highlight].value);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      goBack();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      doPrimary();
      return;
    }
    if (state.phase === 'params' && command.params) {
      const count = command.params[state.index].options.length;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setState({ ...state, highlight: Math.min(state.highlight + 1, count - 1) });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setState({ ...state, highlight: Math.max(state.highlight - 1, 0) });
      } else if (/^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx < count) {
          e.preventDefault();
          const param = command.params[state.index];
          pickParam(param.id, param.options[idx].value);
        }
      }
    }
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.card}
        ref={cardRef}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onClick={(e) => e.stopPropagation()}
      >
        <Flex alignItems="center" gap="spacingS">
          <Heading marginBottom="none">{command.title}</Heading>
          {command.destructive && <Badge variant="negative">destructive</Badge>}
          {staging && <Badge variant="primary">◧ plan</Badge>}
        </Flex>

        {state.phase === 'loading' && (
          <Flex alignItems="center" gap="spacingXs">
            <Spinner size="small" />
            <Text fontColor="gray600">{command.destructive ? 'Computing dry-run…' : 'Running…'}</Text>
          </Flex>
        )}

        {state.phase === 'params' && command.params && (
          <>
            <Flex justifyContent="space-between" alignItems="center">
              <Text fontColor="gray500" fontSize="fontSizeS">
                Step {state.index + 1} of {command.params.length}
              </Text>
              <Text fontColor="gray500" fontSize="fontSizeS">
                ↑↓ move · 1–{command.params[state.index].options.length} pick · esc back
              </Text>
            </Flex>
            <Text fontWeight="fontWeightMedium">{command.params[state.index].label}</Text>
            <Flex flexDirection="column" gap="spacing2Xs" alignItems="stretch">
              {command.params[state.index].options.map((o, i) => (
                <Button
                  key={o.value}
                  variant={i === state.highlight ? 'primary' : 'secondary'}
                  onMouseEnter={() => setState({ ...state, highlight: i })}
                  onClick={() => pickParam(command.params![state.index].id, o.value)}
                >
                  <kbd className={styles.kbd}>{i + 1}</kbd> {o.label}
                </Button>
              ))}
            </Flex>
          </>
        )}

        {state.phase === 'preview' && (
          <>
            <Text>{state.plan.summary}</Text>
            <Text>
              <strong>{state.plan.affected}</strong> affected
            </Text>
            {state.plan.warnings.map((w) => (
              <Note key={w} variant="warning">
                {w}
              </Note>
            ))}
            {staging && (
              <Note variant="primary">
                Plan mode is on — this is <strong>staged</strong>, not run. Review it in the <strong>Plan</strong> tab
                and Apply when ready.
              </Note>
            )}
            <Flex gap="spacingS" justifyContent="flex-end">
              <Button variant="secondary" onClick={goBack}>
                {command.params && command.params.length > 0 ? 'Back' : 'Cancel'} <kbd className={styles.kbd}>esc</kbd>
              </Button>
              {staging ? (
                <Button variant="primary" isDisabled={state.plan.affected === 0} onClick={() => addToPlan()}>
                  Add to plan <kbd className={styles.kbd}>↵</kbd>
                </Button>
              ) : (
                <Button
                  variant="negative"
                  isDisabled={state.plan.affected === 0}
                  onClick={() => runAsJob(state.plan, state.values)}
                >
                  Execute {state.plan.affected} <kbd className={styles.kbd}>↵</kbd>
                </Button>
              )}
            </Flex>
          </>
        )}

        {state.phase === 'result' && (
          <>
            {state.result.message && <Text>{state.result.message}</Text>}
            {state.result.entries && state.result.entries.length > 0 && (
              <div className={styles.entryList}>
                {state.result.entries.map((entry) => (
                  <div key={entry.id} className={styles.entryRow}>
                    <Badge variant={entry.published ? 'positive' : 'secondary'}>
                      {entry.published ? 'published' : 'draft'}
                    </Badge>
                    <span className={css({ flex: 1 })}>{entry.title}</span>
                    <Text fontColor="gray500" fontSize="fontSizeS">
                      {entry.contentTypeId}
                    </Text>
                    <Button size="small" variant="transparent" onClick={() => sdk.navigator.openEntry(entry.id)}>
                      Open ↗
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <Flex justifyContent="flex-end">
              <Button variant="primary" onClick={onClose}>
                Close <kbd className={styles.kbd}>↵</kbd>
              </Button>
            </Flex>
          </>
        )}

        {state.phase === 'info' && (
          <>
            <Text fontColor="gray600">This command has nothing to run yet.</Text>
            <Flex justifyContent="flex-end">
              <Button variant="secondary" onClick={onClose}>
                Close <kbd className={styles.kbd}>↵</kbd>
              </Button>
            </Flex>
          </>
        )}

        {state.phase === 'error' && (
          <>
            <Note variant="negative">{state.error}</Note>
            <Flex justifyContent="flex-end">
              <Button variant="secondary" onClick={onClose}>
                Close <kbd className={styles.kbd}>↵</kbd>
              </Button>
            </Flex>
          </>
        )}
      </div>
    </div>
  );
};

export default CommandFlow;
