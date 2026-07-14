import { ConfigAppSDK } from '@contentful/app-sdk';
import {
  Flex,
  FormControl,
  Heading,
  Note,
  Paragraph,
  Subheading,
  TextInput,
  TextLink,
} from '@contentful/f36-components';
import tokens from '@contentful/f36-tokens';
import { css } from 'emotion';
import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_CONFIG } from '../constants';
import { normalizeConfig } from '../normalize';
import type { AppConfig, ObservationScope } from '../types';
import ConnectionStatus from './ConnectionStatus';
import ObservationScopeFields, { type ContentTypeOption } from './ObservationScopeFields';

const styles = {
  page: css({ margin: `${tokens.spacingXl} auto`, padding: `0 ${tokens.spacingL}` }),
  column: css({ width: '100%', maxWidth: 720 }),
};

/**
 * F12.1 (Phase 0) — app configuration. Collects the observation scope only;
 * CMA access is via app identity, so no secrets are entered or stored.
 */
const AppConfigScreen = ({ sdk }: { sdk: ConfigAppSDK }) => {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [contentTypes, setContentTypes] = useState<ContentTypeOption[]>([]);
  const [loadingTypes, setLoadingTypes] = useState(true);

  // Persist config when the user clicks Install / Save.
  const onConfigure = useCallback(async () => {
    const currentState = await sdk.app.getCurrentState();
    return { parameters: config, targetState: currentState };
  }, [config, sdk]);

  useEffect(() => {
    sdk.app.onConfigure(() => onConfigure());
  }, [sdk, onConfigure]);

  // Load persisted config, then reveal the screen.
  useEffect(() => {
    (async () => {
      const params = await sdk.app.getParameters();
      setConfig(normalizeConfig(params));
      sdk.app.setReady();
    })();
  }, [sdk]);

  // Enumerate content types via app identity to populate the scope picker.
  useEffect(() => {
    (async () => {
      try {
        const res = await sdk.cma.contentType.getMany({
          spaceId: sdk.ids.space,
          environmentId: sdk.ids.environment,
          query: { limit: 1000 },
        });
        setContentTypes(
          res.items
            .map((ct) => ({ id: ct.sys.id, name: ct.name || ct.sys.id }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
      } catch {
        setContentTypes([]);
      } finally {
        setLoadingTypes(false);
      }
    })();
  }, [sdk]);

  const setScope = (scope: ObservationScope) => setConfig((c) => ({ ...c, scope }));
  const setCmaToken = (value: string) =>
    setConfig((c) => ({ ...c, cmaToken: value.trim() ? value.trim() : undefined }));

  return (
    <Flex justifyContent="center" className={styles.page}>
      <Flex flexDirection="column" gap="spacingL" className={styles.column}>
        <div>
          <Heading marginBottom="none">Strata configuration</Heading>
          <Paragraph>
            Choose what Strata observes in this space. This is read-only setup — nothing here changes your content.
          </Paragraph>
        </div>

        <ConnectionStatus spaceId={sdk.ids.space} environmentId={sdk.ids.environment} />

        <div>
          <Subheading>Observation scope</Subheading>
          <ObservationScopeFields
            scope={config.scope}
            contentTypes={contentTypes}
            loadingTypes={loadingTypes}
            onChange={setScope}
          />
        </div>

        <div>
          <Subheading>Environment merge access (optional)</Subheading>
          <Paragraph>
            Strata reaches the Management API through app identity, which can't enumerate environments, branch them, or
            write across them — the operations env-to-env merge needs. Provide a Content Management API token to unlock
            those. Leave blank to stay app-identity only (single environment).
          </Paragraph>
          <FormControl>
            <FormControl.Label>CMA token</FormControl.Label>
            <TextInput
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder="CFPAT-…"
              value={config.cmaToken ?? ''}
              onChange={(e) => setCmaToken(e.target.value)}
            />
            <FormControl.HelpText>
              Create a Personal Access Token in{' '}
              <TextLink
                href="https://app.contentful.com/account/profile/cma_tokens"
                target="_blank"
                rel="noopener noreferrer"
              >
                Contentful account settings
              </TextLink>
              .
            </FormControl.HelpText>
          </FormControl>
          <Note variant="warning">
            Security: this token is stored in the app's installation parameters, which any space admin can read — it is{' '}
            <strong>not</strong> a secret vault. Only add a token you're comfortable exposing at that level. This is an
            interim path until Strata has a secure backend to hold the credential.
          </Note>
        </div>
      </Flex>
    </Flex>
  );
};

export default AppConfigScreen;
