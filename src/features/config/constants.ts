import type { AppConfig, ObservationDomains } from './types';

export const CONFIG_VERSION = 1 as const;

/** The config an uninstalled / unconfigured app starts from: observe everything. */
export const DEFAULT_CONFIG: AppConfig = {
  version: CONFIG_VERSION,
  scope: {
    contentTypes: 'all',
    domains: { entries: true, assets: true, webhooks: true, releases: true },
  },
};

/** Observation domains rendered as toggles in the config UI. */
export const OBSERVATION_DOMAINS: {
  key: keyof ObservationDomains;
  label: string;
}[] = [
  { key: 'entries', label: 'Entries & references' },
  { key: 'assets', label: 'Assets' },
  { key: 'webhooks', label: 'Webhooks' },
  { key: 'releases', label: 'Scheduled actions & releases' },
];
