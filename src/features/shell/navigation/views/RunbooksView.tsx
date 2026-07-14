import { Badge, Button, Flex, Heading, Note, Spinner, Text, TextInput } from '@contentful/f36-components';
import tokens from '@contentful/f36-tokens';
import { css } from 'emotion';
import { useCallback, useMemo, useState } from 'react';
import { getCommand, getHistory } from '../../../commands';
import type { CommandDef, CommandInvocation, RunRecord } from '../../../commands';
import { deleteRunbook, describeInvocation, listRunbooks } from '../../../runbooks';
import type { Runbook } from '../../../runbooks';
import type { PlanStep } from '../../../plan';
import { usePlan } from '../../plan/PlanContext';
import CommandFlow from '../../command/CommandFlow';

/**
 * Runbooks — the single home for command sequences (see `docs/plan-mode.md`).
 * A **runbook is a saved plan**, and the **plan is the runbook you're building**:
 * one model, three views here — the **working plan** (stage → review → apply as
 * one reversible batch), **saved runbooks** (reuse / load & apply), and **recent
 * runs** (the observability log; replay any). Replaying respects plan mode:
 * on ⇒ it stages, off ⇒ it runs.
 */

const styles = {
  section: css({ display: 'flex', flexDirection: 'column', gap: tokens.spacingXs }),
  row: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingXs,
    padding: `${tokens.spacingXs} ${tokens.spacingS}`,
    background: tokens.colorWhite,
    border: `1px solid ${tokens.gray200}`,
    borderRadius: tokens.borderRadiusMedium,
  }),
  main: css({ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }),
  mono: css({
    fontFamily: tokens.fontStackMonospace,
    fontSize: 11,
    color: tokens.gray600,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  }),
  rbHead: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingXs,
    padding: `${tokens.spacingXs} ${tokens.spacingS}`,
    borderRadius: tokens.borderRadiusMedium,
    cursor: 'pointer',
    border: `1px solid ${tokens.gray200}`,
    background: tokens.colorWhite,
  }),
  rbHeadActive: css({ borderColor: tokens.blue400, background: tokens.blue100 }),
  cell: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingXs,
    padding: `${tokens.spacing2Xs} ${tokens.spacingS}`,
    marginLeft: tokens.spacingM,
    borderLeft: `2px solid ${tokens.gray300}`,
  }),
};

const stepBadge = (
  s: PlanStep,
): { label: string; tone: 'primary' | 'positive' | 'negative' | 'warning' | 'secondary' } => {
  switch (s.status) {
    case 'applied':
      return { label: 'applied', tone: 'positive' };
    case 'failed':
      return { label: 'failed', tone: 'negative' };
    case 'stale':
      return { label: 'stale', tone: 'warning' };
    case 'skipped':
      return { label: 'skipped', tone: 'secondary' };
    default:
      return { label: 'planned', tone: 'primary' };
  }
};

const glyph = (r: RunRecord) =>
  r.outcome === 'error' ? '✕' : r.kind === 'execute' ? '⟳' : r.kind === 'dry-run' ? '◎' : '⬡';
const kindTone = (r: RunRecord): 'primary' | 'secondary' | 'negative' =>
  r.outcome === 'error' ? 'negative' : r.kind === 'execute' ? 'primary' : 'secondary';

function timeAgo(at: number): string {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

interface Replay {
  def: CommandDef;
  invocation: CommandInvocation;
}

const replayableDef = (invocation?: CommandInvocation): CommandDef | null => {
  if (!invocation) return null;
  const def = getCommand(invocation.commandId);
  return def && (def.run || def.dryRun) ? def : null;
};

const RunbooksView = () => {
  const {
    plan,
    summary,
    planMode,
    togglePlanMode,
    apply,
    discard,
    removeStep,
    undoApplied,
    saveAsRunbook,
    loadRunbook,
    applying,
    loading,
    hasApplied,
  } = usePlan();

  const [history, setHistory] = useState<RunRecord[]>(() => getHistory());
  const [runbooks, setRunbooks] = useState<Runbook[]>(() => listRunbooks());
  const [openId, setOpenId] = useState<string | null>(null);
  const [saveName, setSaveName] = useState('');
  const [replay, setReplay] = useState<Replay | null>(null);

  const refreshHistory = useCallback(() => setHistory(getHistory()), []);
  const refreshRunbooks = useCallback(() => setRunbooks(listRunbooks()), []);
  const conflictSteps = useMemo(() => new Set(summary.conflicts.flatMap((c) => c.steps)), [summary]);
  const hasPlan = plan.steps.length > 0;

  const doSave = () => {
    saveAsRunbook(saveName);
    setSaveName('');
    refreshRunbooks();
  };

  return (
    <Flex flexDirection="column" gap="spacingL" className={css({ height: '100%' })}>
      <Flex alignItems="center" gap="spacingS">
        <Heading marginBottom="none">Runbooks</Heading>
        <Text fontColor="gray500" fontSize="fontSizeS">
          a runbook is a saved plan — stage commands, review together, apply as one reversible batch
        </Text>
        <Button
          size="small"
          variant={planMode ? 'primary' : 'secondary'}
          className={css({ marginLeft: 'auto' })}
          onClick={togglePlanMode}
        >
          ◧ Plan mode {planMode ? 'on' : 'off'}
        </Button>
      </Flex>

      {/* ── Working plan ─────────────────────────────────────────────── */}
      <div className={styles.section}>
        <Text fontWeight="fontWeightMedium">Working plan {hasPlan ? `· ${plan.status}` : ''}</Text>

        {!hasPlan &&
          (planMode ? (
            <Note variant="primary" title="◧ Plan mode is ON">
              Run a destructive command (<strong>Publish</strong>, <strong>Unpublish</strong>,{' '}
              <strong>Bulk unpublish</strong>…) from the palette, terminal, or graph — instead of running it stages
              here. Stack several, review, then Apply as one reversible batch. Reads and navigation still run
              immediately.
            </Note>
          ) : (
            <Note variant="neutral">
              Turn on <strong>◧ Plan mode</strong>, then run destructive commands — they stage here to review and apply
              together, behind one undo. Or <strong>Load</strong> a saved runbook below.
            </Note>
          ))}

        {loading && (
          <Flex alignItems="center" gap="spacingXs">
            <Spinner size="small" />
            <Text fontColor="gray600">Loading runbook…</Text>
          </Flex>
        )}

        {hasPlan && (
          <>
            <Flex alignItems="center" gap="spacingS">
              <Text fontWeight="fontWeightMedium">
                {summary.stepCount} {summary.stepCount === 1 ? 'change' : 'changes'} · {summary.affected} affected
                {summary.conflicts.length > 0 &&
                  ` · ${summary.conflicts.length} conflict${summary.conflicts.length > 1 ? 's' : ''}`}
              </Text>
              <Flex gap="spacingXs" className={css({ marginLeft: 'auto' })}>
                {hasApplied && (
                  <Button size="small" variant="secondary" onClick={undoApplied}>
                    Undo applied
                  </Button>
                )}
                <Button size="small" variant="transparent" onClick={discard} isDisabled={applying}>
                  Discard
                </Button>
                <Button size="small" variant="positive" onClick={apply} isDisabled={applying}>
                  {plan.status === 'partial' ? 'Retry apply' : `Apply ${summary.stepCount} →`}
                </Button>
              </Flex>
            </Flex>

            {summary.warnings.map((w) => (
              <Note key={w} variant="warning">
                {w}
              </Note>
            ))}

            {plan.steps.map((step, i) => {
              const badge = stepBadge(step);
              return (
                <div key={step.id} className={styles.row}>
                  <Text fontColor="gray500" fontSize="fontSizeS">
                    {i + 1}.
                  </Text>
                  <div className={styles.main}>
                    <Flex alignItems="center" gap="spacing2Xs">
                      <Text fontSize="fontSizeS" fontWeight="fontWeightMedium">
                        {step.title}
                      </Text>
                      <Badge variant={badge.tone}>{badge.label}</Badge>
                      {step.preview && (
                        <Text fontColor="gray500" fontSize="fontSizeS">
                          {step.preview.affected} affected
                        </Text>
                      )}
                      {conflictSteps.has(i + 1) && <Badge variant="warning">conflict</Badge>}
                    </Flex>
                    <span className={styles.mono}>{describeInvocation(step.invocation)}</span>
                    {step.error && (
                      <Text fontColor="red500" fontSize="fontSizeS">
                        {step.error}
                      </Text>
                    )}
                  </div>
                  {step.status === 'planned' && (
                    <Button
                      size="small"
                      variant="transparent"
                      onClick={() => removeStep(step.id)}
                      isDisabled={applying}
                    >
                      ✕
                    </Button>
                  )}
                </div>
              );
            })}

            <Flex gap="spacingXs" alignItems="center">
              <TextInput
                size="small"
                placeholder="Save this plan as a runbook…"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && doSave()}
              />
              <Button size="small" variant="secondary" onClick={doSave}>
                Save as runbook
              </Button>
            </Flex>
          </>
        )}
      </div>

      {/* ── Saved runbooks ───────────────────────────────────────────── */}
      <div className={styles.section}>
        <Text fontWeight="fontWeightMedium">Saved runbooks</Text>
        {runbooks.length === 0 && (
          <Note variant="neutral">None yet — build a working plan above and “Save as runbook”.</Note>
        )}
        {runbooks.map((rb) => (
          <div key={rb.id}>
            <div
              className={css(styles.rbHead, rb.id === openId && styles.rbHeadActive)}
              onClick={() => setOpenId(rb.id === openId ? null : rb.id)}
            >
              <Text fontWeight="fontWeightMedium" className={css({ flex: 1 })}>
                {rb.name}
              </Text>
              <Text fontColor="gray500" fontSize="fontSizeS">
                {rb.cells.length} {rb.cells.length === 1 ? 'cell' : 'cells'}
              </Text>
              <Button
                size="small"
                variant="secondary"
                onClick={(e: React.MouseEvent) => {
                  e.stopPropagation();
                  void loadRunbook(rb.cells);
                }}
              >
                Load → plan
              </Button>
              <Button
                size="small"
                variant="transparent"
                onClick={(e: React.MouseEvent) => {
                  e.stopPropagation();
                  deleteRunbook(rb.id);
                  if (openId === rb.id) setOpenId(null);
                  refreshRunbooks();
                }}
              >
                ✕
              </Button>
            </div>
            {rb.id === openId &&
              rb.cells.map((cell, i) => {
                const def = replayableDef(cell.invocation);
                return (
                  <div key={cell.id} className={styles.cell}>
                    <Text fontColor="gray500" fontSize="fontSizeS">
                      {i + 1}.
                    </Text>
                    <div className={styles.main}>
                      <Flex alignItems="center" gap="spacing2Xs">
                        <Text fontSize="fontSizeS">{cell.title}</Text>
                        {cell.destructive && <Badge variant="negative">destructive</Badge>}
                      </Flex>
                      <span className={styles.mono}>{describeInvocation(cell.invocation)}</span>
                    </div>
                    {def && (
                      <Button
                        size="small"
                        variant="secondary"
                        onClick={() => setReplay({ def, invocation: cell.invocation })}
                      >
                        Replay
                      </Button>
                    )}
                  </div>
                );
              })}
          </div>
        ))}
      </div>

      {/* ── Recent runs (observability log) ──────────────────────────── */}
      <div className={styles.section}>
        <Flex alignItems="center" gap="spacingXs">
          <Text fontWeight="fontWeightMedium">Recent runs</Text>
          <Button size="small" variant="transparent" onClick={refreshHistory}>
            ↻
          </Button>
        </Flex>
        {history.length === 0 && (
          <Note variant="neutral">No runs yet — run a command from the palette, terminal, or graph.</Note>
        )}
        {history.map((r) => {
          const def = replayableDef(r.invocation);
          return (
            <div key={r.id} className={styles.row}>
              <span className={css({ color: r.outcome === 'error' ? tokens.red500 : tokens.gray500 })}>{glyph(r)}</span>
              <div className={styles.main}>
                <Flex alignItems="center" gap="spacing2Xs">
                  <Text fontSize="fontSizeS" fontWeight="fontWeightMedium">
                    {r.title}
                  </Text>
                  <Badge variant={kindTone(r)}>{r.kind}</Badge>
                  <Text fontColor="gray500" fontSize="fontSizeS">
                    {timeAgo(r.at)}
                  </Text>
                </Flex>
                <span className={styles.mono}>
                  {r.invocation ? describeInvocation(r.invocation) : (r.detail ?? '')}
                </span>
              </div>
              {def && r.invocation && (
                <Button size="small" variant="secondary" onClick={() => setReplay({ def, invocation: r.invocation! })}>
                  {planMode ? 'Stage' : 'Replay'}
                </Button>
              )}
            </div>
          );
        })}
      </div>

      {/* Replay respects plan mode: on ⇒ stages, off ⇒ runs — same CommandFlow. */}
      {replay && (
        <CommandFlow
          command={replay.def}
          scope={replay.invocation.scope}
          selection={replay.invocation.selection}
          initialParams={replay.invocation.params}
          onClose={() => {
            setReplay(null);
            refreshHistory();
          }}
        />
      )}
    </Flex>
  );
};

export default RunbooksView;
