# CLAUDE.md

Operating guide + current-state snapshot for this repo. Keep it current when structure,
conventions, or feature status change. Detailed per-feature status lives in `docs/ROADMAP.md`.

## What Strata is

**North star: Strata is a Contentful CLI you can see and trust.** Every developer action is a
first-class **command** run through one engine that is **observable** (every run is visible,
progress-tracked, logged, replayable) and **reversible** (dry-run preview → single-use token →
undo). The Terminal CLI is the substrate; the command palette is the same commands surfaced as
**fast, context-scoped** quick-actions (e.g. scoped to the entry in your sidebar); runbooks are
its **memory** (capture/replay/compose runs); the agent (later) drafts the same commands in NL.
One engine, many ergonomic front-ends — "git + a REPL + an observability dashboard" for a space.
See `docs/VISION.md` for the framing + the new-feature backlog that follows from it.

Concretely, a **Contentful App** (App Framework, React + TypeScript, Vite, Forma36). Locations:
entry **Sidebar** (4a), **Dialog** command center (4b), full-page **Page**/**Home** (4c), **Config**.

**Plan mode is built (v1, client-side)** — the clearest expression of the thesis: stage several
destructive commands, review the combined diff, apply as one unit behind a single reverse undo.
**A runbook is a saved plan / the plan is the runbook you're building** — so plan + runbooks are
**one surface**: the **Runbooks** rail view hosts the *working plan* (stage → review → apply /
save-as), *saved runbooks* (load→apply / replay), and *recent runs* (observability log; replay
respects plan mode: on ⇒ stage, off ⇒ run). See `features/plan` + `shell/plan/PlanContext.tsx` +
`RunbooksView`, and `docs/plan-mode.md`.

**Status (2026-07-12):** real, working app (no stub data). Built: Phase 0 foundations,
Phase 1 execution (client-only, **real mutations**), Phase 2 palette search, Phase 4 graph
(instances + content-model visualizer), **Phase 5 content health** (schema-aware reports +
Content-Semantics seam), **Phase 8 runbooks/plan**, **Phase 10 terminal CLI**, app config.
~141 unit tests. **Unverified in a live space** — there's no local preview, so the real
`sdk.cma` paths (reads + publish/unpublish) only exercise once installed.

## Commands

```bash
npm run build      # tsc + vite build — the primary correctness gate
npm run test:ci    # vitest run (141 tests; logic tested via fakes, not a live space)
npm run upload     # bundle + upload to Contentful (guided) — needed to actually see it
npm start          # dev server — shows LocalhostWarning, NOT the app (Contentful-only)
```

## Architecture — feature-first

Full tree + rationale in `README.md` → **App Structure**. Rules:

- **`src/locations/*`** are **thin** — detect the Contentful location and render a feature.
- **`src/features/<name>/`** — one folder per feature, an **`index.ts` barrel** as its public
  API, concern-based sub-features inside. **Import features only through the barrel.**
- **`src/components/`** = reusable, feature-agnostic UI (must not import from `features/`).
- **Rail views** live in `features/shell/navigation/views/` and may import other features;
  reusable rendering lives in its own feature (e.g. `features/graph`).

**Feature layering (one-directional, no cycles):**
`data` (leaf) · `graph` (leaf) ← `commands` · `content` ← `cli` · `runbooks` · `plan` ← `shell` ; `config` ← `locations`
- `features/data` — reads/mutates Contentful via **app identity** (`sdk.cma`); normalized
  records, cache, telemetry→health, the reference-graph indexer, activity.
- `features/commands` — the command/run engine (see pipeline below). Depends on `data`.
- `features/cli` — the terminal driver's **pure** grammar/parse/complete/resolve: a
  Contentful-CLI-shaped tree (`grammar.ts`) whose executable leaves `mapsTo` registry
  `CommandDef`s; `resolveLine` → a command invocation the console runs through the SAME
  core. Leaf-ish: depends on `commands` (registry + fuzzy) only. UI is `shell`'s TerminalView.
- `features/runbooks` — the runbook model + localStorage store (`Runbook`/`RunbookCell` hold a
  `CommandInvocation`) + `describeInvocation`. A runbook = a saved plan. Depends on `commands` only.
- `features/plan` — plan mode: **pure** model (`Plan`/`PlanStep` = staged `CommandInvocation`s) +
  localStorage store + aggregation (`summarize` combined diff / conflicts, `targetsDiverged` strict
  drift check). Orchestration is `shell`'s `PlanProvider` (stage = deferred `dryRun`; apply =
  re-dry-run-then-`execute` loop as one job → single reverse undo → serialize to a runbook;
  `saveAsRunbook`/`loadRunbook` bridge the two). Depends on `commands` (+ `runbooks`). The **single**
  UI for both is `shell`'s `RunbooksView` (no separate Plan tab).
- `features/graph` — generic SVG graph renderer: `computeLayout` (size-aware radial seed +
  collision resolution — **guaranteed no-overlap**, deterministic, unit-tested) + `<GraphCanvas>`
  informative **card** nodes (icon/title/content-type·refs, focus/warn/selected). Leaf, no dep.
- `features/content` — **Phase 5 content health**: **pure** schema-aware rule engine (`RULES`:
  missing-alt-text / missing-localization / required-empty / **orphaned-entries / unused-assets**) +
  `runReport` + saved-report store, and the **Content Semantics seam** (`SemanticsSource`) for Pillar-B
  rules (duplicates, should-link). `ContentView` also hosts a **content-type browser + counts** (F5.1)
  and **bulk-act-on-findings** (F5.3): select entry findings → Unpublish/Archive → the SAME `CommandFlow`
  (runs, or **stages into the plan**). Structured **entry query** (F5.2) is the `list-entries` command +
  CLI `entry list --type/--links-to/--status`. New reversible `archive-selection` command (+ CLI `entry
  archive`) + data `archiveEntry`/`unarchiveEntry`.
  Consumes `data`'s `getAuditEntries/getAuditAssets/getContentTypes(fields)/getLocales`. UI is `shell`'s
  `ContentView`. See `docs/content-health.md`. **Content Semantics is LIVE-WIRED + auto-detecting**:
  `createSemanticsSource(sdk.cma.raw, ids)` calls the real endpoints (`…/semantic/search-index|duplicates|
  reference-suggestions|search`) with app-identity auth; `status()` only returns `active` when an ACTIVE
  index exists, else every call **degrades to "needs an index"** (premium + master-env + ≤10/req; app
  identity may lack scope → 403 → degrade). `sdk.cma.raw` is untyped on the app SDK but exists at runtime
  (narrow cast; `undefined` ⇒ unavailable fallback). Semantic rules cap at 100 entries/run.
- `features/config` — app config (observation scope). `useAppConfig()`.
- `features/shell` — the UI shell (palette, navigation/views, page, scope, context).

## ⭐ The command/run pipeline — ONE core, THREE front-ends

This is the app's central design. **All runs go through one pipeline; the three ways to
trigger a run are just different front-ends over the same registry + runner.** Execution
safety (dry-run-first, single-use token, undo, history) is enforced in the CORE, never
per-front-end. The agent gets no privileged path — it uses the same tools a human does.

**The core (built, in `features/commands` + `features/shell/command`):**
`searchPalette({mode,query,scope}, data)` → results → **command engine**
`dryRun()`→preview(exact `plan.targets`)→`execute()` (token-gated) → client-side job
(progress + abort) → `undo` (inverse op) → `recordRun()` (history) → **[runbook capture]**.

**Three front-ends (drivers):**
1. **GUI palette — BUILT** (`features/shell/palette/Palette.tsx`). Prefix modes
   `> @ # $ ! ?`, live fuzzy search over the space, scope indicator; selecting a command
   runs it via `CommandFlow` (dry-run → execute → undo). Runs **both** in the Page (⌘K
   overlay) **and the Dialog** (the sidebar launcher, scoped to the entry) — the Dialog is
   now a full front-end (wraps `JobsProvider`, renders `CommandFlow` + `JobPill`), not just a
   launcher. Entry-scoped `>` commands are the GUI shortcut for the CLI verbs on the scoped
   entry: `publish-entry`/`unpublish-entry` ("Publish"/"Unpublish" — target the scoped entry),
   plus `goto-entry`, `show-graph`, `list-referencing`, `bulk-unpublish`. `CommandFlow` reads
   scope from a `scope` prop or an **optional** shell (`useOptionalShell`) so it runs outside
   the page's `ShellProvider`. Caveat: closing the Dialog ends any running job / undo window
   (client-only).
2. **Terminal CLI — BUILT (Phase 10, client-side)** (`features/cli` + `shell/navigation/views/
   TerminalView.tsx`). A console where the dev types Contentful-CLI-style commands,
   **autocompleting over the CLI grammar tree + live space data**. It's a *text grammar over
   the same command registry* — `parseLine`→`complete` (grammar + entities) / `resolveLine`
   (line → a `CommandDef` invocation with scope/selection/params) — then runs it through the
   SAME `dryRun`/`execute`/jobs/undo/history core (destructive → inline dry-run card → job).
   **No parallel path**: TerminalView only formats I/O; the engine does the work.
   **Ambient scope = default id:** when scoped to an entry/type, omitting the id uses it
   (`entry refs` ≡ `entry refs <scoped-id>`); an explicit id still wins (`CliContext.scope`).
   Opened from the rail **or** the palette (`open-terminal`, `>` mode, all scopes). Its
   transcript/input/history are **shell-global** (`TerminalStateProvider`, above the router)
   so the session survives switching rail tabs — the view unmounts, the state doesn't. A
   toggleable **“? Docs” sidebar** iframes the Contentful CLI docs (`CLI_DOCS_URL`) with a
   **Pop out ↗** (own window) — the reliable path since docs sites often send X-Frame-Options
   that blank the embed. Deferred:
   raw-CMA power-user passthrough, sessions, pin-card (F10.4) — extend the grammar/registry.
3. **Agent — PLANNED (Phase 9).** NL → the agent selects/composes the SAME commands (agent
   as tool-user). Every agent action goes through the same dry-run gating + history; it can
   draft a plan for human approval before anything executes.

**Runbook + Plan — BUILT (Phase 8, client-side), ONE surface** (`features/runbooks` + `features/plan`
+ `shell/…/views/RunbooksView.tsx`). Every run from every driver records a serializable
`CommandInvocation` into `recordRun` history (the enabler). A **runbook = a saved plan**; the
**plan = the runbook you're building**. `RunbooksView` hosts all three: the **working plan**
(stage destructive commands with `◧ Plan` on → review combined diff → **Apply** as one job with
strict re-dry-run + single reverse undo → auto-serialize to a runbook, or **Save as** without
applying), **saved runbooks** (**Load → plan** to review+apply, or replay a cell), and **recent
runs** (observability log; **Replay** respects plan mode: on ⇒ stage, off ⇒ run). Cells/steps run
through the SAME `CommandFlow` (`scope`/`initialParams` overrides). Note: the old "save a history
run into a runbook" was dropped — you build runbooks by staging (or replay-while-staging). Deferred:
run-all sequencing for saved runbooks without loading, schedule/share (F8.4, backend).

**Implication for future work:** when building the CLI or agent, DO NOT add a parallel
execution path. Resolve their input to `CommandDef`s (or CMA ops behind a `CommandDef`) and
run them through `dryRun`/`execute`. Extend the core; add thin drivers.

## Auth & config

- **App identity** (`sdk.cma`) for the Management API — no token entered/stored (installation
  params aren't a secret vault). Scopes Strata to the **single installed space**.
  `sdk.cma` is a *restricted* client: full `entry`/`asset`/`contentType`/`release`, but
  **no `webhook`, no `environment.getMany`** → webhooks + multi-env/cross-space are deferred
  to a future secure backend.
- **Config** (`features/config`) stores only the **observation scope** (content-type
  allow-list + data-domain toggles), no secrets. Read via `useAppConfig()`.

## Scope model

`ShellScope = space | { entry, id, title } | { contentType, id, name }` (`features/shell/types.ts`;
mirrored as `CommandScope` in `commands`). Drives which commands list (`availableInScope`) +
what `@` search filters to. The palette shows a **scope indicator chip**; `ScopeChip` renders
entry/contentType. Conditional nav commands via host-resolved intents: `goto-entry`
(`opensScopedEntry`), `new-entry` (`opensNewEntry`) — the SDK navigator has `openEntry`/
`openNewEntry` but **no "open content type."**

## Cross-location navigation (hard-won gotcha)

`openCurrentAppPage({path})` changes the TOP-window URL, but the page iframe loads at its own
root and **can't read that path** (cross-origin) — and query strings aren't preserved. So the
reliable channel between locations is **shared `localStorage`**: `setPendingRoute`/
`takePendingRoute` (`features/shell/scope/pendingRoute.ts`). Internal page nav uses
react-router (`MemoryRouter`) + search params (`?saved=`, `?focus=`).

## Conventions & gotchas

- **Forma36 only** (`@contentful/f36-components` + `@contentful/f36-tokens`); emotion `css`
  from `emotion` (v10). No raw hex.
- **No local preview** — verify with `npm run build` + `npm run test:ci`, then install to a
  space. Don't add a local dev harness unless asked. Test LOGIC with fakes, not a live space.
- **Real mutations are live.** Execute performs real `sdk.cma.entry.unpublish` etc. Safety
  rails (always in the core): dry-run preview shows exact `plan.targets`; execute needs the
  single-use dry-run token; start with reversible ops; undo re-applies the inverse.
- **Page & Home render the same shell** (`StrataPage`).
- **Not a git repo.** Don't assume git history; don't commit unless asked.
- Deliverable docs go in a repo file for offline review (e.g. `docs/ROADMAP.md`).

## Phases 0–4 status: client-side COMPLETE (2026-07-12)

Everything through Phase 4 that can be done without a backend is built. Jobs pill + timed
undo (F1.3/F1.4), multi-step params (F2.2), keybindings (F2.4), query-driven graph +
run-on-selection (F4.4/F4.5) all landed. What remains in Phases 0–4 is **only backend-gated**:
- **Durable/background jobs** surviving a tab close, **notify-on-finish**, undo **persistence**,
  **pause** (vs abort) — all F1.x, need the companion backend (ROADMAP open decision #1).
- **Webhook-failure / env-drift triage rows** (F3.1) — need webhook + env-diff data (backend).
- **F2.3 NL→command** and the palette **⌘A agent** — need the Agent (Phase 9).

**Terminal CLI (Phase 10)** — **BUILT client-side** as a thin driver (`features/cli` +
TerminalView); see the pipeline section. Remaining later-phase (by owner's call): **Agent
(Phase 9)**, **Runbooks (Phase 8)**, **Environments/Webhooks (Phases 6/7)** — gated on the
backend and/or their phase. Build them as thin drivers over the core, never a parallel path.

## Verify a change

1. `npm run build` (typecheck + bundle) — clean.
2. `npm run test:ci` — update co-located `*.spec.*` when behavior changes (uses
   `test/mocks/mockSdk.ts`).
3. Real runtime behavior needs a Contentful install (escalation, palette search, execution).
