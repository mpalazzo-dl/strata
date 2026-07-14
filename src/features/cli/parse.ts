/**
 * Tokenizer for a CLI line. Splits on whitespace, peels off `--flag` /
 * `--flag=value` into `flags`, and keeps the rest as ordered positional
 * `words`. Deliberately small — the grammar (not the parser) knows meaning.
 */
import type { ParsedLine } from './types';

export function parseLine(raw: string): ParsedLine {
  const trailingSpace = /\s$/.test(raw);
  const tokens = raw.trim().length ? raw.trim().split(/\s+/) : [];
  const words: string[] = [];
  const flags: Record<string, string | true> = {};

  for (const tok of tokens) {
    if (tok.startsWith('--')) {
      const body = tok.slice(2);
      const eq = body.indexOf('=');
      if (eq >= 0) flags[body.slice(0, eq)] = body.slice(eq + 1);
      else if (body) flags[body] = true;
    } else {
      words.push(tok);
    }
  }

  return { words, flags, trailingSpace, raw };
}

/** The token the cursor is currently editing ('' when a fresh token starts). */
export function activeToken(parsed: ParsedLine): string {
  if (parsed.trailingSpace) return '';
  const trimmed = parsed.raw.trim();
  if (!trimmed) return '';
  return trimmed.split(/\s+/).pop() ?? '';
}
