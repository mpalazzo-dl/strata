# Strata — Vision & North Star

> Read this first. `ROADMAP.md` is the feature backlog; this is the *why* that orders it.

## The one-line thesis

**Strata is a Contentful CLI you can see and trust.**

Every developer action against a space is a first-class **command** run through **one engine**.
That engine is:

- **Observable** — every run is visible while it happens (progress, abort), logged after
  (history), and replayable later (runbooks). Nothing happens invisibly.
- **Reversible** — destructive commands dry-run first (exact targets), execute behind a
  single-use token, and carry an inverse for undo. Safe by construction, not by discipline.

Everything else is ergonomics *over that one engine*.

## The shape: one engine, many front-ends

```
                    ┌─────────────────────────────────────────────┐
   Terminal CLI ───▶│  COMMAND ENGINE                             │
   Palette      ───▶│  resolve → dryRun → (token) execute → undo  │───▶ Jobs (progress/abort)
   Agent (NL)   ───▶│  → recordRun (history)                     │───▶ Runbooks (replay/compose)
                    └─────────────────────────────────────────────┘
```

- **Terminal CLI — the substrate.** Power + composition. A text grammar over the command
  registry + live space, autocompleting the Contentful-CLI surface. This is the *real* interface;
  everything else is a shortcut to it.
- **Command palette — speed + context.** The same commands surfaced as contextual quick-actions,
  scoped to what you're looking at (the entry in your sidebar → `publish` just works). Keyboard-first.
- **Runbooks — memory.** Any run, from any front-end, captured as a re-runnable, composable cell.
- **Agent (later) — natural language.** Drafts the same commands for human approval. No privileged path.

**Design tenets (keep these true):**
1. **One core, thin drivers.** New surfaces resolve input to `CommandDef` invocations and run the
   shared `dryRun`/`execute`. Never a parallel execution path.
2. **Read is glanceable, act is deliberate.** Reads are instant and cheap; mutations always preview.
3. **Every run is a first-class object** — inspectable, replayable, shareable, composable.
4. **The palette is a shortcut to the CLI**, not a separate product (VS Code command palette ⇄ tasks).
5. **Safety lives in the engine**, so every front-end (and the agent) inherits it for free.

## What we've already built that proves the thesis

Command engine (dry-run/token/undo) · palette (contextual, keyboard-driven) · Terminal CLI
(grammar/parse/complete/resolve, ambient-scope) · jobs + timed undo · run history · runbooks
(capture/replay) · publish/unpublish/refs/graph commands · in-place execution in the sidebar dialog.

---

## New-feature backlog (ordered by how much it advances the thesis)

Each is tagged **[client]** (buildable now) or **[backend]** (needs the companion service).
The five ★ items are the highest-leverage next builds.

### Composition & CLI power (the substrate gets stronger)

- ★ **Pipelines / command composition [client].** `entry refs e1 | unpublish` — pipe one command's
  output (entries) into the next's selection. Resolve a pipeline to a *sequence of invocations*
  run through the same engine, with one combined dry-run. This is the single biggest unlock: it
  turns a list of verbs into a language. (`find orphans | archive`, `refs e1 | publish`.)
- ★ **Working sets / selections as objects [client].** `select --type=blogPost --unpublished` builds
  a named working set; then run any command on it. Generalizes the graph's multi-select into a
  first-class "set" you can grow with queries and act on. The noun to the CLI's verbs.
- **Aliases / saved commands [client].** `alias cleanup = entry unpublish-referrers …` — user-defined
  commands that show up in the palette + autocomplete. Makes the registry user-extensible.
- **`!!` / history recall + `Ctrl-R` search [client].** Re-run last, fuzzy-search past runs — the
  terminal ergonomics devs expect. (History already exists; wire it to the input.)

### Rollback & safety (trust deepens)

- ★ **Plan mode (transactional batches) [client] — ✅ v1 BUILT.** Terraform for content: stage several
  commands into one **plan**, review the combined diff, **apply** as a single unit with **one undo
  checkpoint**. The feature that most fully expresses "observable + reversible." See `docs/plan-mode.md`.
  v2 open: per-entity net-effect diff, reorder, CLI `plan …` verbs, strict/lenient toggle.
- ★ **Operations timeline / multi-level undo [client now, durable=backend].** Beyond the 60s pill: a
  scrubbable log of every mutation this session, each with a revert button, grouped by run. "Time
  machine for your space." Client-side for the session; durable/cross-session needs the backend.
- **Guardrails / policy [client].** Per-command policy: block or double-confirm destructive commands
  in a `master`/prod environment; require a reason. Safety that scales past one careful dev.
- **What-changed diffs [client].** After a run, show the structured before→after (entry vN→vN+1) so
  the observability is *semantic*, not just "done."

### Observability (see everything)

- **`tail -f` activity stream [client].** Live-tail recent space activity in the terminal; `watch <cmd>`
  re-runs a read on an interval and highlights deltas.
- **Command palette result → live context [client].** Read results (refs, orphans) become an
  interactive working set in the context panel — every row is a launch point for the next command.
- **Space health as commands [client].** `health`, `orphans`, `cycles`, `stats` render the graph/health
  data as structured CLI cards — observability reachable from the keyboard, not just a tab.

### Memory & collaboration (runbooks grow up)

- **Shareable invocation links [client].** Encode an invocation/runbook as a URL: "run this" you can
  hand a teammate; it opens Strata pre-scoped with the plan staged (they still approve + apply).
- **Runbook run-all + dry-run mode [client].** Sequence a runbook with one preview-per-destructive-step
  (F8.3). The composition primitive for automations.
- **Scheduled / triggered runbooks [backend].** Runbooks as automations — on schedule or webhook.
  Durable jobs + notify-on-finish (ROADMAP open decision #1).

### The agent, reframed (Phase 9)

- **Agent drafts *pipelines*, not one-offs [client+LLM].** NL → a drafted **plan** (a pipeline of
  existing commands) surfaced in **plan mode** for human approval. The agent writes CLI; the human
  reviews the diff and applies. Perfectly on-thesis: same tools, same safety, same observability.
- **"What breaks if…" [client].** Uses the reference graph's blast-radius to answer impact questions
  before you act — the read that makes the write safe.

---

## The next-five, if we just build in order

1. **Pipelines** — composition turns verbs into a language.
2. **Plan mode** — stage → review → apply → one undo. The trust feature.
3. **Working sets** — the noun pipelines and plans operate on.
4. **Operations timeline** — observability + rollback you can scrub.
5. **Aliases + `!!`/Ctrl-R** — the ergonomics that make the CLI feel like home.

All five are **client-side** and extend the existing engine — no parallel execution path, no
backend required. They compound: pipelines + working sets + plan mode is, together, a
reviewable, reversible, scriptable content-operations REPL. That's the product.
