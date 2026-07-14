import { useSDK } from '@contentful/react-apps-toolkit';
import { useMemo } from 'react';
import { normalizeConfig } from '../normalize';
import type { AppConfig } from '../types';

/**
 * Read the app's persisted configuration from installation parameters.
 *
 * The general accessor other features (the F0.1 data layer, future views) use
 * to learn the observation scope. Available in every non-config location.
 *
 * Memoized on the installation params reference so the returned object is
 * stable across renders — downstream `useMemo`/`useEffect` (e.g. the data
 * client) depend on it, and a fresh object every render would loop.
 */
export function useAppConfig(): AppConfig {
  const sdk = useSDK();
  const installation = (sdk.parameters as { installation?: unknown }).installation;
  return useMemo(() => normalizeConfig(installation), [installation]);
}
