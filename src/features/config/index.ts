/**
 * Public API of the config feature.
 *
 * `AppConfigScreen` renders in the Config location; `useAppConfig` /
 * `normalizeConfig` let other features read the persisted observation scope.
 */
export { default as AppConfigScreen } from './components/AppConfigScreen';
export { useAppConfig } from './hooks/useAppConfig';
export { normalizeConfig } from './normalize';
export { DEFAULT_CONFIG, CONFIG_VERSION, OBSERVATION_DOMAINS } from './constants';
export type { AppConfig, ObservationScope, ObservationDomains, ContentTypeScope } from './types';
