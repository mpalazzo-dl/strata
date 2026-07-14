/**
 * Config feature — the app's persisted configuration contract.
 *
 * Phase 0 authenticates to the Management API via Contentful **app identity**
 * (`sdk.cma`), scoped to the installed space + environment. That means config
 * stores **no secrets** — only the observation scope. Cross-space /
 * multi-environment observation needs a broader credential that must live in a
 * secure backend, so it is deferred (see docs/ROADMAP.md open decision #1).
 */

/** Which content types Strata observes: everything, or an explicit allow-list of ids. */
export type ContentTypeScope = 'all' | string[];

/** Which data domains Strata is allowed to observe. */
export interface ObservationDomains {
  entries: boolean;
  assets: boolean;
  webhooks: boolean;
  releases: boolean;
}

export interface ObservationScope {
  contentTypes: ContentTypeScope;
  domains: ObservationDomains;
}

/**
 * Persisted app installation parameters. Versioned so stored config from an
 * older shape can be migrated forward by `normalizeConfig`.
 */
export interface AppConfig {
  version: 1;
  scope: ObservationScope;
  /**
   * Optional Content Management API token (Phase 6). When present, Strata uses
   * it for **multi-environment** operations app identity can't do — enumerating
   * environments, branching, and cross-environment reads/writes for env-to-env
   * merge. App identity (`sdk.cma`) remains the default for everything else.
   *
   * SECURITY: installation parameters are readable by any space admin — this is
   * NOT a secret vault. Opt-in only; the interim until a secure backend holds it.
   */
  cmaToken?: string;
}
