import { CloseIcon } from '@contentful/f36-icons';
import tokens from '@contentful/f36-tokens';
import { css } from 'emotion';
import type { ShellScope } from '../types';

interface ScopeChipProps {
  scope: ShellScope;
  /** Removing the chip widens scope to the whole space. */
  onRemove: () => void;
}

/**
 * Blue-tint removable chip: "scope: entry <title> ✕" or
 * "scope: type <name> ✕". Renders nothing when scope is the whole space.
 */
const ScopeChip = ({ scope, onRemove }: ScopeChipProps) => {
  if (scope.type === 'space') return null;
  const label = scope.type === 'entry' ? 'entry' : 'type';
  const value = scope.type === 'entry' ? scope.title : scope.name;

  return (
    <span
      className={css({
        display: 'inline-flex',
        alignItems: 'center',
        gap: tokens.spacing2Xs,
        maxWidth: 260,
        padding: '2px 4px 2px 10px',
        borderRadius: '999px',
        background: tokens.blue100,
        color: tokens.blue600,
        border: `1px solid ${tokens.blue200}`,
        fontSize: tokens.fontSizeS,
        lineHeight: 1,
        whiteSpace: 'nowrap',
      })}
    >
      <span className={css({ color: tokens.blue700, opacity: 0.8 })}>scope: {label}</span>
      <span
        className={css({
          fontFamily: tokens.fontStackMonospace,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        })}
      >
        {value}
      </span>
      <button
        type="button"
        aria-label="Remove scope"
        onClick={onRemove}
        className={css({
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: 'none',
          background: 'transparent',
          color: tokens.blue600,
          cursor: 'pointer',
          borderRadius: '50%',
          padding: 2,
          '&:hover': { background: tokens.blue200 },
        })}
      >
        <CloseIcon size="tiny" variant="secondary" />
      </button>
    </span>
  );
};

export default ScopeChip;
