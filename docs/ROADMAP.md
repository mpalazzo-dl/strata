# Strata — Feature Roadmap

> **Status:** the app **shell** is built (three Contentful locations + typed stub seams). This is the feature backlog we build out one by one. Every feature has a stable ID (`F<phase>.<n>`) so stories/PRs can reference it.
>
> **This is a first-pass inventory for offline review** — read, cut, reorder, and correct it. The two sample PRDs at the bottom show the depth each feature will get once the inventory is locked.

Sources: `designs/README.md` (non-goals = the future feature list) + all four wireframe turns in `designs/Strata Wireframes.dc.html` (options 1a–1g, 2a–2c, 3a, 4a–4c).

---

## Product philosophy (preserve across every feature)

- **One command registry, many front-ends.** Palette, console, runbooks, agent, and sidebar quick-actions are all UIs over one set of typed commands — *"every result is the same command registry."*
- **Dry-run first.** No destructive command runs without a diff-style preview.
- **Every mutating run gets a snapshot + timed undo**, is saved to history, and is replayable as a one-liner.
- **Jobs are structured and observable**, not terminal scrollback; long jobs report progress and notify on finish.
- **Read is glanceable, act is deliberate.**

---

## Existing shell seams (what features plug into)

These already exist and are wired with stub data — features replace/extend them rather than rebuild the shell:

| Seam | File | What it stubs today |
|---|---|---|
| Command registry | `src/shell/commandRegistry.ts` | canned palette rows per mode, no execution |
| View registry | `src/shell/viewRegistry.tsx` | rail views; all but Overview are `StubView` |
| Stub data hook | `src/shell/stubData.ts` + `hooks/useStrataStubData.ts` | jobs, triage, activity, runs, health, entry facts |
| Shell context | `src/shell/shellContext.tsx` | scope + right-panel selection slot + `notify` |
| Scope serialization | `src/shell/scope.ts` | escalation encode/decode |
| Page shell | `src/shell/StrataPage.tsx` | command bar, rail router, job pill, ⌘K overlay |
| Sidebar widget | `src/locations/Sidebar.tsx` | entry stat rows + launcher |
| Config screen | `src/locations/ConfigScreen.tsx` | empty app config |

---

## Phased feature inventory (dependency order)

Foundations first, then per-surface features that build on them. `→` names the seam each plugs into.

### Phase 0 — Foundations (the backbone all surfaces plug into)
- [x] **F0.1 — CMA data layer (read).** `StrataDataClient` over app-identity `sdk.cma`: scope-aware entries/assets/content-types, normalize, cache, pagination, telemetry. Unit-tested with a fake source. **Deferred (no app-identity access): webhooks, multi-env/space enumeration — need the backend.** `→ src/features/data/`
- [x] **F0.2 — Space indexer.** `buildGraph` + `findOrphans` / `findCycles` / `blastRadius` from normalized records; tested. `→ src/features/data/graph.ts`
- [x] **F0.3 — Command Engine.** Typed `CommandDef` registry + runner with **dry-run-first gating** (destructive `execute` needs a single-use token from `dryRun`); one real read command (`list-referencing`). Palette now lists from it. Execution wiring into the UI = Phase 1/2. `→ src/features/commands/`, consumed by `features/shell/palette`
- [x] **F0.4 — Scope engine (v1).** Commands filter by `CommandScope` (entry vs space); the data client filters by the config observation scope. Fuller query/selection scoping evolves with Phase 2/4. `→ commands availability + data client scope`
- [x] **F0.5 — Activity service.** `deriveActivity` from recent entry/asset `updatedAt`. **No CMA audit-log API, so it's inferred updates, not a true event stream** (real feed needs the backend). `→ src/features/data/activity.ts`
- [x] **F0.6 — Health service.** p95 latency + error rate from request telemetry. **Rate-limit % isn't exposed by the app-identity client, so it's latency/error-based for now.** `→ src/features/data/telemetry.ts`

> **Phase 0 status (2026-07-12):** foundation built as tested library code, then **wired into the live UI** — the demo stub layer (`stubData.ts` / `useStrataStubData`) is **deleted**. Overview, Sidebar, and the Dialog entry-context now read real data via `features/data` hooks (`useSpaceOverview`, `useEntryInsights`); the Page shell's env tag is real; job pill / undo / rail-badges (deferred features) were removed. **The app now requires a live Contentful install to show data** — there's no stub fallback, and the real `sdk.cma` paths are unverified without one (32 unit tests cover the logic via fakes).

### Phase 1 — Command execution flow + Jobs + Undo *(storyboard 1g)*
- [x] **F1.1 — Dry-run preview.** `CommandFlow` modal: destructive commands always run `dryRun` first, showing the plan (affected + warnings) with Cancel / Execute; the plan carries the **exact target ids** so execution can't diverge from the preview. `→ src/features/shell/command/CommandFlow.tsx`
- [x] **F1.2 — Job runner (client-side).** Execute runs the batch with **progress + abort** (AbortSignal); acts on `plan.targets` only. `bulk-unpublish` performs real `sdk.cma.entry.unpublish`. Pause (vs abort) + backend durability deferred. `→ runner.execute(opts) + builtins`
- [x] **F1.3 — Job pill + Jobs surface.** `JobsProvider`/`useJobs` (shell-level) + floating `JobPill`: runs now **outlive the CommandFlow modal**, show live progress + abort, and a per-job undo. Execute hands off to a job and closes the modal. `→ features/shell/command/{JobsContext,JobPill}.tsx`
- [x] **F1.4 — Snapshot + timed undo (in-session).** Undo re-applies the inverse (re-publishes exactly what was unpublished), with a **60s countdown** in the pill. Persistence across reload still needs the backend. `→ Job.undo/undoUntil`
- [x] **F1.5 — Run history.** `localStorage` history (`recordRun`/`getHistory`), shown in Overview's Recent runs panel; every dry-run/read/execute/undo recorded. Replay is a later refinement. `→ src/features/commands/history.ts`

> **Phase 1 status (2026-07-12): client-side COMPLETE.** Flow: palette → (params) → dry-run
> preview (exact targets) → Execute → **background job** (progress + abort, survives closing the
> modal, in the floating pill) → **timed undo (60s)** → history. Safety: execute acts only on the
> previewed `plan.targets`, gated by a single-use dry-run token; reversible-first. **Unverified in a
> live space** — unit tests cover engine/targets/undo/abort via fakes; real `sdk.cma` publish/
> unpublish needs a Contentful install. Only backend-gated bits remain: **pause** (vs abort),
> **durable/background jobs surviving tab close**, **notify-on-finish**, undo **persistence**.

### Phase 2 — Palette (real) *(2b)*
- [x] **F2.1 — Live results per mode** (`> @ # $ ! ?`). Palette now does **live fuzzy search over the real space**: `@` entries (cached, scoped by `#` content type), `#` content types, `>`/`?` commands (fuzzy-ranked), `!` run history, `$` current env. Selecting an entry **scopes** the shell to it (→ run `>` commands on it); selecting a type filters `@`. Async + debounced + loading states. `→ src/features/commands/{fuzzy,search}.ts` (front-end-agnostic) + `Palette.tsx`
- [x] **F2.2 — Multi-step params** (quick-input). `CommandDef.params` collected step N/M in `CommandFlow` before the dry-run; consumed via `ctx.params`. Live consumer: `bulk-unpublish` asks direct-referrers vs all-transitive-dependents. `→ CommandFlow params phase`
- [ ] **F2.3 — Natural-language → command mapping.**
- [x] **F2.4 — Keybindings.** Palette: ↑↓/↵/esc/prefix/Backspace + **⇥ scope-in-place** on the active result. **`CommandFlow` modal is fully keyboard-driven** (focus pinned to the card): **↵** = primary action (pick param / Execute / Close), **esc** = back a panel then close (preview→params→out), **↑↓** move the param highlight, **1–9** pick a param option directly. Buttons show inline `↵`/`esc`/number hints. (⌘↵ "dry-run" is subsumed — destructive commands always preview first; ⌘A agent waits on Phase 9.)
- [x] **F2.5 — Palette as CLI shortcut (VS Code-style).** Entry-scoped `>` commands mirror the CLI verbs on the scoped entry — type "publish" → **Publish** (`publish-entry`), "unpublish" → **Unpublish** (`unpublish-entry`) — running the SAME engine (dry-run → execute → undo → history → runbook). **The Dialog now executes in place** (wraps `JobsProvider`, renders `CommandFlow` + `JobPill`) instead of escalating to the page, so the sidebar-launched, entry-scoped palette runs commands directly. `CommandFlow` uses a `scope` prop / `useOptionalShell` to run outside the page's provider. Caveat: closing the Dialog ends any running job / undo window (client-only).

> **⭐ ONE command/run pipeline, THREE front-ends** (2026-07-12; full design in `CLAUDE.md`):
> the core is `searchPalette` → command engine (`dryRun`→`execute`, token-gated) → client job
> (progress/abort) → undo → `recordRun` (history) → **runbook capture (Phase 8)**. The three
> drivers all feed it: **GUI palette (built)**, **terminal CLI (Phase 10)**, **agent (Phase 9)**.
> Safety (dry-run-first, undo, history) lives in the CORE — the agent gets no privileged path,
> it uses the same tools a human does. Any run from any driver serializes to the same runbook.
> **When building the CLI/agent: extend the core + add a thin driver; never add a parallel
> execution path.**

### Phase 3 — Overview (real) *(2c)*
- [~] **F3.1 — Needs-attention triage.** Real integrity signals from the indexer (orphaned entries, reference cycles, unused assets) with a "view in graph" action. Webhook-failure / env-drift rows still need the backend. `→ OverviewView + useSpaceOverview`
- [x] **F3.2 — Activity feed.** Real `deriveActivity` (recent entry/asset updates). Filtering by user/type is a later refinement.
- [x] **F3.3 — Recent runs panel.** Landed in **Runbooks view** (F8): the run history from every driver, replayable + saveable. (A compact mirror on Overview is still open.)
- [x] **F3.4 — Health column.** Real p95 latency + error rate + request count from data-client telemetry.

### Phase 4 — Graph
- [x] **F4.1 — Reference graph rendering.** Custom SVG canvas (pan/zoom/fit) with **informative node cards** (icon + title + content-type · refs-in/out, focus/warn/selected styling) matching the wireframe, and a **collision-based layout that guarantees no overlap** (size-aware radial seed → collision resolution; deterministic, unit-tested). **No new dependency.** `→ src/features/graph/` + `GraphView`
- [x] **F4.2 — Node inspector → context panel.** Clicking a node fills the shell's right context panel (referencing/references-out counts) with **real actions**: Focus here, Open in Contentful (`sdk.navigator.openEntry/openAsset`). `SelectionContext.actions` is now `{label,onClick}[]`.
- [x] **F4.3 — Saved views.** All / Orphans / Cycles / Unused assets (counts in the buttons), from `useSpaceGraph` indexer signals.
- [x] **F4.4 — Query-driven graph.** A "Filter nodes…" input fuzzy-filters the visible graph by title (`fuzzyFilter`). `→ GraphView buildInput(filter)`
- [x] **F4.5 — Run command on selection.** "▣ Select" mode → multi-select nodes → "Unpublish selection" runs the `unpublish-selection` command through the SAME dry-run/execute/job/undo pipeline (`ctx.selection`). `→ GraphView + builtins`

> **Graph status (2026-07-12):** F4.1–4.3 built + unit-tested (layout + neighbourhood are pure and covered). **Now reachable everywhere:** Overview "view in graph", the sidebar's **graph** quick-action (opens the page graph focused on the entry), and the palette's *Show/Open reference graph* commands (via a `navigatesTo` command intent). The escalation query now carries the target `view`, and `StrataPage` seeds its router from it (was hardcoded to overview). The SVG interaction (pan/zoom/click) is **visually unverified** — no local preview; needs a Contentful install. Whole-space graph capped at 300 rendered nodes. **Redesigned 2026-07-12** to card nodes (content type + refs) + guaranteed no-overlap layout (content-model-visualizer style).

### Phase 5 — Content
- [x] **F5.5 — Content Health reports (schema-aware).** ★ A "health beat" on the space: pure rule engine (`features/content`) with **missing alt text**, **missing localization**, **required-field empty** (Pillar A — content-type schema + locales), run → findings grouped by rule + severity, each **Open**s in Contentful; reports are **saved + re-runnable** with a trend. `→ features/content + ContentView` · design: `docs/content-health.md`. Data layer extended: `getContentModel`(field schemas)/`getAuditEntries`/`getAuditAssets`/`getLocales`. 9 unit tests.
- [x] **F5.6 — Content Semantics integration (Pillar B), LIVE-WIRED + auto-detecting.** Contentful's real **Content Semantics** AI API (duplicate detection, should-link reference suggestions, semantic search) is called via `createSemanticsSource(sdk.cma.raw, ids)` against the real endpoints (`GET …/semantic/search-index`, `POST …/semantic/{duplicates,reference-suggestions,search}`) with app-identity auth. **Uses it when available**: `status()` returns `active` only with an ACTIVE index, else every call degrades to "needs a Content Semantics index". Premium + master-env + ≤10/req; semantic rules cap 100 entries/run. App identity may lack scope (→ 403 → degrade) — unverifiable without a live premium space.
- [x] **F5.1 — Content-type browser + counts.** A collapsible "Content types" panel in `ContentView`: per type — **entries** (instance count), **fields**, **ref fields** — sorted by entry count. (The graph's content-model visualizer covers the schema/edges view.)
- [x] **F5.2 — Structured entry query.** `list-entries` read command + CLI grammar `entry list --type=… --links-to=… --status=published|unpublished`; filters `getEntries` and returns matching entries (shown in the command result / terminal). `--status` completes; `--type` free-form. `→ commands/builtins + cli/grammar`
- [x] **F5.3 — Bulk operations via command engine + dry-run.** Content-health **findings are selectable** (entry checkboxes) → **Unpublish selected** / **Archive selected** run through the SAME `CommandFlow` (dry-run → execute → undo, or **stage into the plan** when ◧ Plan is on). New reversible `archive-selection` command + CLI `entry archive <id…>` + data `archiveEntry`/`unarchiveEntry`. Replace-refs deferred (needs a field-rewrite command).
- [x] **F5.4 — Orphan/unused detection surface.** Two content-health rules — **Orphaned entries** (published, referenced by nothing) and **Unused assets** (referenced by no entry) — computed from `AuditEntry.refs`; saved/re-runnable like any report, and bulk-fixable via F5.3. `→ features/content/rules`

### Phase 6 — Environments
- [ ] **F6.1 — Environment list + drift/staleness status.**
- [ ] **F6.2 — Env diff** (types / fields / locales / webhooks) with impact classification (safe / breaking / review).
- [ ] **F6.3 — Plan sync / migration-script export.**
- [ ] **F6.4 — Apply migration** (destructive; dry-run + snapshot).

### Phase 7 — Webhooks
- [ ] **F7.1 — Webhook list + health.**
- [ ] **F7.2 — Failure inspector** (payloads, response codes, first-failure time).
- [ ] **F7.3 — Retry** (all / failed) + mute.
- [ ] **F7.4 — Webhook config diff.**

### Phase 8 — Runbooks (novel) *(1e)*
The enabler: every run now records a serializable `CommandInvocation` into `recordRun` history, so any run from any driver (palette / terminal / graph) is replayable. `RunbooksView` surfaces that history and assembles runbooks from it. `→ features/runbooks + shell/…/views/RunbooksView.tsx`
- [x] **F8.1 — Runbook model + cells.** `Runbook`/`RunbookCell` (a cell = a `CommandInvocation`), localStorage store (create/rename/delete/add/remove-cell), `describeInvocation` one-liner. Markdown/live/agent cell kinds deferred. 10 unit tests.
- [~] **F8.2 — Re-run cells.** Each cell **replays** through the same `CommandFlow` (with `scope`/`initialParams` overrides) → dry-run → execute → undo. Output-referencing (`$result1`) deferred.
- [ ] **F8.3 — Run-all + dry-run mode.** Deferred — needs sequencing UX (one preview per destructive step); today you replay cells individually.
- [ ] **F8.4 — Schedule + share.** **⚠ [OPEN: durability]** (backend).
- [~] **F8.5 — Build runbooks by staging** (replaced "save a run"). Runbooks are built by **staging** commands in plan mode (or **replay-while-staging** a past run), then **Save as runbook**. The old per-run “＋ Save into a runbook” was dropped as redundant (plan + runbook are one concept).
- [x] **F8.6 — Plan mode (transactional batches), merged into Runbooks.** ★ Stage destructive commands into the **working plan** (= the runbook you're building), review the combined diff (distinct-affected, deduped warnings, same-target **conflicts**), **apply as one job** with a **single reverse-order undo**; the applied plan serializes to a runbook, or **Save as** without applying. Strict staleness: each step **re-dry-run against live state** at apply, aborting on drift (`targetsDiverged`). Saved runbooks **Load → plan** to review+apply. `◧ Plan` toggle in the command bar; staging via `CommandFlow` (destructive → **Add to plan**); reads run live; replay respects plan mode. Partial failure → keep-inverses + **Undo applied** / **Retry**. One rail tab (Runbooks) — no separate Plan view. `→ features/plan + shell/plan/PlanContext.tsx + RunbooksView` · design: `docs/plan-mode.md`. v2 open: per-entity net-effect diff, reorder, CLI `plan …` verbs.

### Phase 9 — Agent *(2b state-3)*
- [ ] **F9.1 — Agent planner.** NL → drafted command plan/runbook with rollback. (Claude via API / AI Gateway.)
- [ ] **F9.2 — Approval gates** (needs-approval steps).
- [ ] **F9.3 — "What breaks if…" analysis** (uses F0.2 blast-radius).
- [ ] **F9.4 — Agent handoff from palette** (wires F2 + F8).

### Phase 10 — Terminal / CLI console *(1b, demoted per 2a)*
The dev's text driver over the SAME command/run pipeline (see below) — a CLI is a text
grammar over the command registry, not a second execution path.
- [x] **F10.1 — Console surface.** `TerminalView` — a transcript of structured cards (input echo, info/error, read results, dry-run preview with an Execute button, job notes) + line history (↑↓). Sessions/pin (F10.4) deferred. `→ features/shell/navigation/views/TerminalView.tsx`
- [x] **F10.2 — Autocomplete over the CLI grammar + live space data.** `features/cli/complete.ts` — grammar tree gives subcommands + flags/flag-values; positional args complete against live entries/content-types (same records the palette `@`/`#` resolve). ⇥ accepts. Full Contentful-CLI-surface fidelity is data-extensible in `grammar.ts`. CMA-schema-derived flags deferred.
- [x] **F10.3 — CLI → command engine.** `features/cli/resolve.ts` — `parseLine` → walk the grammar → an existing `CommandDef` invocation (scope/selection/params), or an honest `info`/`unsupported`/`error`. Executable leaves `mapsTo` real registry commands (`list-referencing`, `goto-entry`, `show-graph`, `unpublish-selection`, `publish-selection`, `bulk-unpublish`, `new-entry`, `open-graph`); the console runs them through the SAME `dryRun`/`execute`/jobs/undo/history — **no parallel path**. **Ambient scope fills in a missing id** (`CliContext.scope`): scoped to an entry, `entry refs`/`entry unpublish` need no id; explicit ids override. Reachable from the rail and from the palette (`open-terminal`). Backend-gated verbs (`env`, `webhook`) resolve to `unsupported`. Raw-CMA power-user passthrough deferred. 29 unit tests (parse/complete/resolve).
- [x] **F10.5 — Embedded CLI docs.** A toggleable “? Docs” sidebar iframes the Contentful CLI docs (`CLI_DOCS_URL`) with a **Pop out ↗** (own window). Flag: docs sites often block embedding (X-Frame-Options) → the pop-out is the reliable fallback.
- [ ] **F10.4 — Pin result cards.** Deferred (with sessions) — a transcript-persistence refinement.

### Phase 11 — Sidebar widget (real) *(4a)*
- [x] **F11.1 — Real entry blast-radius stats.** referenced-by (`links_to_entry`) + references-out + status + last-updated via `useEntryInsights`. (webhooks-on-publish dropped — needs backend.) `→ Sidebar + Dialog context`
- [ ] **F11.2 — Entry running-job alert.**
- [ ] **F11.3 — Inline quick commands** (graph / hooks / cmd) without opening the dialog.

### Phase 12 — Settings & preferences
- [x] **F12.1 — App config** — observation scope (content types + data-domain toggles) via **app identity, no stored secrets**. Shipped early (Phase 0 needs it). `→ src/features/config/` + thin `locations/ConfigScreen.tsx`
- [ ] **F12.2 — Preferences** (dry-run-first toggle, defaults).
- [ ] **F12.3 — Roles/permissions awareness** (role-filtered scopes).

---

## Open architectural decisions (decide before the relevant phase)

**Resolved — Auth (Phase 0):** Strata authenticates to the CMA via **app identity**
(`sdk.cma`), scoped to the installed space. No token is entered or stored (Contentful
installation params aren't a secret vault). Consequence: **single-space only** — enumerating
other spaces/environments and cross-space "where is this used" needs a broader credential
held in a secure backend, so it's **deferred and folds into open decision #1** below.

1. **Durable execution & undo** — *gates F1.2 / F1.4, F8.4.* Contentful apps are client-side iframes. Options: **(a) client-only** — jobs run in-browser, progress lost on tab close, snapshots stored as CMA entries; **(b) companion backend** service for durable jobs / snapshots / scheduling / notify-on-finish. The wireframes promise (b)-like behavior (*"safe to close — runs server-side, notifies on finish"*). **Flagged, not decided.**
2. **Agent provider / hosting** — *F9.* Claude via Anthropic API or Vercel AI Gateway; where the key lives (backend vs. app config).
3. **Snapshot storage & limits** — *F1.4.* What a "snapshot" captures (entry versions vs. full payloads) and retention / undo-window length.
4. **CMA rate-limit & scale** — *F0.1 / F0.2.* Indexing large spaces (1,000s of entries) within CMA limits; incremental vs. full re-index.

---

## PRD template (applied to every feature after review)

```
### F<phase>.<n> — <Title>   [ ]
**Summary:** one–two lines.
**Problem / why:** the user pain this removes.
**User stories:** As a <role>, I want <capability> so that <outcome>. (1–3)
**Scope:** in ✓ … / out ✗ …
**Plugs into:** existing seam (file path) it replaces/extends, or new module to add.
**Depends on:** other F-IDs.
**Acceptance criteria:** [ ] checklist, testable.
**Edge cases / risks:** …
**Dry-run / destructive:** N/A, or the preview + snapshot behavior required.
```

---

## Sample PRDs (depth reference)

### F0.3 — Command Engine   [ ]
**Summary:** A typed registry where every Strata action is defined once and executed through one path; all surfaces (palette, console, runbooks, agent, sidebar) are front-ends to it.
**Problem / why:** Today `commandRegistry.ts` returns canned rows with no execution. Without one command layer, each surface would re-implement actions and dry-run/undo/history would be inconsistent.
**User stories:** As a dev, I want the same command available from the palette, console, and a runbook so I learn it once. As a maintainer, I want to add a command in one place and have it appear everywhere.
**Scope:** in ✓ command def type (`id, title, mode, params schema, dryRun(), execute(), destructive, resultType`), a registry, a runner that routes dry-run vs execute, result typing. out ✗ the actual CMA mutations (per-command, later phases), UI (exists in shell).
**Plugs into:** replaces `src/shell/commandRegistry.ts`; consumed by `Palette.tsx`, future Console/Runbooks/Agent; uses F0.4 scope.
**Depends on:** F0.1 (data), F0.4 (scope).
**Acceptance criteria:**
- [ ] command def type + registry compile-checked
- [ ] `run(cmd, args, {dryRun})` returns a typed result or a dry-run plan
- [ ] destructive commands refuse to `execute()` without a prior dry-run token
- [ ] palette selecting a command invokes the engine (no more "not built yet" toast for wired commands)
- [ ] at least one real read command end-to-end (e.g. "list entries referencing this")

**Edge cases / risks:** partial failures mid-batch; permission/role errors; command versioning as schema evolves.
**Dry-run / destructive:** engine is the enforcement point — `destructive: true` ⇒ `dryRun()` required before `execute()`, producing the F1.1 preview.

### F4.1 — Reference graph rendering   [ ]
**Summary:** An interactive reference graph of the space (or a scoped subset), replacing the "Graph — coming soon" placeholder.
**Problem / why:** Blast-radius ("what links to this?", orphans, cycles) is the app's signature value and can't be seen in Contentful natively.
**User stories:** As a dev, I want to see everything linking to an asset before I delete it. As a dev, I want to filter to orphaned entries and act on them.
**Scope:** in ✓ canvas render (pan/zoom/fit), depth control, filter/focus, node/edge styling, selection. out ✗ graph *data* (F0.2 indexer), bulk actions (F4.5).
**Plugs into:** Graph view in `viewRegistry.tsx` (replaces `StubView`); selection → `shellContext` selection slot (F4.2); consumes F0.2.
**Depends on:** F0.2 (indexer), F0.4 (scope), F4.2 (inspector).
**Acceptance criteria:**
- [ ] renders ≥1,000 nodes without locking the UI
- [ ] fit/zoom/depth controls work
- [ ] focusing a node shows depth-N neighborhood
- [ ] scoped entry from escalation auto-focuses that node
- [ ] selecting a node opens the context panel

**Edge cases / risks:** very large/dense graphs (virtualize or cap depth); disconnected components; layout performance; graph lib choice (e.g. Cytoscape / react-flow) + bundle size.
**Dry-run / destructive:** N/A (read-only view; mutations go through F4.5 → command engine).

---

## Next step

After you've reviewed and corrected this inventory offline, we expand each feature into a full PRD (using the template + samples as the depth bar), one feature/phase at a time — and split into per-phase files under `docs/roadmap/` if this file gets large.
