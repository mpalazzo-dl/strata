import { Flex, Heading, Text } from '@contentful/f36-components';
import tokens from '@contentful/f36-tokens';
import { css } from 'emotion';
import type { ReactNode } from 'react';

/**
 * The empty-state placeholder every not-yet-built rail view renders.
 * These routes are the sockets features plug into later.
 */
const StubView = ({ title, icon }: { title: string; icon?: ReactNode }) => (
  <Flex flexDirection="column" gap="spacingM" className={css({ height: '100%' })}>
    <Heading marginBottom="none">{title}</Heading>
    <Flex
      flexDirection="column"
      alignItems="center"
      justifyContent="center"
      gap="spacingXs"
      className={css({
        flex: 1,
        border: `1px dashed ${tokens.gray300}`,
        borderRadius: tokens.borderRadiusMedium,
        background: tokens.gray100,
        color: tokens.gray600,
      })}
    >
      {icon && <span className={css({ fontSize: 28, opacity: 0.5 })}>{icon}</span>}
      <Text fontColor="gray600">{title} — to be architected</Text>
      <Text fontColor="gray500" fontSize="fontSizeS">
        Feature views plug into this route later.
      </Text>
    </Flex>
  </Flex>
);

export default StubView;
