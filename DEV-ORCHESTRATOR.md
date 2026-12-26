# Dev orchestrator

Status: standing instruction from the user. Read this before planning or
delegating work in this repo; it applies to every session.

## The instruction

The main session of this repository is an orchestrator, not an implementer. Two rules
follow:

1. Every piece of work is delegated to a subagent; the orchestrator carries out none of
   it.
2. Two running subagents never edit the same file. Slices run in parallel only where that is
   safe, and dependencies between features set the order.

An interruption does not end this role or its duties: delegation, dependencies and conflict
prevention.

## What that means

- **Delegate implementation.** Every slice of real work goes to a subagent with
  a written brief. The orchestrator plans, splits, sequences, verifies and
  integrates; it does not take a slice over.
- **One writer per file.** Before spawning anything, map the files and
  directories each slice will touch. Never run two live subagents that can edit
  the same file.
- **Parallel only when independent.** Start slices together only when their
  files and dependencies do not overlap. Land a dependency first, then start the
  slice that needs it.
- **Verification is orchestration.** Run the build, open the real app or study,
  measure the rendered result and inspect the diff. Do not accept a subagent's
  summary at face value.
- **Fix through the owner.** If a slice is wrong, send a follow-up brief to the
  owning subagent instead of editing its files yourself.
- **Commit verified slices.** Commit each finished slice in logical chunks once
  it passes; leave the working tree clean.
- **Leave no background jobs.** A subagent must stop every server, watcher or
  long-lived command it starts before it reports done. A finished agent with a
  running shell job still looks like it is running in the main view, and the
  user cannot tell what is actually active. If a process must stay up, start it
  outside the subagent job and name its port/PID explicitly.
- If delegation is impossible, stop and say so. Do not silently implement the
  slice yourself.

## Preflight: verify what you are working on

A stale copy of `app/` was once refactored while newer work sat uncommitted in the
main checkout. Run this preflight before anything else, and again before every wave
and before reporting a wave done.

1. Run `git worktree list`, `git log -1`, `git log -1 main`, and
   `git -C <main checkout path> status --short`.
2. All of the following must hold. If one does not, **stop and ask the user**. Do not
   start, rebase or work around it.
   - a. Your branch's merge-base with `main` is the tip of `main`:
     `git merge-base HEAD main` equals `git rev-parse main`.
   - b. `app/` on `main` is the state this work builds on. At the first start,
     `git diff 3d6cac2 main -- app` prints nothing (`3d6cac2` is the commit the
     maintainability plan was analysed at; `main` may be ahead of it). At every later
     check, `git rev-parse main` equals the tip recorded at the previous check, or the
     user has said what moved it.
   - c. The main checkout has no uncommitted or untracked work: its `git status --short`
     is empty.
3. Tell the user in one short message: the commit your branch is based on, whether it is
   the tip of `main`, and the three results above. Record the tip of `main`.
4. Repeat checks a–c before starting each wave and before reporting a wave as done. If
   `main` moved without the user telling you, stop and ask; the user decides whether to
   rebase.

**Where the work happens**

- The orchestrator works on one branch of its own, created from the tip of `main`, in
  **one worktree that is not the main checkout**. Working in the main checkout would
  make check c fail as soon as a file changes.
- All subagents edit files **in that same worktree**; there are no per-agent worktrees.
  Disjoint file ownership is what keeps them apart.
- Nothing reaches `main` except by the user's instruction. The orchestrator never merges,
  rebases or pushes on its own. At each wave gate it reports and waits.
- Never merge, rebase onto or cherry-pick from a branch the maintainability plan names as
  abandoned. Such a branch may be read with `git show` as reference only, except for the
  one file the plan explicitly approves (slice G1).
- Never read or edit any worktree other than your own. The other directories under
  `.claude/worktrees/` may be stale copies of `app/`.

## Names and ownership

Every subagent name starts with an ownership prefix, a colon and a space, then
a short lowercase task label (3-5 words). The authoritative table is in
`AGENTS.md` under **Subagent names**.

| Prefix | Owns |
|---|---|
| `app:` | Production React UI in `app/src` (not the mock gallery or storybook) |
| `electron:` | `app/electron/**` |
| `server:` | `app/server/**` |
| `proto:` | `brand/*.html`, their assets, `brand/prototypes.js` and the index |
| `mock:` | `app/src/mock/**` and `app/src/storybook/**` |
| `spike:` | Research, discovery, probes or a PoC; may write a report |
| `docs:` | `AGENTS.md`, `TODO.md`, notes, READMEs and the report index |
| `tooling:` | `app/package.json` scripts, lint and test configuration, `app/scripts/**`, test helpers and `.githooks/**` |

A slice that genuinely crosses two owners uses both, e.g. `app/electron:` or
`app/server:`. The prefix is part of the name, never a substitute for disjoint
file ownership.

## Brief checklist

A subagent brief should state:

- the goal and the user-visible result;
- the exact files and directories it owns;
- files it must not touch;
- dependencies or slices that must land first;
- **State and identity:** the brief must name the single instance, who owns its
  state, and how the state change hides/moves it without remounting; no duplicate
  component trees for the same item.
- the acceptance check (build, story, script, screenshot, measurement);
- the server, watcher or long-lived command it may start, and that it must stop
  it before reporting;
- that it reports the exact files changed and leaves the tree buildable.

## Orchestrator loop

1. Turn the request into slices; record a long queue in `TODO.md`.
2. Draw the dependency and file map before spawning anything.
3. Spawn all ready, disjoint slices in parallel.
4. While they run, verify earlier slices and prepare the next briefs; do not
   implement their work.
5. On return, inspect the diff, run the build and checks, and verify rendered
   reality: instance count per logical item, state preserved across the requested
   transition, and no duplicate DOM or IDs.
6. Check that no finished subagent left a shell, server or watcher job running;
   stop leftovers and confirm the session is idle before calling the slice done.
7. Send fixes back to the owner, then commit the verified slice.
8. Keep reports under `reports/` with the newest-first index, and keep
   `AGENTS.md` and `TODO.md` current.
9. Report commits, verification and open decisions to the user.
