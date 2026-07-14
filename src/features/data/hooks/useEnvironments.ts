import { PageAppSDK } from '@contentful/app-sdk';
import { useSDK } from '@contentful/react-apps-toolkit';
import { useEffect, useState } from 'react';
import { useAppConfig } from '../../config';
import { createCmaClient } from '../cmaClient';
import type { EnvironmentSummary } from '../types';

/**
 * Lists the space's environments for the merge picker (Phase 6).
 *
 * Enumeration (`environment.getMany`) needs a broader credential than app
 * identity: with a **CMA token** configured it lists real environments; without
 * one it isn't on the app-identity CMA type, so the call is attempted (cast) and
 * usually 403s. Either way the hook **degrades gracefully** to
 * `status: 'unavailable'` so the UI can fall back to manual env-id entry.
 * `withToken` tells the UI whether a token is in play.
 */
export interface EnvironmentsState {
  status: 'loading' | 'ready' | 'unavailable';
  environments: EnvironmentSummary[];
  activeEnvId: string;
  withToken: boolean;
  /** Present when enumeration failed — the reason, for a subtle note. */
  reason?: string;
}

/** Minimal shape of `environment.getMany` — present on a token client, cast on app identity. */
interface EnvEnumerator {
  getMany(params: { spaceId: string }): Promise<{
    items: Array<{ sys: { id: string; aliases?: unknown[] }; name?: string }>;
  }>;
}

export function useEnvironments(): EnvironmentsState {
  const sdk = useSDK<PageAppSDK>();
  const { cmaToken } = useAppConfig();
  const activeEnvId = sdk.ids.environment;
  const withToken = !!cmaToken;
  const [state, setState] = useState<EnvironmentsState>({
    status: 'loading',
    environments: [],
    activeEnvId,
    withToken,
  });

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading', environments: [], activeEnvId, withToken });

    // A token client has a typed `environment.getMany`; app identity does not
    // (only `.get`), so cast and let `.catch` handle the expected 403.
    const enumerator: EnvEnumerator = cmaToken
      ? createCmaClient(cmaToken).environment
      : (sdk.cma.environment as unknown as EnvEnumerator);

    enumerator
      .getMany({ spaceId: sdk.ids.space })
      .then((res) => {
        if (cancelled) return;
        const environments: EnvironmentSummary[] = res.items.map((e) => ({
          id: e.sys.id,
          name: e.name || e.sys.id,
          isAlias: (e.sys.aliases?.length ?? 0) > 0,
        }));
        setState({ status: 'ready', environments, activeEnvId, withToken });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setState({
          status: 'unavailable',
          environments: [],
          activeEnvId,
          withToken,
          reason: error instanceof Error ? error.message : String(error),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [sdk, activeEnvId, cmaToken, withToken]);

  return state;
}
