import { vi } from 'vitest';

const mockSdk: any = {
  app: {
    onConfigure: vi.fn(),
    getParameters: vi.fn().mockResolvedValue({}),
    setReady: vi.fn(),
    getCurrentState: vi.fn().mockResolvedValue({}),
  },
  ids: {
    app: 'test-app',
    entry: 'entry-1',
    space: 'space-1',
    environment: 'master',
  },
  // Management client (app identity) — surface used by config + the data layer:
  cma: {
    contentType: {
      getMany: vi.fn().mockResolvedValue({ items: [] }),
    },
    entry: {
      getMany: vi.fn().mockResolvedValue({ items: [], total: 0, skip: 0, limit: 100 }),
      get: vi.fn().mockResolvedValue(null),
    },
    asset: {
      getMany: vi.fn().mockResolvedValue({ items: [], total: 0, skip: 0, limit: 100 }),
    },
  },
  // Surface used by the Strata shell locations (Sidebar / Dialog / Page):
  window: {
    startAutoResizer: vi.fn(),
    stopAutoResizer: vi.fn(),
  },
  contentType: {
    displayField: 'title',
  },
  entry: {
    fields: {
      title: { getValue: () => 'Summer launch post' },
    },
  },
  dialogs: {
    openCurrentApp: vi.fn(),
  },
  navigator: {
    openCurrentAppPage: vi.fn(),
  },
  notifier: {
    warning: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  },
  parameters: {
    installation: {},
    invocation: {
      scope: { type: 'entry', id: 'entry-1', title: 'Summer launch post' },
      session: { id: 'sess-test' },
    },
  },
  close: vi.fn(),
};

export { mockSdk };
