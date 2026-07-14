import { Badge, Button, Flex, IconButton, Text } from '@contentful/f36-components';
import { CloseIcon } from '@contentful/f36-icons';
import tokens from '@contentful/f36-tokens';
import { css } from 'emotion';
import { useEffect, useState } from 'react';
import { useJobs, type Job } from './JobsContext';

const styles = {
  wrap: css({
    position: 'absolute',
    bottom: tokens.spacingM,
    right: tokens.spacingM,
    width: 320,
    maxWidth: '80vw',
    background: tokens.colorWhite,
    border: `1px solid ${tokens.gray200}`,
    borderRadius: tokens.borderRadiusMedium,
    boxShadow: tokens.boxShadowHeavy,
    zIndex: 15,
    overflow: 'hidden',
  }),
  header: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingXs,
    padding: `${tokens.spacingXs} ${tokens.spacingS}`,
    borderBottom: `1px solid ${tokens.gray200}`,
    cursor: 'pointer',
  }),
  job: css({
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacing2Xs,
    padding: `${tokens.spacingXs} ${tokens.spacingS}`,
    borderBottom: `1px solid ${tokens.gray100}`,
  }),
  track: css({ height: 5, background: tokens.gray200, borderRadius: '999px' }),
  mono: css({ fontFamily: tokens.fontStackMonospace, fontSize: tokens.fontSizeS }),
};

const statusVariant = (s: Job['status']) =>
  s === 'running' ? 'primary' : s === 'done' ? 'positive' : s === 'aborted' ? 'warning' : 'negative';

/** F1.3 — floating jobs surface: running progress + abort, timed undo, dismiss. */
const JobPill = () => {
  const { jobs, abort, runUndo, dismiss } = useJobs();
  const [expanded, setExpanded] = useState(true);
  const [, setTick] = useState(0);

  // Tick every second while any undo window is open (for the countdown).
  const hasUndoWindow = jobs.some((j) => j.undoUntil && j.undoUntil > Date.now());
  useEffect(() => {
    if (!hasUndoWindow) return;
    const handle = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(handle);
  }, [hasUndoWindow]);

  if (jobs.length === 0) return null;

  const running = jobs.filter((j) => j.status === 'running').length;

  return (
    <div className={styles.wrap}>
      <div className={styles.header} onClick={() => setExpanded((v) => !v)}>
        <Badge variant={running ? 'primary' : 'secondary'}>{running ? `${running} running` : 'jobs'}</Badge>
        <Text fontWeight="fontWeightMedium" className={css({ flex: 1 })}>
          Runs
        </Text>
        <Text fontColor="gray500" fontSize="fontSizeS">
          {expanded ? '▾' : '▸'}
        </Text>
      </div>

      {expanded &&
        jobs.map((job) => {
          const undoSecs = job.undoUntil ? Math.max(0, Math.ceil((job.undoUntil - Date.now()) / 1000)) : 0;
          return (
            <div key={job.id} className={styles.job}>
              <Flex alignItems="center" gap="spacingXs">
                <Badge variant={statusVariant(job.status)}>{job.status}</Badge>
                <span className={css({ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' })}>
                  {job.label}
                </span>
                {job.status === 'running' && (
                  <>
                    <span className={styles.mono}>
                      {job.done}/{job.total}
                    </span>
                    <Button size="small" variant="secondary" onClick={() => abort(job.id)}>
                      abort
                    </Button>
                  </>
                )}
                {job.status !== 'running' && (
                  <IconButton
                    size="small"
                    variant="transparent"
                    aria-label="Dismiss"
                    icon={<CloseIcon />}
                    onClick={() => dismiss(job.id)}
                  />
                )}
              </Flex>

              {job.status === 'running' && (
                <div className={styles.track}>
                  <div
                    className={css({
                      width: `${job.total ? Math.round((job.done / job.total) * 100) : 0}%`,
                      height: '100%',
                      background: tokens.blue600,
                      borderRadius: '999px',
                    })}
                  />
                </div>
              )}

              {job.undone && (
                <Text fontColor="gray600" fontSize="fontSizeS">
                  Undone.
                </Text>
              )}
              {job.undo && undoSecs > 0 && !job.undone && (
                <Flex justifyContent="flex-end">
                  <Button size="small" variant="secondary" onClick={() => runUndo(job.id)}>
                    ↩ Undo ({undoSecs}s)
                  </Button>
                </Flex>
              )}
            </div>
          );
        })}
    </div>
  );
};

export default JobPill;
