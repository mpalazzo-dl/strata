import { DEFAULT_CONFIG } from './constants';
import type { AppConfig, ContentTypeScope, ObservationDomains } from './types';

/**
 * Merge whatever is stored in installation parameters (possibly empty, partial,
 * or from an older config version) into a complete, current-shape `AppConfig`.
 * The single place that owns backward-compatible reads of persisted config.
 */
export function normalizeConfig(raw: unknown): AppConfig {
  const source = (raw ?? {}) as { scope?: unknown; cmaToken?: unknown };
  const scope = (source.scope ?? {}) as {
    contentTypes?: unknown;
    domains?: unknown;
  };
  const cmaToken = typeof source.cmaToken === 'string' && source.cmaToken.trim() ? source.cmaToken.trim() : undefined;
  return {
    version: DEFAULT_CONFIG.version,
    scope: {
      contentTypes: normalizeContentTypes(scope.contentTypes),
      domains: normalizeDomains(scope.domains),
    },
    ...(cmaToken ? { cmaToken } : {}),
  };
}

function normalizeContentTypes(value: unknown): ContentTypeScope {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string');
  return 'all';
}

function normalizeDomains(value: unknown): ObservationDomains {
  const d = DEFAULT_CONFIG.scope.domains;
  const v = (value ?? {}) as Partial<Record<keyof ObservationDomains, unknown>>;
  const bool = (key: keyof ObservationDomains) => (typeof v[key] === 'boolean' ? (v[key] as boolean) : d[key]);
  return {
    entries: bool('entries'),
    assets: bool('assets'),
    webhooks: bool('webhooks'),
    releases: bool('releases'),
  };
}
