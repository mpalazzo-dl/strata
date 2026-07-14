import { SidebarAppSDK } from '@contentful/app-sdk';
import { Badge, Button, Card, Flex, IconButton, Text, Tooltip } from '@contentful/f36-components';
import { MoreHorizontalIcon } from '@contentful/f36-icons';
import tokens from '@contentful/f36-tokens';
import { useSDK } from '@contentful/react-apps-toolkit';
import { css } from 'emotion';
import { useCallback, useEffect } from 'react';
import { StrataLockup } from '../components/StrataMark';
import { useEntryInsights } from '../features/data';
import type { EntryInsights } from '../features/data';
import { escalationPath, newSession, setPendingRoute } from '../features/shell';
import type { ShellScope } from '../features/shell';

const styles = {
  header: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingXs,
    padding: `${tokens.spacingXs} ${tokens.spacingS}`,
    borderBottom: `1px solid ${tokens.gray200}`,
  }),
  stats: css({
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacing2Xs,
    padding: `${tokens.spacingS} ${tokens.spacingS}`,
  }),
  statRow: css({
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  }),
  mono: css({
    fontFamily: tokens.fontStackMonospace,
    fontSize: tokens.fontSizeS,
    color: tokens.gray700,
  }),
  actions: css({
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingXs,
    padding: tokens.spacingS,
    paddingTop: 0,
  }),
  quickRow: css({ display: 'flex', gap: tokens.spacing2Xs }),
};

/** Read a human title for the entry, falling back to its id. */
function useEntryTitle(sdk: SidebarAppSDK): string {
  try {
    const displayField = sdk.contentType?.displayField;
    if (displayField && sdk.entry.fields[displayField]) {
      const value = sdk.entry.fields[displayField].getValue();
      if (typeof value === 'string' && value.trim()) return value;
    }
  } catch {
    /* fall through to id */
  }
  return sdk.ids.entry;
}

const StatRow = ({ label, value }: { label: string; value: string }) => (
  <div className={styles.statRow}>
    <Text fontColor="gray600" fontSize="fontSizeS">
      {label}
    </Text>
    <span className={styles.mono}>{value}</span>
  </div>
);

const QUICK_ACTIONS = [
  { id: 'graph', label: '◉ graph' },
  { id: 'hooks', label: '⚡ hooks' },
  { id: 'cmd', label: '⋯ cmd' },
];

/** 4a — glanceable, entry-scoped blast-radius + launcher in the entry sidebar. */
const Sidebar = () => {
  const sdk = useSDK<SidebarAppSDK>();
  const entryTitle = useEntryTitle(sdk);
  const insights = useEntryInsights(sdk.ids.entry);

  // Resolve a stat to loading / value / error placeholder.
  const stat = (fn: (d: EntryInsights) => string): string =>
    insights.status === 'ready' ? fn(insights.data) : insights.status === 'loading' ? '…' : '—';

  // Open the full-page graph, focused on this entry.
  const openGraph = useCallback(() => {
    const scope: ShellScope = {
      type: 'entry',
      id: sdk.ids.entry,
      title: entryTitle,
    };
    setPendingRoute('graph', scope); // reliable hand-off; path is a fallback
    sdk.navigator.openCurrentAppPage({ path: escalationPath('graph', scope) });
  }, [sdk, entryTitle]);

  const openStrata = useCallback(async () => {
    const scope: ShellScope = {
      type: 'entry',
      id: sdk.ids.entry,
      title: entryTitle,
    };
    await sdk.dialogs.openCurrentApp({
      title: 'Strata',
      width: 880,
      minHeight: 695,
      allowHeightOverflow: true,
      shouldCloseOnEscapePress: true,
      shouldCloseOnOverlayClick: true,
      // Scope + session are plain JSON; the SDK types this as SerializedJSONValue.
      parameters: { scope, session: newSession() } as any,
    });
  }, [sdk, entryTitle]);

  // Size the widget to its content.
  useEffect(() => {
    sdk.window.startAutoResizer();
    return () => sdk.window.stopAutoResizer();
  }, [sdk]);

  // ⌘⇧K opens the command center from anywhere in the editor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openStrata();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openStrata]);

  return (
    <Card padding="none">
      <div className={styles.header}>
        <StrataLockup size={16} />
        <Tooltip content="Not built yet" placement="bottom">
          <IconButton
            className={css({ marginLeft: 'auto' })}
            variant="transparent"
            size="small"
            aria-label="Strata menu"
            icon={<MoreHorizontalIcon />}
            onClick={() => sdk.notifier.warning('Not built yet')}
          />
        </Tooltip>
      </div>

      <div className={styles.stats}>
        <StatRow
          label="referenced by"
          value={stat((d) => `${d.referencedBy} ${d.referencedBy === 1 ? 'entry' : 'entries'}`)}
        />
        <StatRow label="references out" value={stat((d) => String(d.referencesOut))} />
        <StatRow label="status" value={stat((d) => (d.published ? 'published' : 'draft'))} />
        <StatRow
          label="last updated"
          value={stat((d) => (d.updatedAt ? d.updatedAt.replace('T', ' ').slice(0, 16) : '—'))}
        />
      </div>

      <div className={styles.actions}>
        <div className={styles.quickRow}>
          {QUICK_ACTIONS.map((a) =>
            a.id === 'graph' ? (
              <Button key={a.id} size="small" variant="secondary" className={css({ flex: 1 })} onClick={openGraph}>
                {a.label}
              </Button>
            ) : (
              <Tooltip key={a.id} content="Not built yet" placement="bottom">
                <Button size="small" variant="secondary" isDisabled className={css({ flex: 1 })}>
                  {a.label}
                </Button>
              </Tooltip>
            ),
          )}
        </div>
        <Button variant="primary" isFullWidth onClick={openStrata}>
          <Flex alignItems="center" justifyContent="center" gap="spacingXs">
            <span>Open Strata ⤢</span>
            <Badge variant="primary-filled">⌘⇧K</Badge>
          </Flex>
        </Button>
      </div>
    </Card>
  );
};

export default Sidebar;
