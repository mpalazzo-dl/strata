/**
 * Walk a list of path words down the grammar tree as far as they match node
 * names. Stops at the first non-matching word or at a leaf (a node with no
 * children). `consumed` is how many words were command-path; the rest are args.
 */
import type { CliNode } from './types';

export interface WalkResult {
  /** The deepest matched node, or null if the first word matched nothing. */
  node: CliNode | null;
  /** Number of leading words that form the command path. */
  consumed: number;
}

export function walk(words: string[], roots: CliNode[]): WalkResult {
  let level = roots;
  let node: CliNode | null = null;
  let i = 0;

  while (i < words.length) {
    const match = level.find((n) => n.name === words[i]);
    if (!match) break;
    node = match;
    i += 1;
    if (match.children && match.children.length) level = match.children;
    else break; // leaf reached — remaining words are positional args
  }

  return { node, consumed: i };
}
