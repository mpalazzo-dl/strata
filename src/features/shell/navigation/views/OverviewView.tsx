import { Badge, Button, Flex, Heading, Note, Spinner, Text } from '@contentful/f36-components';
import tokens from '@contentful/f36-tokens';
import { css } from 'emotion';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { getHistory } from '../../../commands';
import { useSpaceOverview } from '../../../data';
import type { SpaceOverview } from '../../../data';

/** HH:MM from an epoch ms timestamp (run history is client-side). */
const runTime = (at: number) => {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const card = css({
  background: tokens.colorWhite,
  border: `1px solid ${tokens.gray200}`,
  borderRadius: tokens.borderRadiusMedium,
});

const sectionLabel = css({
  fontSize: '10.5px',
  fontWeight: 600,
  letterSpacing: '0.05em',
  textTransform: 'uppercase',
  color: tokens.gray600,
  padding: `${tokens.spacing2Xs} ${tokens.spacingXs}`,
});

const mono = css({ fontFamily: tokens.fontStackMonospace, fontSize: tokens.fontSizeS });

const Panel = ({ label, children, grow = 1 }: { label: string; children: ReactNode; grow?: number }) => (
  <div className={css(card, { flex: grow, display: 'flex', flexDirection: 'column', minWidth: 0 })}>
    <div className={sectionLabel}>{label}</div>
    <div className={css({ display: 'flex', flexDirection: 'column' })}>{children}</div>
  </div>
);

const Row = ({ children }: { children: ReactNode }) => (
  <div
    className={css({
      display: 'flex',
      alignItems: 'center',
      gap: tokens.spacingXs,
      padding: `${tokens.spacing2Xs} ${tokens.spacingXs}`,
      fontSize: tokens.fontSizeS,
    })}
  >
    {children}
  </div>
);

const Stat = ({ label, value }: { label: string; value: string }) => (
  <Flex justifyContent="space-between" padding="spacing2Xs">
    <Text fontSize="fontSizeS">{label}</Text>
    <span className={mono}>{value}</span>
  </Flex>
);

/** Compact time from an ISO timestamp, without pulling in a date library. */
const when = (iso: string) => iso.replace('T', ' ').slice(0, 16);

const AttentionCard = ({ overview }: { overview: SpaceOverview }) => {
  const navigate = useNavigate();
  const { orphans, cycles, unusedAssets } = overview.attention;

  const rows: { icon: string; label: string; hint?: string; saved: string }[] = [];
  if (orphans > 0)
    rows.push({ icon: '◇', label: `${orphans} orphaned entries`, hint: 'no inbound references', saved: 'orphans' });
  if (cycles > 0) rows.push({ icon: '⟲', label: `${cycles} reference cycles`, saved: 'cycles' });
  if (unusedAssets > 0) rows.push({ icon: '▦', label: `${unusedAssets} unused assets`, saved: 'unused' });

  if (rows.length === 0) {
    return <Note variant="positive">All clear — no reference-integrity issues found in scope.</Note>;
  }

  return (
    <div className={card}>
      {rows.map((r, i) => (
        <div
          key={r.label}
          className={css({
            display: 'flex',
            alignItems: 'center',
            gap: tokens.spacingXs,
            padding: `${tokens.spacingXs} ${tokens.spacingM}`,
            borderBottom: i < rows.length - 1 ? `1px solid ${tokens.gray200}` : undefined,
          })}
        >
          <span className={css({ color: tokens.orange600 })}>{r.icon}</span>
          <Text fontWeight="fontWeightMedium" className={css({ flex: 1 })}>
            {r.label}
            {r.hint && (
              <Text fontColor="gray500" fontSize="fontSizeS">
                {'  '}
                {r.hint}
              </Text>
            )}
          </Text>
          <Button size="small" variant="secondary" onClick={() => navigate(`/graph?saved=${r.saved}`)}>
            view in graph
          </Button>
        </div>
      ))}
    </div>
  );
};

/** F3.x — the default landing view, backed by real data (no stubs). */
const OverviewView = () => {
  const state = useSpaceOverview();

  return (
    <Flex flexDirection="column" gap="spacingM" className={css({ height: '100%' })}>
      <Flex alignItems="baseline" gap="spacingS">
        <Heading marginBottom="none">Overview</Heading>
        {state.status === 'ready' && (
          <Text fontColor="gray500" fontSize="fontSizeS">
            {state.data.counts.entries} entries · {state.data.counts.contentTypes} types observed
          </Text>
        )}
      </Flex>

      {state.status === 'loading' && (
        <Flex alignItems="center" gap="spacingXs" padding="spacingM">
          <Spinner size="small" />
          <Text fontColor="gray600">Reading your space…</Text>
        </Flex>
      )}

      {state.status === 'error' && (
        <Note variant="negative" title="Couldn't read your space">
          {state.error}. Check the app is installed with access to this space.
        </Note>
      )}

      {state.status === 'ready' && state.data.counts.entries === 0 && (
        <Note variant="neutral">
          No entries are in Strata's observation scope. Widen the scope in the app configuration, or add content to this
          space.
        </Note>
      )}

      {state.status === 'ready' && state.data.counts.entries > 0 && (
        <>
          <AttentionCard overview={state.data} />

          <Flex gap="spacingM" className={css({ flex: 1, minHeight: 0 })}>
            <Panel label="Activity" grow={1.3}>
              {state.data.activity.length === 0 && (
                <Row>
                  <Text fontColor="gray500" fontSize="fontSizeS">
                    No recent updates.
                  </Text>
                </Row>
              )}
              {state.data.activity.map((a) => (
                <Row key={a.id}>
                  <Badge variant={a.action === 'published' ? 'positive' : 'secondary'}>{a.action}</Badge>
                  <span
                    className={css({
                      flex: 1,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    })}
                  >
                    {a.title}
                  </span>
                  <Text fontColor="gray500" fontSize="fontSizeS" className={mono}>
                    {when(a.at)}
                  </Text>
                </Row>
              ))}
            </Panel>

            <Panel label="Content">
              <div className={css({ padding: tokens.spacingS })}>
                <Stat label="Entries" value={String(state.data.counts.entries)} />
                <Stat label="Published" value={`${state.data.counts.published} / ${state.data.counts.entries}`} />
                <Stat label="Assets" value={String(state.data.counts.assets)} />
                <Stat label="Content types" value={String(state.data.counts.contentTypes)} />
              </div>
            </Panel>

            <Panel label="Recent runs">
              {getHistory().slice(0, 6).length === 0 && (
                <Row>
                  <Text fontColor="gray500" fontSize="fontSizeS">
                    No runs yet.
                  </Text>
                </Row>
              )}
              {getHistory()
                .slice(0, 6)
                .map((r) => (
                  <Row key={r.id}>
                    <Badge
                      variant={r.outcome === 'error' ? 'negative' : r.kind === 'dry-run' ? 'secondary' : 'positive'}
                    >
                      {r.kind}
                    </Badge>
                    <span
                      className={css({ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' })}
                    >
                      {r.title}
                    </span>
                    <Text fontColor="gray500" fontSize="fontSizeS" className={mono}>
                      {runTime(r.at)}
                    </Text>
                  </Row>
                ))}
            </Panel>

            <Panel label="Health" grow={0.8}>
              <div className={css({ padding: tokens.spacingS })}>
                <Stat
                  label="CMA p95"
                  value={state.data.health.cmaP95Ms == null ? '—' : `${state.data.health.cmaP95Ms}ms`}
                />
                <Stat label="Errors" value={`${Math.round(state.data.health.errorRate * 100)}%`} />
                <Stat label="Requests" value={String(state.data.health.requestCount)} />
              </div>
            </Panel>
          </Flex>
        </>
      )}
    </Flex>
  );
};

export default OverviewView;
