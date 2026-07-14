import { describe, expect, it } from 'vitest';
import { normalizeConfig } from './normalize';

describe('normalizeConfig', () => {
  it('defaults empty/unknown config to observe-everything and no token', () => {
    const cfg = normalizeConfig(undefined);
    expect(cfg.scope.contentTypes).toBe('all');
    expect(cfg.scope.domains.entries).toBe(true);
    expect(cfg.cmaToken).toBeUndefined();
  });

  it('preserves a stored CMA token, trimmed', () => {
    expect(normalizeConfig({ cmaToken: '  CFPAT-abc123  ' }).cmaToken).toBe('CFPAT-abc123');
  });

  it('drops a blank or non-string token', () => {
    expect(normalizeConfig({ cmaToken: '   ' }).cmaToken).toBeUndefined();
    expect(normalizeConfig({ cmaToken: 42 }).cmaToken).toBeUndefined();
  });

  it('keeps the content-type allow-list alongside a token', () => {
    const cfg = normalizeConfig({ scope: { contentTypes: ['page', 'post'] }, cmaToken: 'CFPAT-x' });
    expect(cfg.scope.contentTypes).toEqual(['page', 'post']);
    expect(cfg.cmaToken).toBe('CFPAT-x');
  });
});
