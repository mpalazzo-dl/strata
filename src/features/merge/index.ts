/**
 * Public API of the merge feature — pure env-to-env diff (Phase 6, M1).
 * The shell renders a `MergeDiff` and stages selected items into the command
 * engine; nothing here executes.
 */
import type { ContentTypeRecord, EntryRecord } from '../data';
import { diffContentTypes } from './modelDiff';
import { diffEntries } from './contentDiff';
import type { MergeDiff } from './types';

export { diffContentTypes } from './modelDiff';
export { diffEntries, entryDependencies, missingDeps } from './contentDiff';
export type { EntryDep } from './contentDiff';
export {
  buildMergePlan,
  buildAssetPlan,
  defaultSelection,
  allSelectableKeys,
  mergeableItems,
  fieldChangeCounts,
  fieldChangeSummary,
} from './plan';
export { maxImpact, IMPACT_RANK } from './types';
export type { MergeDiff, DiffItem, DiffSection, DiffOp, DiffImpact, FieldChange, EnvRef, MergeParams } from './types';

/**
 * Build the ordered model diff for merging `source` into `target`. Items are
 * already in operation order (content types first); locales + content append in
 * later milestones.
 */
export function buildModelDiff(source: ContentTypeRecord[], target: ContentTypeRecord[]): MergeDiff {
  return { items: diffContentTypes(source, target) };
}

/** Build the entry diff for merging `source` entries into `target`. */
export function buildContentDiff(source: EntryRecord[], target: EntryRecord[], typeIds?: string[]): MergeDiff {
  return { items: diffEntries(source, target, typeIds) };
}
