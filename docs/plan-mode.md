# Plan Mode — design sketch

> Status: **v1 BUILT (client-side), MERGED INTO RUNBOOKS.** A runbook is a saved plan; the plan is
> the runbook you're building — so there's **one rail tab (Runbooks)**, not a separate Plan view.
> `features/plan` (model/store/aggregate) + `shell/plan/PlanContext.tsx` (orchestration, incl.
> `saveAsRunbook`/`loadRunbook`) + a `◧ Plan` toggle in the command bar; the review/apply UI lives in
> `RunbooksView`. Staging is wired into `CommandFlow` (destructive commands show **Add to plan** in
> plan mode); apply re-dry-runs each step (strict drift), executes, returns one reverse undo, then
> serializes to a runbook. The old "save a history run into a runbook" was dropped (redundant with
> staging / replay-while-staging). Decisions locked: strict-on-drift · reads run live · one working
> plan · stop + keep-inverses + retry on partial failure. v2/v3 below open. **No parallel execution path.**

## Thesis fit / one-liner

**Terraform for content.** Stage several commands into one **plan**, review the *combined* diff,
**apply** as a single unit behind **one undo checkpoint**. Today each destructive command is its
own dry-run→execute→undo. Plan mode lifts that to a *set* of changes reviewed and applied together.

## Mental model

```
   stage            review              apply                 (undo)
  ───────▶   [ Plan: draft ]   ───▶   run steps in order   ───▶  revert all
  add cmds   combined preview        as ONE job (progress)      steps in REVERSE
  (no exec)  + conflicts/warnings    re-dry-run each step        (one checkpoint)
```

A **plan is a draft runbook + a combined preview + atomic apply**. A step *is* a `CommandInvocation`
(same serializable shape runbooks + history already use). That's the whole trick: we already have
the noun.

## Data model (reuses existing types)

```ts
// A step is an invocation (commandId + scope + selection + params) — same as a RunbookCell.
interface PlanStep {
  id: string;
  invocation: CommandInvocation;      // the source of truth
  title: string;                      // command title at stage time
  destructive: boolean;
  preview?: DryRunPlan;               // computed at stage time — for REVIEW only
  status: 'planned' | 'stale' | 'applied' | 'failed' | 'skipped';
  result?: { affected: number; message?: string };
}

interface Plan {
  id: string;
  name?: string;
  status: 'draft' | 'applying' | 'applied' | 'partial' | 'discarded';
  steps: PlanStep[];
  createdAt: number;
}
```

Persist in the same localStorage bucket as runbooks. In fact: **a plan can serialize to a runbook**
on apply (so "what I did" is replayable) — one more reason to build runbooks-first (done).

## Lifecycle

### 1. Stage (add a command without executing)
When **plan mode is on**, a command's primary action becomes **“Add to plan”** instead of
“Execute”. Staging = run its `dryRun(def, ctx)` (which we already do for the preview) and append a
`PlanStep` carrying the **invocation** + the stage-time `DryRunPlan` for display.

- Only **mutating** commands stage (publish/unpublish/bulk/…). **Reads run live** (they’re safe and
  they *inform* the plan — e.g. `refs e1` to decide what to add). **Navigation** can’t be staged.
- Sources that can stage: palette, CLI, graph selection — all already produce invocations.

### 2. Review (the combined diff)
The Plan view shows the change-set as a whole, not step-by-step modals:

```
◧ Plan — 3 changes · 14 entries affected · 1 conflict            [Apply ▸]  [Discard]
─────────────────────────────────────────────────────────────────────────────────
1. Unpublish selection        12 entries        ⚠ references will break
2. Publish “Fall Launch”       1 entry
3. Unpublish “Fall Launch”     1 entry           ⚠ conflicts with step 2 (same target)
─────────────────────────────────────────────────────────────────────────────────
By entry:  ▸ Home (unpublish)  ▸ Fall Launch (publish → unpublish = net unpublish)  …
```

- **Aggregate**: total affected, deduped warnings, per-entity net effect.
- **Conflict detection**: same target id acted on by >1 step → flag; show the net/last-wins effect.
- Steps are reorderable / removable before apply.

### 3. Apply (atomic-ish, one job)
Apply runs the steps **in order as one `jobs.start(...)`** (reuse JobsContext → progress/abort):

```ts
jobs.start({
  label: `Apply plan (${steps.length} steps)`,
  total: totalAffected,
  run: async (report, signal) => {
    const inverses: Array<() => Promise<void>> = [];
    for (const step of steps) {
      if (signal.aborted) break;
      const def = getCommand(step.invocation.commandId)!;
      const ctx = ctxFrom(step.invocation);           // rebuild ctx from invocation
      const fresh = await dryRun(def, ctx);            // ← RE-DRY-RUN against live state
      if (divergesFrom(step.preview, fresh)) { markStale(step); if (strict) throw …; }
      const res = await execute(def, ctx, { plan: fresh, onProgress: … });
      if (res.undo) inverses.unshift(res.undo);        // collect inverse, reverse order
      recordRun('execute', …, step.invocation);
    }
    // ONE undo for the whole plan = run collected inverses (already reverse-ordered)
    return { undo: async () => { for (const inv of inverses) await inv(); } };
  },
});
```

- **Single undo checkpoint**: the job’s `undo` reverts *every applied step in reverse order* — one
  click rolls back the whole plan (the pill already gives us the timed-undo UI).
- **On failure mid-apply**: stop (default), keep the successful steps’ inverses so Undo rolls back the
  partial apply; mark the plan `partial`; offer Retry-from-failed. (Policy toggle: continue-and-report.)

### 4. The hard part — staleness (this is the real design decision)

Stage-time previews are computed against the space *as it was when staged*. Between stage and
apply, two things can invalidate a step:
- **External drift** — someone edited the space.
- **Intra-plan dependency** — step 2’s stage-time preview didn’t account for step 1’s effect.

**Decision: the invocation is the source of truth; previews are advisory; targets are recomputed at
apply.** At apply we **re-`dryRun` each step in sequence against the now-current state** (so step 2
sees step 1’s effect), then execute the *fresh* plan. If the fresh preview **materially diverges**
from what was reviewed → **`strict` (default): abort + mark stale → re-review**; **`lenient`: apply
the fresh targets + note the delta.** This preserves the core safety guarantee — we never execute a
stale token blindly — and makes apply-order dependencies correct by construction.

## UI surfaces

- **Plan mode toggle + indicator** — a mode chip like the scope chip: `◧ Plan · 3` in the command
  bar. Toggled globally; while on, mutating commands stage.
- **Plan view** (rail) — reuse/extend RunbooksView, or a sibling: the draft plan, combined diff,
  Apply/Discard, per-step remove/reorder.
- **Palette / CommandFlow** — when plan mode is on, the preview’s primary button is **“Add to plan
  ⏎”** instead of “Execute”; a small “+N in plan” affordance.
- **CLI verbs** — `plan` (enter mode), `plan show`, `plan apply`, `plan discard`, `plan rm <n>`.
  While in plan mode, `entry unpublish e1` stages instead of executes (Terraform-style accrual).
  `plan apply` runs the whole thing.

## Reuse map (no parallel path)

| Plan-mode piece            | Built on (existing)                                  |
|----------------------------|------------------------------------------------------|
| A step                     | `CommandInvocation` / `RunbookCell`                  |
| Stage a command            | `dryRun(def, ctx)` (already the preview path)        |
| Review preview             | `DryRunPlan.{summary,affected,warnings,targets}`     |
| Apply                      | `jobs.start` loop over `execute(def, ctx, {plan})`   |
| Single undo                | compose each command’s `result.undo` in reverse      |
| Persistence / replay       | runbooks store (a plan ⇒ a runbook on apply)         |
| History                    | `recordRun` per step + a plan-level record           |
| CLI staging                | `resolveLine` → invocation → (stage vs execute)      |

Everything is the same engine; plan mode is a **staging + aggregation + atomic-apply layer** on top.

## Walkthrough

1. `◧ Plan` on. In the graph, select 12 orphaned entries → **Add to plan** (step 1: unpublish 12).
2. Sidebar on “Fall Launch” → palette `publish` → **Add to plan** (step 2).
3. Change your mind → CLI `entry unpublish Fall-Launch` → **Add to plan** (step 3). Review flags
   steps 2+3 conflict on the same entry (net: unpublished).
4. **Apply** → one job, progress across 13 affected; each step re-dry-run’d live; recorded to history;
   plan saved as a runbook “applied 2026-07-12”.
5. Regret → **Undo plan** in the pill → all 3 steps revert in reverse order.

## Open decisions

1. **Strict vs lenient on drift** — default strict (abort + re-review). Agree?
2. **Reads in a plan?** Proposed: no — reads run live and *inform* staging. (Keeps the plan purely a
   change-set.)
3. **Conflict policy** — v1: detect + warn + last-wins on apply. Auto-resolve/reorder later.
4. **One global plan** vs named/multiple drafts — v1: one active draft (simplest); multiples later
   (they’re just runbooks).
5. **Partial-failure default** — stop + keep-inverses + Retry-from-failed (proposed) vs continue.

## Phasing

- **v1 (client, minimal):** global plan-mode toggle · Add-to-plan from palette/graph · Plan view
  with list + combined counts/warnings · Apply-as-one-job with re-dry-run + single reverse undo ·
  serialize applied plan → runbook.
- **v2:** per-entity net-effect diff · conflict detection · reorder · CLI `plan …` verbs · strict/lenient.
- **v3 (backend):** durable plans, scheduled apply, notify-on-finish, shareable plan links (`docs/VISION.md`).
