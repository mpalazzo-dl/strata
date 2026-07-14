import type { ActivityItem, AssetRecord, EntryRecord } from './types';

/**
 * F0.5 — derive a recent-activity feed from record update timestamps.
 *
 * Contentful has no public CMA audit-log endpoint, so "activity" here is
 * inferred from `updatedAt` on recently-changed entries/assets (labelled
 * updated vs. published), not a true event stream. A real event feed would
 * need the backend. Sorted newest-first.
 */
export function deriveActivity(entries: EntryRecord[], assets: AssetRecord[], limit = 20): ActivityItem[] {
  const items: ActivityItem[] = [
    ...entries.map((e): ActivityItem => ({
      id: `entry:${e.id}`,
      kind: 'entry',
      action: e.published ? 'published' : 'updated',
      targetId: e.id,
      title: e.title,
      actor: e.updatedBy,
      at: e.updatedAt,
    })),
    ...assets.map((a): ActivityItem => ({
      id: `asset:${a.id}`,
      kind: 'asset',
      action: a.published ? 'published' : 'updated',
      targetId: a.id,
      title: a.title,
      actor: a.updatedBy,
      at: a.updatedAt,
    })),
  ];

  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}
