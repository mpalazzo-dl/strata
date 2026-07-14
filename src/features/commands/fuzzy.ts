/**
 * Tiny dependency-free fuzzy matcher. Subsequence match with scoring bonuses
 * for consecutive characters and word-boundary starts, so "hp" ranks
 * "home-page" above "the-help". Shared by every front-end that searches
 * (palette now; CLI + agent later).
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (q.length === 0) return 0;

  let score = 0;
  let textIndex = 0;
  let streak = 0;

  for (const ch of q) {
    let found = -1;
    for (let j = textIndex; j < t.length; j++) {
      if (t[j] === ch) {
        found = j;
        break;
      }
    }
    if (found === -1) return null;

    if (found === textIndex) {
      streak += 1;
      score += 2 + streak; // consecutive characters
    } else {
      streak = 0;
      score += 1;
    }
    if (found === 0 || /[\s\-_/.:]/.test(t[found - 1])) score += 8; // word boundary
    textIndex = found + 1;
  }

  // Mild preference for tighter matches (less leftover text) — kept below the
  // word-boundary bonus so semantic starts win over merely-shorter strings.
  score += Math.max(0, 6 - (t.length - q.length) * 0.5);
  return score;
}

/** Filter + rank items by fuzzy match on a derived key. */
export function fuzzyFilter<T>(query: string, items: T[], key: (item: T) => string, limit = 25): T[] {
  if (!query.trim()) return items.slice(0, limit);
  const scored: { item: T; score: number }[] = [];
  for (const item of items) {
    const score = fuzzyScore(query, key(item));
    if (score !== null) scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.item);
}
