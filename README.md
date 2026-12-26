# Skein — subagent UI prototype

> Throwaway spike. No board, no goals, no tasks, no orchestrator.
> One question only: **how do you show a person an interactive Claude Code session when
> its work fans out into subagents?**

Status: v2 sessions, v3 Electron, draft sessions, prompt queue, floating composer, URL state, palette, session hotkeys, mock gallery, storybook, unit and Playwright test suites in `app/`; a GitHub workflow runs both suites. See `notes/FINDINGS.md`, `notes/QUEUE-NOTES.md`, and `notes/COSTS.md`.

---

## 1. What this is

A minimal Electron wrapper around the user's local `claude` CLI, built to play with
**transcript UX for one interactive session and its subagent tree**.

Deliberately narrow. If a feature doesn't help answer the question in §2, it is out of
scope.

---

## 2. The problem

A Claude Code session is a linear transcript. Subagents make it a **tree** — and every
tree-rendering approach punishes you somewhere.

The current status quo (inline, indented) degrades predictably:

- One Explore agent running 30 tool calls is a wall of noise you scroll past.
- Two subagents streaming at once produce interleaved text that is literally unreadable.
- Three levels deep, indentation runs out of horizontal space.
- A subagent asking for permission is invisible until you expand it.
- The handoff — subagent finishes, parent summarises — is the most important part and it's
  buried.

---

## 3. Questions this prototype should answer

Ranked. Answer the first three and the spike succeeded.

| # | Question |
|---|---|
| 1 | **Default depth.** When a subagent runs, how much should you see without asking? Collapsed summary? Last tool only? Nothing but a status dot? |
| 2 | **Concurrency.** When two subagents are live simultaneously, what does that look like — lanes, tabs, a single interleaved stream with rails, or "only one visible at a time"? |
| 3 | **Attention.** How does a subagent's permission request reach you, together with enough context to decide? *(Phase 2 — needs the MCP permission server. Phase 1 can only test the main thread.)* |
| 4 | **Delegation moment.** How do you render the *fork* — the parent calling `Task`? It's the most important event in the session and currently it's one bullet among many. |
| 5 | **Depth beyond 2.** Indentation doesn't scale. What replaces it — breadcrumb, minimap, breadcrumb + focus mode? |
| 6 | **Audit vs. summary.** Subagents return a summary. Do you show the work, the summary, or both, and how do you switch? |

---

## 4. Design directions to try

Pick **two**, build them behind a toggle, and compare on the same recorded session.
Don't build all five — that's how a spike becomes a product.

**A. Nested threads.** Inline collapsible blocks. Colour rail per depth, indentation only
for the header. Cheapest to build, closest to what exists.

**B. Parallel lanes.** Each active agent gets a vertical lane on a shared time axis. Best
for concurrency, worst for long text — lanes get narrow.

**C. Linear transcript + crew rail.** Main thread stays a single readable column; subagents
live in a side rail as cards you expand into a focused overlay. Keeps the primary read
clean at the cost of split attention.

**D. Focus / breadcrumb.** One agent visible at a time, with a persistent breadcrumb like
`main › explore-auth › grep-calls`. Best for depth, loses the sense of simultaneity.

**E. Outline + transcript.** A structural tree pane (like a document outline) next to the
transcript; clicking a node scrolls/solos it. Cheap, scales to any depth, feels like a
debugger.

C and E compose well. B is the most interesting and the riskiest.

---

## 5. Technical baseline

Reference: `notes/FINDINGS.md` §4 for the message types and subagent tagging, and `app/README.md`,
"Opening a session, and the first message", for the spawn flags. Don't duplicate it here — it will drift.

The short version:

```
claude -p --input-format stream-json --output-format stream-json --verbose \
  --include-partial-messages --permission-mode default --session-id <uuid>
```

- stdout = JSONL events; stdin stays open for turns
- subagent messages carry `parent_tool_use_id`; on-disk sidechains carry `isSidechain`
- `--verbose` is required or subagent events are lossy
- permissions: **Phase 1** wires the modal to `control_request` (`can_use_tool`) — the
  simplest thing that works for the main thread. **Phase 2** replaces it with the MCP
  permission server so subagent prompts reach the UI too. See §6.

Stack: Electron + Vite + React, `zustand` for the event store, `shiki` for code,
`@tanstack/react-virtual` for the transcript. Nothing else.

**Auth:** use the user's existing local login. Delete `ANTHROPIC_API_KEY` and friends from
the child env before spawning, or the prototype silently bills at API rates.

---

## 6. Plan

### Phase 1 — capture, replay, UI

Capture-first is the most important instruction in this document.

1. **Headless capture.** A 50-line script that spawns `claude`, pipes the JSONL to
   `fixtures/session-<n>.jsonl`, and exits. No UI.
2. **Replay mode.** The app loads a fixture and drives the same event pipeline as live.
3. **UI.** Built against fixtures.

Why: real subagent sessions are slow and cost tokens. With a capture/replay harness you
iterate the UI at 100× speed, and every design direction in §4 is tested against *the same
session* rather than a different one each time. It's also the only way to compare two
designs honestly.

Capture **three** fixtures before touching the UI:

- a simple session (no subagents) — baseline
- a session with one subagent, 3+ levels deep
- a session with **two subagents running concurrently**

That third one is the hard case and the reason for the prototype. Getting it may take a
few tries with the prompt ("explore these three unrelated areas of the codebase in
parallel").

### Phase 2 — permissions at depth

The MCP permission server, so a subagent's prompt actually reaches you.

- ~60-line stdio MCP server, proxying to a loopback endpoint in the app
- `--permission-prompt-tool mcp__permissions__request_approval`
- timeout → deny; deny-all on quit; exact-match cache so a loop of `git log` doesn't
  produce twenty modals
- this replaces the Phase 1 `control_request` path, it doesn't run alongside it

The plumbing is an afternoon. **The modal is the work**: what do you show when the request
comes from `explore-auth › grep-calls`, three levels down, and the user has no idea what
that branch is doing? That's the design question, and it's the one Phase 1 can't reach.

Without this, Q3 is half-answered — and half-answered attention routing is exactly what
makes a subagent UI feel broken.

### Phase 3 — compare and conclude

Put the two design directions side by side on the same fixtures, answer §3, and write down
the verdict. Then delete the folder.

---

## 7. Non-goals

Explicitly out. Adding any of these means the spike has lost its point.

- SQLite, or any persistence beyond fixture files
- Board, goals, tasks, dependencies, rounds
- Orchestrator, scheduling, worktrees, concurrency caps
- Resume, session browser, history
- Diff view, editor, file tree, terminal
- Packaging, installer, auto-update, code signing
- Multi-project, multi-window
- Codex or any second provider

> **Not deferred:** the MCP permission server. It's Phase 2 — see §6 — because attention
> routing is a *subagent* UI problem, and the main-thread-only version only tests half of it.

---

## 8. Success criteria

You loaded a recorded session with two concurrent subagents and can answer, **without
expanding everything**:

- who is doing what right now
- which one needs you, and why *(fully testable only in Phase 2)*
- what each already returned to the parent
- where in the tree you are

If you can do that, the direction is decided and this folder can be deleted.

---

## 9. Timebox

**3–5 days for Phase 1**, +1–2 days for Phase 2 (MCP server plus the depth-context modal).
One day capture + replay, two days on two design directions, one day of honest comparison.
If Phase 1 isn't answering §3 by then, the question was wrong, not the UI.

---

## 10. Pointers

- `notes/FINDINGS.md` §4 — message types, task lifecycle, subagent structure, on-disk store
- `app/README.md`, "Opening a session, and the first message" and "Ending a process" — the
  Claude Code process
- `app/README.md`, "Disk import" and "Transcript" — how the log on disk and the live events become
  one transcript
- `app/README.md` — how to run the app, what it does, its checks and tests
- `AGENTS.md` — the rules for working in this repository
