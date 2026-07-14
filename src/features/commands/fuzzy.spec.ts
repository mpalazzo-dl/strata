import { describe, expect, it } from 'vitest';
import { fuzzyFilter, fuzzyScore } from './fuzzy';

describe('fuzzyScore', () => {
  it('matches subsequences and rejects non-matches', () => {
    expect(fuzzyScore('hp', 'home-page')).not.toBeNull();
    expect(fuzzyScore('xyz', 'home-page')).toBeNull();
  });

  it('scores an empty query as 0', () => {
    expect(fuzzyScore('', 'anything')).toBe(0);
  });

  it('ranks word-boundary / consecutive matches higher', () => {
    // "hp" as two word-starts in "home-page" beats scattered letters in "the-help"
    expect(fuzzyScore('hp', 'home-page')!).toBeGreaterThan(fuzzyScore('hp', 'the-help')!);
  });
});

describe('fuzzyFilter', () => {
  it('returns items ranked best-first', () => {
    const items = ['the-help', 'home-page', 'harp'];
    expect(fuzzyFilter('hp', items, (s) => s)[0]).toBe('home-page');
  });

  it('returns the (capped) list unchanged for an empty query', () => {
    const items = ['a', 'b', 'c'];
    expect(fuzzyFilter('', items, (s) => s, 2)).toEqual(['a', 'b']);
  });

  it('drops non-matches', () => {
    expect(fuzzyFilter('zzz', ['abc', 'def'], (s) => s)).toEqual([]);
  });
});
