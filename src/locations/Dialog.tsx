import { DialogAppSDK } from '@contentful/app-sdk';
import { Badge, Flex, Text, TextLink } from '@contentful/f36-components';
import { CloseIcon, ExternalLinkIcon } from '@contentful/f36-icons';
import tokens from '@contentful/f36-tokens';
import { useSDK } from '@contentful/react-apps-toolkit';
import { css } from 'emotion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StrataLockup } from '../components/StrataMark';
import { useEntryInsights } from '../features/data';
import type { EntryInsights } from '../features/data';
import { getCommand } from '../features/commands';
import type { CommandDef } from '../features/commands';
import {
  CommandFlow,
  EntryGraph,
  JobPill,
  JobsProvider,
  Palette,
  ModeLegend,
  ScopeChip,
  escalationPath,
  setPendingRoute,
} from '../features/shell';
import type { ShellScope } from '../features/shell';

interface DialogInvocation {
  scope?: ShellScope;
}

const styles = {
  root: css({
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    minHeight: 680,
    background: tokens.colorWhite,
  }),
  header: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingXs,
    padding: `${tokens.spacingXs} ${tokens.spacingM}`,
    borderBottom: `1px solid ${tokens.gray200}`,
  }),
  // Fixed-height graph/preview panel; the footer is pinned to the bottom
  // separately (marginTop:auto) so it never rides up as results shorten.
  preview: css({
    display: 'flex',
    flex: 'none',
    height: 250,
    borderBottom: `1px solid ${tokens.gray200}`,
  }),
  canvas: css({
    flex: 1.4,
    position: 'relative',
    overflow: 'hidden',
    display: 'flex',
    background: `radial-gradient(circle, ${tokens.gray200} 1px, transparent 1px) 0 0 / 16px 16px, ${tokens.gray100}`,
    color: tokens.gray500,
  }),
  canvasCenter: css({
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  }),
  context: css({
    width: 250,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingXs,
    padding: tokens.spacingS,
    borderLeft: `1px solid ${tokens.gray200}`,
  }),
  label: css({
    fontSize: '10.5px',
    fontWeight: 600,
    letterSpacing: '0.05em',
    color: tokens.gray600,
    textTransform: 'uppercase',
  }),
  mono: css({
    fontFamily: tokens.fontStackMonospace,
    fontSize: tokens.fontSizeS,
  }),
};

const Fact = ({ label, value }: { label: string; value: string }) => (
  <Flex justifyContent="space-between">
    <Text fontColor="gray600" fontSize="fontSizeS">
      {label}
    </Text>
    <span className={styles.mono}>{value}</span>
  </Flex>
);

/** 4b + 2b — the full command center summoned over the editor. */
const Dialog = () => {
  const sdk = useSDK<DialogAppSDK>();

  const invocation = (sdk.parameters.invocation ?? {}) as DialogInvocation;
  const [scope, setScope] = useState<ShellScope>(invocation.scope ?? { type: 'space' });
  const [activeCommand, setActiveCommand] = useState<CommandDef | null>(null);

  // One idempotent close, shared by the ✕ link, the palette, and Esc.
  const closedRef = useRef(false);
  const closeDialog = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    sdk.close();
  }, [sdk]);

  // Top-level Esc closes the dialog — but only as a *fallback*: if an inner
  // control already used the key (the palette, or CommandFlow's Back/Cancel
  // button — both call preventDefault), leave it be. `defaultPrevented` fires
  // before this window listener because React's handlers run on the way up to
  // window. `activeCommand` is a belt-and-braces guard for the open flow.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !activeCommand) closeDialog();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeCommand, closeDialog]);

  const insights = useEntryInsights(scope.type === 'entry' ? scope.id : '');
  const stat = (fn: (d: EntryInsights) => string): string =>
    insights.status === 'ready' ? fn(insights.data) : insights.status === 'loading' ? '…' : '—';

  const openPage = (view: string) => {
    setPendingRoute(view, scope); // reliable hand-off; path is a fallback
    sdk.navigator.openCurrentAppPage({ path: escalationPath(view, scope) });
    sdk.close();
  };
  const openFullPage = () => openPage('overview');

  // The dialog is now a full front-end: navigation commands open the page /
  // Contentful; runnable commands (publish, unpublish, refs, …) execute in place
  // through the SAME CommandFlow (dry-run → execute → undo → history → runbook).
  const runCommandById = (commandId: string) => {
    const def = getCommand(commandId);
    if (!def) return;
    if (def.opensScopedEntry && scope.type === 'entry') {
      sdk.navigator.openEntry(scope.id);
      return;
    }
    if (def.opensNewEntry && scope.type === 'contentType') {
      sdk.navigator.openNewEntry(scope.id);
      return;
    }
    if (def.navigatesTo) {
      openPage(def.navigatesTo.view);
      return;
    }
    if (def.disabled) {
      sdk.notifier.warning(`"${def.title}" — not built yet`);
      return;
    }
    setActiveCommand(def); // dry-run / execute in place
  };

  return (
    <JobsProvider>
      <div className={styles.root}>
        {/* Header bar */}
        <div className={styles.header}>
          <StrataLockup size={18} />
          <ScopeChip scope={scope} onRemove={() => setScope({ type: 'space' })} />
          <Badge variant="secondary">{sdk.ids.environment}</Badge>
          <Flex alignItems="center" gap="spacingS" className={css({ marginLeft: 'auto' })}>
            <TextLink icon={<ExternalLinkIcon />} alignIcon="end" as="button" onClick={openFullPage}>
              open full page
            </TextLink>
            <TextLink icon={<CloseIcon />} alignIcon="end" variant="secondary" as="button" onClick={closeDialog}>
              esc
            </TextLink>
          </Flex>
        </div>

        {/* Palette: input + results */}
        <Palette scope={scope} onClose={closeDialog} onRunCommand={runCommandById} onScope={setScope} />

        {/* Result / preview area */}
        <div className={styles.preview}>
          <div className={styles.canvas}>
            {scope.type === 'entry' ? (
              <EntryGraph
                entryId={scope.id}
                depth={1}
                onSelect={(sel) => {
                  if (!sel) return;
                  // Click an entry node → re-centre the dialog on it; an asset → open it.
                  if (sel.kind === 'entry') setScope({ type: 'entry', id: sel.id, title: sel.title });
                  else sdk.navigator.openAsset(sel.id);
                }}
              />
            ) : (
              <div className={styles.canvasCenter}>
                <Flex flexDirection="column" alignItems="center" gap="spacing2Xs">
                  <span className={css({ fontSize: 22, opacity: 0.5 })}>◉</span>
                  <Text fontColor="gray500" fontSize="fontSizeS">
                    Scope to an entry (search <code>@</code>) to see its graph
                  </Text>
                </Flex>
              </div>
            )}
          </div>
          <div className={styles.context}>
            {scope.type === 'entry' ? (
              <>
                <span className={styles.label}>This entry</span>
                <Text fontWeight="fontWeightDemiBold">{scope.title}</Text>
                <Flex gap="spacing2Xs">
                  <Badge variant="secondary">{stat((d) => d.contentTypeId ?? '—')}</Badge>
                  <Badge variant={insights.status === 'ready' && insights.data.published ? 'positive' : 'secondary'}>
                    {stat((d) => (d.published ? 'published' : 'draft'))}
                  </Badge>
                </Flex>
                <Fact label="referenced by" value={stat((d) => String(d.referencedBy))} />
                <Fact label="references out" value={stat((d) => String(d.referencesOut))} />
                <Fact
                  label="last updated"
                  value={stat((d) => (d.updatedAt ? d.updatedAt.replace('T', ' ').slice(0, 16) : '—'))}
                />
              </>
            ) : scope.type === 'contentType' ? (
              <>
                <span className={styles.label}>Content type</span>
                <Text fontWeight="fontWeightDemiBold">{scope.name}</Text>
                <Text fontColor="gray600" fontSize="fontSizeS">
                  Commands and `@` search are scoped to this content type.
                </Text>
              </>
            ) : (
              <>
                <span className={styles.label}>Scope</span>
                <Text fontWeight="fontWeightDemiBold">Whole space</Text>
                <Text fontColor="gray600" fontSize="fontSizeS">
                  Commands apply to the entire space. Search `@`/`#` to scope to an entry or type.
                </Text>
              </>
            )}
          </div>
        </div>

        {/* Footer legend — pinned to the bottom */}
        <div className={css({ marginTop: 'auto' })}>
          <ModeLegend hint="remove scope chip → whole-space commands" />
        </div>

        {/* In-place command execution + job pill (client-only: closing the dialog
          ends any running job / undo window). */}
        {activeCommand && <CommandFlow command={activeCommand} scope={scope} onClose={() => setActiveCommand(null)} />}
        <JobPill />
      </div>
    </JobsProvider>
  );
};

export default Dialog;
