# Content Health — schema-aware reports (Phase 5)

> Status: **v1 BUILT (client-side).** Pillar A (3 schema rules) runs today; **Pillar B (Content
> Semantics) is now LIVE-WIRED and auto-detecting** — `createSemanticsSource(sdk.cma.raw, ids)` calls
> the real endpoints and `ContentView` uses it. It **uses Content Semantics when available**: `status()`
> reads the env search index and only returns `active` when an ACTIVE index exists; otherwise (no index /
> non-master env / no permission / not premium) every call degrades to "needs a Content Semantics index".
> `features/content` (rule engine + `createSemanticsSource` + report store) + `ContentView` + data-layer
> audit accessors. Findings grouped by rule + severity → **Open** to fix; reports **saved + re-runnable**
> (trend). Fits the north star (`docs/VISION.md`): content health is observability for the content model.

## Two sources of "semantic" knowledge

Content health draws on **two** pillars, split by what's buildable client-side today:

### Pillar A — the content-type schema (buildable now)

For every field we already fetch its `type`, `localized`, `required`, `validations`, and (for
links) `linkType`/`items`, plus the space's **locales** (`sdk.locales`). Enough to reason about
meaning, not just structure:

- an **image asset** has a `description` field → Contentful's alt-text convention
- a field with `localized: true` → should have values in every locale
- a field with `required: true` that's empty → will block publish
- a field id/name matching `seo`/`meta`/`description` → SEO surface

We fetch all of this (full `ContentTypeProps.fields` + full `EntryProps.fields` per locale); we
just normalize it down to a field *count* today. Content Health stops discarding it. **This is v1.**

### Pillar B — Contentful **Content Semantics** (real API, backend-gated)

Contentful *does* ship [Content Semantics](https://www.contentful.com/developers/docs/references/content-management-api/content-semantics/)
— but it is an **AI discovery layer**, not field annotations. It provides: **semantic search**
(find entries by meaning), **recommendations** (similar entries), **duplicate detection**,
**reference suggestions** (entries you should link), and **index management**. Constraints:

- needs a provisioned **ACTIVE search index** — **one per space, master-environment only, per-locale**
- **≤10 results per request, no pagination**; **premium** capability
- **not in our CMA client** (`contentful-management@10.46.4` has no semantics methods) → would need
  **raw HTTP** via `sdk.cmaAdapter`
- app identity is a *restricted* token (no webhook / no `environment.getMany`); Content Semantics is
  almost certainly outside its scope too → **same bucket as webhooks: backend-gated**

**Plan:** define a feature-detected `SemanticsSource` seam now; Pillar-B rules (**duplicate content**,
**should-link**) render as "needs a Content Semantics index" until the backend/entitlement provides
access, then light up with zero rule-engine changes.

## Thesis fit

- **Observability of the model.** A "true health beat" on content: *how many images miss alt text,
  how many entries aren't localized, how many required fields are empty.* Read-only, glanceable.
- **Observe → act → reversible.** Each finding links to a fix: open the entry, or run a **command**
  (single or bulk → staged into a **plan** and applied reversibly). The report *finds*, the engine
  *fixes*. Same loop, same safety.
- **Save + re-run.** A report is a named set of rules you re-run over time and watch the number fall
  (`42 → 30 missing alt text`). Runbooks are saved *actions*; reports are saved *audits*.

## Model

```ts
// The semantic knowledge, normalized from ContentTypeProps.fields.
interface FieldDef { id: string; name: string; type: string; localized: boolean; required: boolean; linkType?: 'Entry' | 'Asset'; itemsLinkType?: 'Entry' | 'Asset' }
interface ContentModel { types: Array<{ id: string; name: string; displayField: string | null; fields: FieldDef[] }> }

// What a rule evaluates — raw field values per locale, kept (not normalized away).
interface AuditEntry { id: string; contentTypeId: string; title: string; published: boolean; fields: Record<string /*fieldId*/, Record<string /*locale*/, unknown>> }
interface AuditAsset { id: string; title: string; isImage: boolean; description: Record<string /*locale*/, unknown>; published: boolean }

interface RuleContext { model: ContentModel; locales: { code: string; default: boolean }[] }

interface Finding {
  ruleId: string;
  targetType: 'entry' | 'asset';
  targetId: string;
  title: string;
  detail: string;                 // e.g. "missing alt text (de-DE)"
  /** How to fix — resolves to an existing command invocation, or just "open". */
  fix?: { kind: 'open' } | { kind: 'command'; commandId: string };
}

interface Rule {
  id: string;
  title: string;
  description: string;
  severity: 'info' | 'warn' | 'error';
  /** Pure: given the model + locales, yield findings for the given content. */
  evaluate(content: { entries: AuditEntry[]; assets: AuditAsset[] }, ctx: RuleContext): Finding[];
}

// A saved, re-runnable report = a named set of rules (+ optional scope).
interface Report { id: string; name: string; ruleIds: string[]; createdAt: number }
interface ReportResult { reportId: string; at: number; findings: Finding[]; counts: Record<string /*ruleId*/, number> }
```

Rules are **pure functions** over `AuditEntry`/`AuditAsset` + `ContentModel` + locales — so they're
unit-tested with fakes, exactly like the rest of the codebase. The data layer's only job is to
produce `AuditEntry`/`AuditAsset`/`ContentModel`/locales from the raw props it already fetches.

## Starter rule set

**Pillar A — schema-aware (buildable now):**

| Rule | Uses (semantic) | Finding |
|------|-----------------|---------|
| **Images missing alt text** | asset `file.contentType` is `image/*` + `description` empty | per image, per locale |
| **Entries missing localization** | fields with `localized: true`, populated in default locale, empty in another | per entry, per missing locale |
| **Required field empty** | fields with `required: true` that are empty (publish blocker) | per entry, per field |
| **Missing SEO/meta** | field id/name ~ `seo`/`meta`/`description`/`ogImage`, empty | per entry |
| **Broken / empty references** | `Link`/`Array<Link>` fields empty or → missing/unpublished target (uses the graph) | per entry, per field |
| **Stale content** | `sys.updatedAt` older than N days (schema-agnostic, still useful) | per entry |

**Pillar B — Content Semantics (backend-gated; render "needs index" until available):**

| Rule | Uses (Content Semantics) | Finding |
|------|--------------------------|---------|
| **Duplicate content** | semantic *duplicates* endpoint (≤10/entry) | per entry → its likely duplicates |
| **Should-link** | semantic *reference suggestions* (a reference field that has strong suggestions but is empty) | per entry, per field |

Rules are just data + a pure `evaluate` — Pillar B evaluates against a `SemanticsSource` (below);
when it's unavailable, the rule yields a single "unavailable" finding instead of scanning.

## Findings → actions (the loop)

- **Open** — `sdk.navigator.openEntry/openAsset(targetId)` to fix by hand.
- **Command** — a finding whose `fix` names a `CommandDef` becomes a one-click run; a *selection* of
  findings → a **bulk command** → staged into **plan mode** → reviewed → applied reversibly.
  (e.g. "unpublish the 12 entries with empty required fields", or a future "set alt text" command.)

This is the payoff: the report is the *read* that makes the *write* safe, and the write goes
through the same dry-run/undo/history/plan machinery.

## Save & re-run

- A **Report** (named rule set) is saved to localStorage (same bucket pattern as runbooks) and
  re-runnable; each run's `counts` are recorded so you see the trend.
- Reports are *audits*; runbooks are *actions*. Same "save + re-run + observable" shape, different
  verb — kept as a sibling of runbooks, not merged (a report yields findings, not a change-set).

## Data layer needs (fake-able, minimal)

The raw data is already fetched; expose it without throwing it away:
- `getContentModel()` → `ContentModel` (keep `ContentTypeProps.fields`, currently reduced to a count).
- `getAuditEntries()` / `getAuditAssets()` → raw field values per locale (+ image detection from `file.contentType`).
- `getLocales()` → from `sdk.locales` (App SDK exposes available + default; no extra scope needed).

All added to the `DataSource` seam so tests inject fakes (no live space required).

Plus a **`SemanticsSource`** seam (Pillar B), feature-detected + fake-able:
```ts
interface SemanticsSource {
  status(): Promise<'active' | 'pending' | 'none' | 'unavailable'>; // index state / no access
  duplicates(entryId: string): Promise<Array<{ id: string; score: number }>>;      // ≤10
  referenceSuggestions(entryId: string, fieldId: string): Promise<Array<{ id: string }>>; // ≤10
  search(query: string): Promise<Array<{ id: string }>>;             // meaning-based, ≤10
}
```
**Live impl (built):** `createSemanticsSource(sdk.cma.raw, {spaceId, environmentId})` calls the real
endpoints with app-identity auth, all defensive (any 4xx/permission error degrades). Real paths used:
- status/detect: `GET /spaces/{s}/environments/{e}/semantic/search-index` → item `sys.status` ACTIVE/PENDING
- duplicates: `POST …/semantic/duplicates` `{entityId}` → `items[].sys.entity.sys.id` + `label`
- reference-suggestions: `POST …/semantic/reference-suggestions` `{entityId, referenceFieldId}`
- search: `POST …/semantic/search` `{query}` → `items[].sys.entity.sys.id`

Note: `sdk.cma.raw` isn't in the app-SDK types but exists at runtime (the client is a full plain
client); accessed via a narrow cast, `undefined` ⇒ the unavailable fallback. Endpoints are **master-env
only, ≤10 results/req, premium**; semantic rules cap at 100 entries/run (per-entry calls). Semantic
search can later enhance the palette's `@` mode.

## v1 scope (recommended build)

- **`features/content`** — pure: `FieldDef`/`ContentModel`/`AuditEntry` types, a **rule registry**
  with 3 Pillar-A rules (**missing alt text**, **missing localization**, **required-empty**) + the
  2 Pillar-B rules stubbed against `SemanticsSource` (**duplicates**, **should-link** — yield
  "needs Content Semantics index" until available), `runReport(rules, content, ctx)`, and a report
  store (save/re-run + last-run counts). Unit-tested (incl. the "semantics unavailable" path).
- **Data extension** — `getContentModel` / `getAuditEntries` / `getAuditAssets` / `getLocales`; plus
  a default `SemanticsSource` returning `'unavailable'`.
- **`ContentView`** (rail, replaces the Content stub) — pick rules / run a report → findings grouped
  by rule with counts + severity; each finding → **Open**; Pillar-B groups show a "needs semantics
  index (premium/backend)" note; **Save report** + **re-run** (trend). Bulk-fix-via-command/plan is v2.

## Honest limits / flags

- **Two kinds of "semantic"** — Pillar A is the content-type schema + locales (buildable now); Pillar B
  is Contentful's **Content Semantics** AI API (real, but premium + index-provisioned + master-env +
  ≤10/req + not in our CMA client → **backend-gated**, behind the `SemanticsSource` seam).
- **Alt-text convention** — assets use `description`; some models use a custom field. Heuristic;
  make the field configurable later.
- **Editor-interface data** (help text, appearance, UI-required) is a separate `editorInterface.get`
  call — deferred; v1 uses field schema only.
- **Scale** — scanning all entries client-side is bounded by the existing `maxEntries` cap; large
  spaces need incremental/backend indexing (ROADMAP open decision #4).
- **Unverified live** — rule *logic* is tested with fakes; real field/locale shapes only exercise on install.

## Phasing

- **v1:** engine + 3 rules + data extension + Content view (run/save/re-run, open-to-fix).
- **v2:** findings → bulk commands → plan; more rules (SEO, broken refs, stale); severity filters.
- **v3 (backend):** scheduled reports + notify-on-regression; durable trend history; large-space indexing.
