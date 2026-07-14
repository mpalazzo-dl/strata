import { Flex, Text } from '@contentful/f36-components';
import tokens from '@contentful/f36-tokens';
import { css } from 'emotion';

/** The brand name rendered by the lockup. */
const BRAND_NAME = 'Strata';

/**
 * Placeholder Strata logomark: a dark rounded square with an "S".
 * Reusable, feature-agnostic brand mark. Replace with a real mark when one exists.
 */
const StrataMark = ({ size = 18 }: { size?: number }) => (
  <span
    className={css({
      width: size,
      height: size,
      borderRadius: tokens.borderRadiusSmall,
      background: tokens.gray900,
      color: tokens.colorWhite,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: size * 0.55,
      fontWeight: 600,
      flex: 'none',
    })}
    aria-hidden
  >
    S
  </span>
);

/** Mark + wordmark, used in every location header. */
export const StrataLockup = ({ size = 18 }: { size?: number }) => (
  <Flex alignItems="center" gap="spacing2Xs">
    <StrataMark size={size} />
    <Text fontWeight="fontWeightDemiBold" fontColor="gray900">
      {BRAND_NAME}
    </Text>
  </Flex>
);

export default StrataMark;
