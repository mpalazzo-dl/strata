import { Badge, Card, Flex, Stack, Text } from '@contentful/f36-components';
import tokens from '@contentful/f36-tokens';
import { css } from 'emotion';

interface ConnectionStatusProps {
  spaceId: string;
  environmentId: string;
}

const mono = css({ fontFamily: tokens.fontStackMonospace, fontSize: tokens.fontSizeS });

const Fact = ({ label, value }: { label: string; value: string }) => (
  <Flex flexDirection="column" gap="spacing2Xs">
    <Text fontColor="gray600" fontSize="fontSizeS">
      {label}
    </Text>
    <span className={mono}>{value}</span>
  </Flex>
);

/**
 * Read-only card: Strata authenticates via app identity (no token stored),
 * scoped to the installed space + environment.
 */
const ConnectionStatus = ({ spaceId, environmentId }: ConnectionStatusProps) => (
  <Card>
    <Stack flexDirection="column" alignItems="flex-start" spacing="spacingS">
      <Flex alignItems="center" gap="spacingXs">
        <Badge variant="positive">App identity</Badge>
        <Text fontWeight="fontWeightMedium">Connected to this space</Text>
      </Flex>
      <Text fontColor="gray600" fontSize="fontSizeS">
        Strata uses the app's own identity for the Management API — no token is entered or stored, so nothing secret is
        saved in this configuration.
      </Text>
      <Flex gap="spacingXl">
        <Fact label="Space" value={spaceId} />
        <Fact label="Environment" value={environmentId} />
      </Flex>
    </Stack>
  </Card>
);

export default ConnectionStatus;
