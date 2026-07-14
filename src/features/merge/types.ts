/**
 * Merge feature — pure env-to-env diff model (Phase 6, M1).
 *
 * A `MergeDiff` describes what merging a **source** environment INTO a **target**
 * environment would change, classified by impact and ordered by operation
 * (content models → locales → content). It is data-only and Contentful-agnostic
 * at the edges; the shell renders it and stages selected items into the command
 * engine. No execution lives here.
 */

export type DiffSection = 'contentType' | 'locale' | 'entry' | 'asset';
export type DiffOp = 'add' | 'remove' | 'change';

/**
 * Impact of applying a change to the target:
 * - `safe`    — additive / non-destructive (new type, new optional field, new locale).
 * - `review`  — needs a human look (new required field, widened constraint, localized toggled).
 * - `breaking`— destructive / data-loss risk (removed field/type, changed type, narrowed constraint).
 */
export type DiffImpact = 'safe' | 'review' | 'breaking';

/** A single field-level change within a changed content type. */
export interface FieldChange {
  fieldId: string;
  op: DiffOp;
  impact: DiffImpact;
  /** Human description, e.g. "+ seoTitle (Short text, optional)". */
  detail: string;
}

/**
 * One mergeable item. For content types the item is the whole type (the unit
 * that gets created/updated); `fieldChanges` carries the per-field detail shown
 * in the diff table.
 */
export interface DiffItem {
  /** Stable unique key: `section:op:id`. */
  key: string;
  section: DiffSection;
  op: DiffOp;
  impact: DiffImpact;
  /** Content-type id / entry id / locale code. */
  id: string;
  /** Human label (type name, entry title, locale code). */
  title: string;
  /** One-line change summary for the CHANGE column. */
  detail: string;
  /** Field-level breakdown for a changed content type. */
  fieldChanges?: FieldChange[];
}

/** The full diff, already ordered by operation (models → locales → content). */
export interface MergeDiff {
  items: DiffItem[];
}

export interface EnvRef {
  id: string;
  name: string;
}

/** What to merge and where. */
export interface MergeParams {
  mode: 'model' | 'model+content';
  /** Restrict content diff to these type ids (undefined = all in scope). */
  typeIds?: string[];
  target:
    | { kind: 'existing'; envId: string }
    /** Create a new environment branched off the active env and merge into it. */
    | { kind: 'integration'; newEnvName: string };
}

/** Impact severity ordering (higher = more dangerous). */
export const IMPACT_RANK: Record<DiffImpact, number> = { safe: 0, review: 1, breaking: 2 };

/** The most severe impact in a list (defaults to 'safe' when empty). */
export function maxImpact(impacts: DiffImpact[]): DiffImpact {
  return impacts.reduce<DiffImpact>((worst, i) => (IMPACT_RANK[i] > IMPACT_RANK[worst] ? i : worst), 'safe');
}
