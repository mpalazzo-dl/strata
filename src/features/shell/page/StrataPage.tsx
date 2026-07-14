import { HomeAppSDK, PageAppSDK } from '@contentful/app-sdk';
import { Badge, Button, Flex, Text } from '@contentful/f36-components';
import { ChevronDownIcon, CloseIcon, SearchIcon } from '@contentful/f36-icons';
import tokens from '@contentful/f36-tokens';
import { useSDK } from '@contentful/react-apps-toolkit';
import { css } from 'emotion';
import { useCallback, useEffect, useState } from 'react';
import { MemoryRouter, NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { getCommand } from '../../commands';
import type { CommandDef } from '../../commands';
import CommandFlow from '../command/CommandFlow';
import { JobsProvider } from '../command/JobsContext';
import JobPill from '../command/JobPill';
import Palette, { ModeLegend } from '../palette/Palette';
import ScopeChip from '../scope/ScopeChip';
import { StrataLockup } from '../../../components/StrataMark';
import { PALETTE_PLACEHOLDER } from '../constants';
import { parseRoute } from '../scope/scope';
import { takePendingRoute } from '../scope/pendingRoute';
import type { ShellScope } from '../types';
import { ShellProvider, useShell } from '../context/ShellContext';
import { PlanProvider, usePlan } from '../plan/PlanContext';
import { TerminalStateProvider } from '../navigation/TerminalStateContext';
import { DEFAULT_VIEW_ID, VIEWS } from '../navigation/viewRegistry';

const styles = {
  root: css({ display: 'flex', flexDirection: 'column', height: '100vh', background: tokens.gray100 }),
  commandBar: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingM,
    padding: `${tokens.spacingXs} ${tokens.spacingM}`,
    background: tokens.colorWhite,
    borderBottom: `1px solid ${tokens.gray200}`,
  }),
  trigger: css({
    flex: 1,
    maxWidth: 620,
    margin: '0 auto',
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingXs,
    padding: `${tokens.spacing2Xs} ${tokens.spacingS}`,
    background: tokens.gray100,
    border: `1px solid ${tokens.gray300}`,
    borderRadius: tokens.borderRadiusMedium,
    color: tokens.gray500,
    fontSize: tokens.fontSizeM,
    cursor: 'text',
  }),
  kbd: css({
    fontFamily: tokens.fontStackMonospace,
    fontSize: '10.5px',
    border: `1px solid ${tokens.gray300}`,
    borderBottomWidth: 2,
    borderRadius: tokens.borderRadiusSmall,
    padding: '0 5px',
    background: tokens.colorWhite,
    color: tokens.gray600,
    marginLeft: 'auto',
  }),
  body: css({ display: 'flex', flex: 1, minHeight: 0 }),
  rail: css({
    width: 172,
    display: 'flex',
    flexDirection: 'column',
    gap: 1,
    padding: `${tokens.spacingS} ${tokens.spacingXs}`,
    background: tokens.gray100,
    borderRight: `1px solid ${tokens.gray200}`,
  }),
  railItem: css({
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingXs,
    padding: `${tokens.spacing2Xs} ${tokens.spacingXs}`,
    borderRadius: tokens.borderRadiusMedium,
    fontSize: tokens.fontSizeM,
    color: tokens.gray700,
    textDecoration: 'none',
    cursor: 'pointer',
    '&:hover': { background: tokens.gray200 },
  }),
  railItemActive: css({ background: tokens.blue100, color: tokens.blue600, fontWeight: 600 }),
  canvas: css({ flex: 1, minWidth: 0, overflow: 'auto', padding: `${tokens.spacingM} ${tokens.spacingL}` }),
  contextPanel: css({
    width: 230,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingXs,
    padding: tokens.spacingM,
    background: tokens.gray100,
    borderLeft: `1px solid ${tokens.gray200}`,
  }),
  label: css({
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: tokens.fontSizeS,
    fontWeight: 600,
    letterSpacing: '0.06em',
    color: tokens.gray600,
  }),
  overlay: css({
    position: 'fixed',
    inset: 0,
    background: 'rgba(25, 37, 50, 0.35)',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingTop: '10vh',
    zIndex: 20,
  }),
  overlayCard: css({
    width: 620,
    maxWidth: '92vw',
    background: tokens.colorWhite,
    borderRadius: tokens.borderRadiusMedium,
    boxShadow: tokens.boxShadowHeavy,
    overflow: 'hidden',
  }),
};

/** Right context panel — a shell-level slot, hidden until a view sets selection. */
const ContextPanel = () => {
  const { selection, setSelection } = useShell();
  if (!selection) return null;
  return (
    <div className={styles.contextPanel}>
      <div className={styles.label}>
        SELECTION
        <span className={css({ cursor: 'pointer', color: tokens.gray500 })} onClick={() => setSelection(null)}>
          <CloseIcon size="tiny" variant="secondary" />
        </span>
      </div>
      <div
        className={css({
          background: tokens.colorWhite,
          border: `1px solid ${tokens.gray200}`,
          borderRadius: tokens.borderRadiusMedium,
          padding: tokens.spacingS,
          display: 'flex',
          flexDirection: 'column',
          gap: tokens.spacing2Xs,
        })}
      >
        <Text fontWeight="fontWeightDemiBold">{selection.title}</Text>
        {selection.tags && (
          <Flex gap="spacing2Xs">
            {selection.tags.map((t) => (
              <Badge key={t} variant="secondary">
                {t}
              </Badge>
            ))}
          </Flex>
        )}
        {selection.note && (
          <Text fontColor="gray600" fontSize="fontSizeS" className={css({ whiteSpace: 'pre-line' })}>
            {selection.note}
          </Text>
        )}
      </div>
      {selection.actions?.map((a) => (
        <Button key={a.label} size="small" variant="secondary" onClick={a.onClick}>
          {a.label}
        </Button>
      ))}
      <Text fontColor="gray500" fontSize="fontSizeS" className={css({ marginTop: 'auto' })}>
        Panel appears only on selection — canvas is full-width otherwise.
      </Text>
    </div>
  );
};

/** The inner shell (inside router + provider). */
const PageShell = ({ environment }: { environment: string }) => {
  const sdk = useSDK<PageAppSDK>();
  const { scope, setScope, notify } = useShell();
  const { planMode, togglePlanMode, summary } = usePlan();
  const navigate = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [activeCommand, setActiveCommand] = useState<CommandDef | null>(null);

  const togglePalette = useCallback((open: boolean) => setPaletteOpen(open), []);

  // ⌘K opens the palette overlay anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={styles.root}>
      {/* Slim command bar */}
      <div className={styles.commandBar}>
        <StrataLockup size={18} />
        <ScopeChip scope={scope} onRemove={() => setScope({ type: 'space' })} />
        <button type="button" className={styles.trigger} onClick={() => togglePalette(true)}>
          <SearchIcon size="tiny" variant="muted" />
          {PALETTE_PLACEHOLDER}
          <span className={styles.kbd}>⌘K</span>
        </button>
        <Button
          size="small"
          variant={planMode ? 'primary' : 'secondary'}
          onClick={() => {
            if (!planMode) navigate('/runbooks'); // turning on → show where staging lands
            togglePlanMode();
          }}
          title="Plan mode — stage destructive commands into a runbook, review, then apply together"
        >
          ◧ Plan{summary.stepCount > 0 ? ` · ${summary.stepCount}` : ''}
        </Button>
        <Button
          size="small"
          variant="secondary"
          endIcon={<ChevronDownIcon />}
          onClick={() => notify('Switching environments needs multi-environment access — coming with the backend')}
        >
          {environment}
        </Button>
      </div>

      {/* Body: rail + canvas + context panel */}
      <div className={styles.body}>
        <nav className={styles.rail}>
          {VIEWS.map((v) =>
            v.opensAppConfig ? (
              <button
                key={v.id}
                type="button"
                onClick={() => sdk.navigator.openAppConfig()}
                className={css(
                  styles.railItem,
                  css({ background: 'transparent', border: 'none', font: 'inherit', textAlign: 'left' }),
                  v.pinBottom && css({ marginTop: 'auto' }),
                )}
              >
                <span className={css({ display: 'inline-flex' })}>{v.icon}</span>
                <span className={css({ flex: 1 })}>{v.label}</span>
              </button>
            ) : (
              <NavLink
                key={v.id}
                to={`/${v.id}`}
                className={({ isActive }) =>
                  css(styles.railItem, v.pinBottom && css({ marginTop: 'auto' }), isActive && styles.railItemActive)
                }
              >
                <span className={css({ display: 'inline-flex' })}>{v.icon}</span>
                <span className={css({ flex: 1 })}>{v.label}</span>
              </NavLink>
            ),
          )}
        </nav>

        <div className={css({ flex: 1, position: 'relative', minWidth: 0, display: 'flex' })}>
          <div className={styles.canvas}>
            <Routes>
              {VIEWS.filter((v) => !v.opensAppConfig).map((v) => (
                <Route key={v.id} path={`/${v.id}`} element={v.render()} />
              ))}
              <Route path="*" element={<Navigate to={`/${DEFAULT_VIEW_ID}`} replace />} />
            </Routes>
          </div>
          <JobPill />
        </div>

        <ContextPanel />
      </div>

      {/* ⌘K palette overlay */}
      {paletteOpen && (
        <div className={styles.overlay} onClick={() => setPaletteOpen(false)}>
          <div className={styles.overlayCard} onClick={(e) => e.stopPropagation()}>
            <Palette
              scope={scope}
              onClose={() => setPaletteOpen(false)}
              onScope={setScope}
              onRunCommand={(commandId) => {
                setPaletteOpen(false);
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
                  navigate(`/${def.navigatesTo.view}`);
                  return;
                }
                if (def.disabled) {
                  notify(`"${def.title}" — not built yet`);
                  return;
                }
                setActiveCommand(def); // open the dry-run / execution flow
              }}
            />
            <ModeLegend hint="esc to close" />
          </div>
        </div>
      )}

      {/* Command execution flow (dry-run preview / read results) */}
      {activeCommand && <CommandFlow command={activeCommand} onClose={() => setActiveCommand(null)} />}
    </div>
  );
};

/**
 * The full-page command center (4c + 3a shell). Location-agnostic: rendered by
 * both the Page and Home locations. Reads any escalation scope from the URL and
 * wires the shell's router + shared state.
 */
const StrataPage = () => {
  // Rendered by both the Page and Home locations; only `notifier` is used.
  const sdk = useSDK<PageAppSDK | HomeAppSDK>();

  // Resolve the initial route once: a localStorage hand-off from another
  // location wins (reliable), else the URL path (fallback), else defaults.
  const [route] = useState<{ view: string | null; scope: ShellScope }>(() => {
    if (typeof window === 'undefined') return { view: null, scope: { type: 'space' } };
    const pending = takePendingRoute();
    if (pending) return pending;
    return parseRoute(
      window.location.pathname,
      VIEWS.map((v) => v.id),
    );
  });
  const scope = route.scope;
  const notify = useCallback((message: string) => sdk.notifier.warning(message), [sdk]);

  return (
    <MemoryRouter initialEntries={[`/${route.view || DEFAULT_VIEW_ID}`]}>
      <ShellProvider initialScope={scope} notify={notify}>
        <JobsProvider>
          <PlanProvider>
            <TerminalStateProvider>
              <PageShell environment={sdk.ids.environment} />
            </TerminalStateProvider>
          </PlanProvider>
        </JobsProvider>
      </ShellProvider>
    </MemoryRouter>
  );
};

export default StrataPage;
