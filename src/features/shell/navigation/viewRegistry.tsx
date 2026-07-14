import {
  CodeIcon,
  EntryIcon,
  EnvironmentIcon,
  ListBulletedIcon,
  PresentationIcon,
  ReferencesIcon,
  SettingsIcon,
  StarIcon,
  WorkflowsIcon,
} from '@contentful/f36-icons';
import ContentView from './views/ContentView';
import EnvironmentsView from './views/EnvironmentsView';
import GraphView from './views/GraphView';
import OverviewView from './views/OverviewView';
import RunbooksView from './views/RunbooksView';
import StubView from './views/StubView';
import TerminalView from './views/TerminalView';
import type { ViewDef } from '../types';

/**
 * The page rail. Ordered top-to-bottom; `pinBottom` items (Settings) sink to
 * the bottom. Each view is a socket features register real UIs into later.
 */
export const VIEWS: ViewDef[] = [
  { id: 'overview', label: 'Overview', icon: <PresentationIcon />, render: () => <OverviewView /> },
  { id: 'graph', label: 'Graph', icon: <ReferencesIcon />, render: () => <GraphView /> },
  { id: 'terminal', label: 'Terminal', icon: <CodeIcon />, render: () => <TerminalView /> },
  { id: 'content', label: 'Content', icon: <EntryIcon />, render: () => <ContentView /> },
  { id: 'environments', label: 'Environments', icon: <EnvironmentIcon />, render: () => <EnvironmentsView /> },
  {
    id: 'webhooks',
    label: 'Webhooks',
    icon: <WorkflowsIcon />,
    render: () => <StubView title="Webhooks" icon="⚡" />,
  },
  { id: 'runbooks', label: 'Runbooks', icon: <ListBulletedIcon />, render: () => <RunbooksView /> },
  { id: 'agent', label: 'Agent', icon: <StarIcon />, render: () => <StubView title="Agent" icon="✦" /> },
  {
    id: 'settings',
    label: 'Settings',
    icon: <SettingsIcon />,
    pinBottom: true,
    // Settings live in the app config location — clicking opens it via the host.
    opensAppConfig: true,
    render: () => <StubView title="Settings" icon="⚙" />,
  },
];

export const DEFAULT_VIEW_ID = 'overview';
