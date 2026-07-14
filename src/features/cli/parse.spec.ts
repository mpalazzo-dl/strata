import { describe, expect, it } from 'vitest';
import { activeToken, parseLine } from './parse';

describe('parseLine', () => {
  it('splits positional words', () => {
    const p = parseLine('entry refs 123');
    expect(p.words).toEqual(['entry', 'refs', '123']);
    expect(p.flags).toEqual({});
    expect(p.trailingSpace).toBe(false);
  });

  it('peels off --flag=value and bare --flag', () => {
    const p = parseLine('entry unpublish-referrers 123 --depth=transitive --dry');
    expect(p.words).toEqual(['entry', 'unpublish-referrers', '123']);
    expect(p.flags).toEqual({ depth: 'transitive', dry: true });
  });

  it('detects a trailing space', () => {
    expect(parseLine('entry ').trailingSpace).toBe(true);
    expect(parseLine('entry').trailingSpace).toBe(false);
  });

  it('handles an empty line', () => {
    const p = parseLine('   ');
    expect(p.words).toEqual([]);
    expect(p.trailingSpace).toBe(true);
  });
});

describe('activeToken', () => {
  it('is the last token mid-word', () => {
    expect(activeToken(parseLine('entry re'))).toBe('re');
  });
  it('is empty after a space', () => {
    expect(activeToken(parseLine('entry '))).toBe('');
  });
  it('is a flag token when editing one', () => {
    expect(activeToken(parseLine('entry unpublish-referrers 1 --dep'))).toBe('--dep');
  });
});
