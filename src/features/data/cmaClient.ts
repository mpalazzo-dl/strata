import { createClient, type PlainClientAPI } from 'contentful-management';

/**
 * A full Content Management API client built from a user-supplied token
 * (Phase 6). Unlike the app-identity `sdk.cma`, this can enumerate environments,
 * branch them, and read/write across environments — the operations env-to-env
 * merge needs. Only constructed when a token is configured.
 *
 * `PlainClientAPI` is a superset of the App SDK's restricted `sdk.cma`, so it is
 * structurally assignable wherever `sdk.cma` is used.
 */
export function createCmaClient(accessToken: string): PlainClientAPI {
  return createClient({ accessToken }, { type: 'plain' });
}
