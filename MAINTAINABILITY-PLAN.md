# Maintainability plan

**Analysed commit: `3d6cac29ed8472edd946faa67f59690240a8a383`** (`3d6cac2`, 2026-12-13 19:35 +0100,
tip of `main` when this was written, main checkout clean).

Status: written 2026-12-13 from a source-reading audit of that commit. Decisions 1–38 were
answered by the user on 2026-12-13. Decision 39 (a process starts on the first message, not on
opening a session) and decision 40 (effort before the first message) were added and answered
the same day. Waves 0 to 6 are built on the branch `claude/maintainability-refactor-orchestrate-23bfe3`
and were merged into `main` on 2026-12-19 on the user's word (decision 49). The text below
is the plan as written on 2026-12-13 and extended by each gate; the decisions table and the wave
sections say what was changed since. Nothing was rendered for the audit,
so every size and colour quoted in the plan text is the value **in code**, not a measurement.

This plan is addressed to the orchestrator session described in `DEV-ORCHESTRATOR.md`: you
plan, brief, verify and commit; subagents implement every slice. Read `AGENTS.md` and
`DEV-ORCHESTRATOR.md` first; they are authoritative.

Line numbers in this plan are positions at `3d6cac2`. They are premises, not facts about your
tree: every brief tells its subagent to re-locate the code before changing it.

## Goal

Every UI concept has one implementation, so a change lands everywhere at once. Behaviour and
appearance stay as they are, except where a decision below says otherwise or a slice is marked
**visible**.

## Step 0 — verify what you are working on (before anything else, and before every wave)

A previous run of this job refactored a week-old copy of `app/` while newer work sat
uncommitted in the main checkout. Do not repeat that.

1. Run `git worktree list`, `git log -1`, `git log -1 main`, and
   `git -C <main checkout path> status --short`.
2. All of the following must hold. If one does not, **stop and ask the user**; do not start,
   rebase or work around it.
   - a. Your branch's merge-base with `main` is the tip of `main`:
     `git merge-base HEAD main` equals `git rev-parse main`.
   - b. `app/` on `main` is the state this work builds on.
     At the first start: `git diff 3d6cac2 main -- app` prints nothing. (`main` itself may be
     ahead of `3d6cac2`, for example by the commit that adds this plan.)
     At every later check: `git rev-parse main` equals the tip you recorded at the previous
     check, or the user has told you what moved it (for example a merge of this branch).
   - c. The main checkout has no uncommitted or untracked work: its `git status --short` is
     empty.
3. Tell the user in one short message: the commit your branch is based on, whether it is the
   tip of `main`, and the three results above. Record the tip of `main`.
4. Repeat checks a–c **before starting each wave and before reporting a wave as done**. If
   `main` moved without the user telling you, stop and ask; the user decides whether to rebase.

Where the work happens:

- The orchestrator works on one branch of its own, created from the tip of `main`, in **one
  worktree that is not the main checkout**. Working in the main checkout would make check c
  fail as soon as a file changes.
- All subagents edit files **in that same worktree**; there are no per-agent worktrees.
  Disjoint file ownership is what keeps them apart.
- Nothing reaches `main` except by the user's instruction. The orchestrator never merges,
  rebases or pushes on its own. At each wave gate it reports and waits.
- The branches `claude/maintainability-refactor-orchestrate-12fe5f`,
  an abandoned agent branch and `claude/maintainability-analysis-b1cf52` are
  **abandoned**. Never merge, rebase onto or cherry-pick from them. They may be read with
  `git show` as reference. The one approved exception is the single file in slice G1.
- Never read or edit any worktree other than your own. The other directories under
  `.claude/worktrees/` are stale copies of `app/`.

Slices that run in parallel share one tree. That has consequences:

- A slice sees its siblings' half-done edits. `npm run check` and the baseline are therefore
  judged for a **group**: when every running slice of the group has reported, the orchestrator
  runs the checks once on the combined tree.
- A baseline difference is attributed through the slices' expected-difference lists. A
  difference no list explains is a defect; find its owner by the files involved.
- Commit each slice separately, by its owned files (`git add` with explicit paths), after the
  group passes.
- **No slice removes or renames an export, a prop or a class name that another lane uses in
  the same wave.** It leaves the old name in place and lists it for W4.1, or hands the change
  to the other lane.

## Slices at a glance

Type: **pure** = refactor with zero pixel difference against the baseline; **visible** = the
listed visible changes and nothing else; **none** = no UI.

| Slice | Subagent name | Model | Type | Why this model |
|---|---|---|---|---|
| W0.1 | `docs: rules and notes move` | Haiku 5.5 | none | File moves, link fixes, pasting rule text. |
| W0.2 | `tooling: check command` | Sonnet 5.5 | none | Config work with judgment on thresholds. |
| W0.3 | `spike: disk session fixture` | Sonnet 5.5 | none | Reverse-engineers the on-disk session format. |
| W0.4 | `tooling: visual baseline script` | Sonnet 5.5 | none | Browser automation and pixel diff. |
| W0.7 | `app/server: attach on first send` | Opus 5.5 | visible | Changes when a process starts; consent, send and resume paths on client and server. |
| G1 | `proto: status study page` | Sonnet 5.5 | none | One file copy plus a small amendment block. |
| G2 | `proto: visual unification study` | Opus 5.5 | none | The user decides from this page; design judgment across ten concepts. |
| G3 | `proto: composer ring move` | Sonnet 5.5 | none | One small interactive prototype. |
| W0.5 | `mock: stories by lane` | Sonnet 5.5 | pure | 6,165-line file; too error-prone for Haiku. |
| W0.6 | `app: stylesheet split` | Sonnet 5.5 | pure | Mechanical, with a byte-level acceptance check. |
| W1.1 | `app: status module` | Sonnet 5.5 | none | Small, fully specified by the table in this plan. |
| W1.2 | `app: overlay primitives` | Opus 5.5 | none | Focus, dismissal, placement and Escape order; all overlays build on it. |
| W1.3 | `app: disclosure and icons` | Sonnet 5.5 | none | Extraction of existing logic into new files. |
| W1.4 | `app: follow and picker hooks` | Opus 5.5 | none | Modifier-hold state machines and scroll timing are subtle. |
| W1.5 | `app/server: shared contract` | Sonnet 5.5 | none | Mechanical consolidation across client and server. |
| W1.6 | `app: design tokens file` | Sonnet 5.5 | pure | Names and current values only. |
| W1.7 | `app: extract app states` | Sonnet 5.5 | pure | Small extraction from `App.tsx`. |
| W1.8 | `mock: shared harness and fixtures` | Opus 5.5 | none | The network guard decides whether a mock can spawn a paid CLI run. |
| W1.9 | `mock: scenarios on real components` | Sonnet 5.5 | visible | Conversion onto the harness, pinned by four UI tests. |
| W1.10 | `app/mock: replay as scenario` | Sonnet 5.5 | pure | File moves and deletions with consumer checks. |
| W2.1 | `app/mock: one session header` | Opus 5.5 | visible | Restructures a 1,411-line file with scroll, focus and keyboard logic. |
| W2.2 | `app/mock: draft shell state` | Opus 5.5 | visible | Removes 66 lines of draft branching from the central component. |
| W2.3 | `app/mock: composer split` | Opus 5.5 | visible | A 950-line function with fold timing and blur handling. |
| W2.4 | `app/mock: single context ring` | Opus 5.5 | visible | One persistent node across two layers; focus order and fold timing. |
| W2.5 | `app/mock: transcript blocks` | Opus 5.5 | visible | Splits a 1,738-line renderer; sticky, anchor and minimap coupling. |
| W2.6 | `app/mock: minimap on hooks` | Opus 5.5 | visible | Splits a 2,173-line file whose measurement depends on transcript DOM. |
| W2.7 | `app/mock: overlays on primitives` | Sonnet 5.5 | pure | Adoption of W1.2 in four files. |
| W2.8 | `app/mock: settings and controls` | Sonnet 5.5 | pure | Adoption plus two repeated-markup extractions. |
| W2.9 | `app/mock: rails on primitives` | Sonnet 5.5 | visible | Adoption in six small files. |
| W2.10 | `app: sessions and model split` | Opus 5.5 | none | 861-line store factory and 632-line model builder, behaviour-preserving, tests first. |
| W2.11 | `server: helpers and contract` | Sonnet 5.5 | none | Helper deduplication with existing tests as a net. |
| W2.12 | `mock: specimens on real classes` | Sonnet 5.5 | visible | Compares specimens with production. |
| W2.13 | `docs: notes after wave two` | Haiku 5.5 | none | Note edits from slice reports. |
| W2.14 | `app/mock: shell transcript wiring` | Sonnet 5.5 | visible | Passes three props that W2.5 exposes; small and specified. |
| W2.15 | `app/mock: offline screen` | Opus 5.5 | visible | Reconnect and connection state in the data lane; the offline states follow decisions 52 and 53. |
| W3.1 | `app: css order by lane` | Opus 5.5 | pure | One writer over the whole cascade; order-dependent overrides. |
| W3.2 | `app: shell and rails css` | Opus 5.5 | pure | The drawer and grid rules depend on load order. |
| W3.3 | `app: composer css` | Sonnet 5.5 | pure | Per-component merges, checked by the baseline. |
| W3.4 | `app: transcript and minimap css` | Sonnet 5.5 | pure | Per-component merges, checked by the baseline. |
| W3.5 | `app: overlays and controls css` | Sonnet 5.5 | pure | Per-component merges; the two `.btn` blocks. |
| W3.6 | `app: apply approved tokens` | Sonnet 5.5 | visible | Applies only what the user approved in G2. |
| W3.7 | `mock: stylesheet follow-up` | Sonnet 5.5 | pure | Renames in mock and storybook CSS. |
| W4.1 | `app: dead code sweep` | Sonnet 5.5 | pure | Needs care to prove something is unused. |
| W4.2 | `tooling: enforce checks` | Sonnet 5.5 | none | Lint rules that encode the new `AGENTS.md` rules. |
| W4.3 | `docs: final pass` | Haiku 5.5 | none | Indexes and the summary report. |
| W5.1 | `server: per-session attachment folders` | Opus 5.5 | none | Security-relevant file access rules. |
| W5.2 | `app/server: attachment-only titles` | Sonnet 5.5 | visible | Small, specified by a recorded decision. |
| W5.2b | `app: send files without text` | Sonnet 5.5 | visible | Small, specified by decision 83. |
| W5.3 | `app/mock: minimap edges and band` | Sonnet 5.5 | visible | Specified by two recorded decisions. |
| W5.4 | `docs: record wave five` | Haiku 5.5 | none | Notes and TODO. |
| W6.1 | `review: maintainability` | Fable 5.2, high effort | none | Chosen by the user: an independent review of the whole branch. |
| W6.2 | `review: behaviour and tests` | Fable 5.2, high effort | none | Chosen by the user: the same, for correctness and test coverage. |

## Models

Recommendation; the user decides.

- **Orchestrator: Opus 5.5.** It is long-running, holds the dependency map, writes about 48
  briefs, reviews diffs and measures rendered output, and writes no code. Fable 5.2 is more
  capable and costs more per token; over a session this long the difference is large, and the
  previous run failed on process (a stale base), not on capability. Step 0 addresses that.
- **Opus 5.5 implementors:** restructuring a large stateful file, and new primitives whose
  correctness is about focus, keyboard, timing or security.
- **Sonnet 5.5 implementors:** well-specified extraction and adoption, CSS moves, tooling,
  mock conversion, study pages.
- **Haiku 5.5 implementors:** documentation, file moves, index updates.
- **Any real Claude session started for testing uses Haiku** (project rule).
- **Escalation:** if a slice fails verification twice, send the third attempt to the next model
  up (Haiku → Sonnet → Opus → Fable 5.2) instead of re-briefing the same one. Tell the user
  when a slice goes to Fable 5.2.

Pass the model explicitly when spawning each slice.

## Decisions

### Carried over from the user's brief

| Id | Decision | State at `3d6cac2` | Slices |
|---|---|---|---|
| C1 | Draft (`/`) and live session (`?session=…`) are one shell component; draft is a data state. | Partly done: `DraftView` renders `SessionView` with a `draft` prop; 66 lines branch on it. | W2.2 |
| C2 | Main and subagent pane share one header component and one scroll-follow implementation. The session-list toggle and the stop/truncation banners stay visible in the subagent pane. The subagent pane has no composer. | Two headers, two follow implementations; toggle and banners sit in a wrapper hidden while a subagent is shown. | W1.4, W2.1 |
| C3 | A child task renders as a card relative to the pane being viewed, not by absolute depth. Turn footers render in nested lists too. One renderer for the task prompt. | Rollup when `spawnDepth >= 2`; nested lists have no footers; the card prints its prompt as `<pre>` while the subagent pane uses a message block. | W2.5, W2.14 |
| C4 | One status vocabulary and one status-dot component; colours are proposal C. | Five session word tables, six or more task vocabularies, three dot implementations, five pulse keyframes. | G1, W1.1, W2.x adoption |
| C5 | The context-window indicator exists only in the composer; remove it from the branch header. | `ContextRing` is in the branch header; the composer mounts `ContextStatus` twice. | W2.1, W2.4 |
| C6 | One popover primitive and one modal shell. The MCP consent dialog is deliberately not dismissable by scrim click. | Three hand-built popovers, three hand-built modal shells. | W1.2, W2.3, W2.7, W2.8 |
| C7 | The mock gallery is rebuilt on the real production components. | 11 of 16 scenarios sit in hand-copied shells. | W1.8, W1.9 |
| C8 | The queue-row hover reveal stays as an approved exception. Fix the `transition: max-width: 0.14s` typo. | Typo present (`composer-dock.css:826–827`). | W2.3 |
| C9 | The nested entry list inside a task card keeps its indent. | Unchanged. | Approved exceptions |
| C10 | No Prettier; ESLint only. | No linter exists. | W0.2 |
| C11 | Notes (`*-NOTES.md`, `*-PLAN.md`, `*-IMPLEMENTATION.md`), `brand/` and `reports/` are kept. They may be reorganised, never removed, and are updated where a change affects what they describe. | 38 root markdown files, no index. | W0.1, W2.13, W4.3 |

### Answered on 2026-12-13

| # | Decision | Answer | Slices |
|---|---|---|---|
| 1 | Replay stack | Kept as a labelled mock scenario under `mock/replay/`; the dead live path is deleted. | W1.10, W1.5 |
| 2 | `stopping` | Seventh session word, tone of `working`. | W1.1 |
| 3 | Inline `<svg>` | Allowed only for the context ring and the loader mark; all other icons in one module. | W1.3, W4.2 |
| 4 | Draft facts | Shown on the shared header's detail line: not started · no session id · cwd · first send starts claude. | W2.2 |
| 5 | Empty state | One component with a compact density for the crew rail. | W1.3, W2.9 |
| 6 | Formatting | Every count, duration, size and date goes through `format.ts`; values under 1,000 print plainly. | W1.5, W2.x adoption |
| 7 | Picker digits | Both pickers read the physical digit key, number row and numpad, 0–9. With NumLock off the numpad keeps navigation; Shift+digit is not a digit. | W1.4, W2.1 |
| 8 | Escape order | Modal, then palette, then composer, then picker; one fixed order with a test. | W1.2 |
| 9 | Alt crew picker | Behaves like the Ctrl session picker. | W1.4, W2.1 |
| 10 | Minimap words | Legend and band labels use the status words; running blue, launched violet. | W2.6 |
| 11 | Task prompt | The task card renders its prompt as a message. | W2.5 |
| 12 | History-merge key | One key shared by client and server (the client rule: text without attachment notes, else `#att:N`). | W1.5, W2.10, W2.11 |
| 13 | Composer test hooks | `dictationOverride` is removed; stories seed `window.skeinStt`. `onCompact` stays. | W1.8, W2.3 |
| 14 | Notes | Root notes move into `notes/` with an index. | W0.1 |
| 15 | Draft status | `not started`, with the `on disk` dot. | W1.1, W2.2, W2.9 |
| 16 | Draft and live empty state | One component with the draft's illustration, sizes and title. The "draft" label, the "no process, no session id" note and the steps appear only when they are true. | W1.3, W2.2, W2.5, W2.14 |
| 17 | Stop items in a draft | Stay visible and disabled, driven by a capability flag. | W2.2, W2.3 |
| 18 | Proposal C values | Confirmed as listed under "Status vocabulary" below. | W1.1 |
| 19 | Dot size | 7px; 5px in the folded composer and the context popover. | W1.1 |
| 20 | Status study page | Copy that one file from the abandoned branch. | G1 |
| 21 | Context ring | One instance, built ready for FLIP: one persistent node positioned over the visible layer's slot, never re-parented. Slide or fade is chosen in G3. | G3, W2.4 |
| 22 | Mock gallery purpose | A scenario gallery on real components. Exploration moves to `brand/` and `prototypes/`. `MockCrewTwo` stays as a labelled study. | W0.1, W1.9 |
| 23 | Visual unification | A new study on `main`; the user approves per concept before production changes. | G2, W1.6, W3.6 |
| 24 | Collapsed blocks | Mount on first open, then hide. | W1.3, W2.5 |
| 25 | Header stats | One selector: agents are descendants, tokens `total_tokens ?? context.used`, calls `tool_uses ??` counted calls. | W1.5, W2.1, W2.9 |
| 26 | Hand-back label | `hand-back` and `background report` everywhere; positions stay. | W2.1, W2.5 |
| 27 | `async` tag | Kept, for backgrounded tasks only. | W2.5, W2.9 |
| 28 | Hide session list | The rail uses the same icon toggle as the header. | W2.9 |
| 29 | Sidebar draft row | One row component with a stable key; tooltip on dot and title. | W2.9 |
| 30 | Tooltips on non-focusable hosts | Attach to the nearest focusable parent; plain truncated text stays hover-only as an approved exception. | W1.2, W2.x adoption |
| 31 | Shared client/server code | `app/shared/*.mjs` with JSDoc types; the server is type-checked with an error ceiling that only goes down. | W0.2, W1.5 |
| 32 | Verifying `?session=…` | A committed disk-session fixture for screenshots, plus one Haiku smoke run per wave. | W0.3, W0.4 |
| 33 | Electron and dictation | Out of scope, except shared constants and the Settings/dictation-setup duplication. | W1.5, W2.8 |
| 34 | Bugs found in passing | Fixed in the slice that touches the code, named in its report. | "Bugs and unverified claims" |
| 35 | Work that exists only on the abandoned branch | Re-implemented in a wave of its own. The send-race fix is included only if the race exists on `main`. | W2.3 (check), W5.1–W5.4 |
| 36 | `tooling:` prefix | Added to the tables in `AGENTS.md` and `DEV-ORCHESTRATOR.md`. | W0.1 |
| 37 | `core.hooksPath` | A tooling slice creates `.githooks/pre-commit`. | W4.2 |
| 38 | Size budget | 400 lines per file, 150 per function, as a ratchet. | W0.2, W4.2 |
| 39 | Opening a session | Loading a session into the app never starts or resumes its Claude session process. The process starts, or resumes, on the first message. A stopped session stays stopped when it is selected. Short CLI lookups that start no session (`claude --version` for the context-window cache, the model catalog probe) are not part of this decision and stay. | W0.7 |
| 40 | Effort of an opened session before its first message | A: the effort control works before the first message, as in a draft, and the chosen level is sent with that message. Nothing else changes now: a draft has no model or permission control in the pane either, and a resume keeps taking the permission mode from disk and passing no model. A model picker in the composer is planned and out of scope (see the standing constraints below). | W0.7 |

### Answered on 2026-12-16

| # | Decision | Answer | Slices |
|---|---|---|---|
| 41 | Ctrl+K while a dialog is open | Nothing happens; the dialog is closed first. | W2.7, W2.8 |
| 42 | Offline screen | The app gets one. It replaces the home and the opening state when the server cannot be reached. Decisions 52 and 53 cover the other states and the reconnect. | W1.7, W2.15 |
| 43 | Home text | "Opening one only reads it; its process starts with your first message." | W1.7 |
| 44 | Draft header control | Both: "discard" and the crew pane button, the latter visible and disabled. | W2.2 |
| 45 | The two other empty texts | The shared empty state with its illustration and their own text. | W2.14 |
| 46 | Image limit | The attach button states the real limit (4 MB of images per message), and an image that exceeds it is refused when it is attached. | W2.3 |
| 47 | Shared number formats | Pure formatting may change (`12.3k` → `12k`, `5s` → `4.7s`). A value shown as a relative time today never becomes an absolute date: the model catalog age stays `10d ago`. | W1.5, W2.3, W2.5, W2.8 |
| 48 | Gates | Stop after every wave, wave 2b included. A gate is passed only when the user says that the review is done; answers to other questions are not an approval, and skipping or merging gates is never proposed. | all |
| 49 | Merging to `main` | Once, at the end, when the user says so. Until then `main` stays as it is. | after wave 6 |
| 50 | Ctrl pressed during an Alt hold | The modifier pressed last wins, so Ctrl switches to the session picker, as Alt already switches from the session to the crew picker. | W1.4, W2.1 |
| 51 | Expanding a row at the end of a conversation | The clicked row stays where it is, in the main and the subagent pane. New messages are still followed while the reader is at the end. | W1.4, W2.1 |
| 52 | Offline message while something is open | In a draft it appears in the empty area above the composer; the composer and the typed text stay. An open conversation stays readable, and only the status in the titlebar shows the problem. | W2.15 |
| 53 | Reconnecting | The app retries by itself every few seconds, and the offline screen has a "Try again" button. | W2.15 |

### Answered on 2026-12-17 (gate after wave 2)

The work for 56–61 and 64–65 is wave 2b.

| # | Decision | Answer |
|---|---|---|
| 56 | Amber left on running things | Blue: the left edge of a running task card and crew card, and the "active" count above the crew pane. |
| 57 | Second line in the session header | There is none, anywhere: not in a new session, not in a session, not in a subagent. What it said is in the title's tooltip. "discard" is left of the numbers, so nothing moves at the first send. Replaces the detail line from decision 4. (The subagent was added by the user on 2026-12-17, so that the rule covers every session header.) |
| 58 | An opened tool call that gets folded into a group | The group opens by itself when a call in it was open; the opened result stays visible. |
| 59 | Queue after a turn that ended during a connection break | The prompts keep waiting until the next turn ends or the user acts. |
| 60 | What a draft remembers after a reload | Everything: text, folder, model, effort, permission mode and files. The server keeps the files, not the browser. |
| 61 | Older faults listed at the gate | All are fixed. Editing a queued prompt while another one is half typed saves the half-typed prompt, with its files, as a paused item at the end of the queue. Files without text are saved the same way. |
| 62 | Temporary copies `w25-before` and `w25-now` | Deleted. |
| 63 | What comes next | Lower the size and CSS limits, do the fixes (wave 2b), then stop: wave 2b has its own gate, and wave 3 starts after the user's approval. (Changed on 2026-12-17; the first answer put one review after wave 3.) |
| 64 | Claude's process ends by itself | Waiting prompts are kept, paused ones too. They wait until the user sends something or resumes one. "Stop all · drop queue" still deletes them. |
| 65 | Saved data in the desktop app | It must survive a restart. Today every start has a new random port and therefore an empty browser storage (tested on 2026-12-17). How: decision 66. |

| 66 | How the desktop app connects | Through its server, as today, on a fixed port. If another program has that port, that run uses a free one; saved data is then missing until the next normal start. IPC is a possible follow-up, kept in `TODO.md`. |
| 67 | How long the server keeps files | Until the user removes them or discards the draft, otherwise until they have been unused for 30 days. Sent files too. |
| 68 | Model in the prompt field | Selectable now. Model, effort and permission mode are one shared group, used everywhere a session's settings are chosen. No study page first; the look is refined later. |
| 69 | `bypassPermissions` | Can be chosen only before the process starts. In a running session it is disabled, with an explanation. |
| 70 | Settings | A new page "New sessions" holds the default folder and the three selectors. The "Permissions" page goes away; its notes move along. |
| 71 | Edit on a failed prompt | Yes. Failed rows get an edit action under the same whole-group hover/focus reveal: the prompt returns to the field with its text and files; a half-typed prompt there is first saved as a paused item at the end of the queue (as in decision 61). (Answered 2026-12-18.) |
| 73 | Model when a stopped session gets a message and none is chosen | The model this session last used. The prompt field shows it and it can be changed before sending. Saved sessions do not record the 1M variant. (Answered 2026-12-18.) |
| 74 | Effort after the process ends | Kept for the next start, like model and permission mode. Saved sessions also remember it, so it survives a restart of Skein (added by the user on 2026-12-18: the effort is part of what a saved session records). Claude Code already writes the effort into each answer of the transcript; Skein reads it from there and keeps no record of its own. (Answered 2026-12-18.) |
| 75 | Stopping a session from the command menu | Keeps its waiting prompts, paused ones too, as when the process ends by itself (decision 64). Only "Stop all · drop queue" deletes them. (Answered 2026-12-18; the code deleted them.) |
| 76 | When 71 and 75 are built | First step of wave 3 (W3.0). Wave 2b is approved as reviewed on 2026-12-18. |
| 77 | Selectors defined in files of two lanes (25 at W3.1, e.g. `responsive.css` restating `.rail-list`; `.btn-small` in `buttons.css` and `live-composer.css`) | Left for wave 4. W3.2–W3.5 resolve duplicates inside their own lane and list the cross-lane ones; W4.2 adds the check for selectors defined in two files with these as its baseline, so no new one can appear. |
| 78 | Where W3.6 applies the G2 concepts | Every site, not only token values: W3.6 owns `src/styles/tokens.css`, `components/ui/**` and every production stylesheet (no other slice writes them after W3.2–W3.5). A change to component code outside `ui` is handed back to the orchestrator as a follow-up step. |
| 79 | The approved 24 px sidebar button makes the session header 1–3 px taller (40→41 at 1440, 70→73 at 800, 68→70 at 480) | Accepted as it is: no padding change, no exception. |
| 80 | Step 0 check c before wave 4: two untracked files in the main checkout (`MAINTAINABILITY-PLAN-CHART-HORIZONTAL.html`, `MAINTAINABILITY-PLAN-CHART-HORIZONTAL-RESPONSIVE.html`) | Work goes on with both left in place. Check c lists them at every later check and stops only for anything new. |
| 81 | The 16 places that already broke a W4.2 rule | One extra step before wave 5 (W4.4) fixes the 9 in production code with no visible change. The 7 in stories and mocks stay recorded in `TODO.md`; the storybook frame's `title` (its accessible name, not a tooltip) becomes an approved exception in `AGENTS.md`. |
| 82 | Escape while dictating with a popover or dialog open | The open popover or dialog closes first and dictation goes on (decision 8 order); a second Escape or the release ends it. Decision 33 stays for the rest of dictation; W4.4 changed only its key handling. |
| 83 | The prompt field requires text, so a prompt of only files can never be sent from the app (found in W5.2) | Files can be sent without text, everywhere: new sessions, running sessions and waiting prompts. One extra step, W5.2b, with one short live check on Haiku. |
| 84 | Higher-contrast running and launched edges on agent bands (W5.3) | The edges stay as they are on `main`. The wish is older than the dark gap `main` now has between edge and fill (`73b8961`); a darker edge reaches 3:1 against the violet but fades against the dark gap and no longer matches the legend. The hand-back band, its preview and its legend row are built as planned. |
| 86 | How the hand-back band sits on the agent band (W5.3) | Full width stays, as does everything else about it; only the 1px notch the status-edge gap cut into its top is removed. |
| 87 | "Stop" while prompts wait: a turn that ends within the next two seconds sent the next prompt into the closing process | Fixed: nothing is sent while the process stops. |
| 88 | Permission mode of a resumed session after a restart of Skein | The mode of its last prompt, not of its first. A change after which no prompt was sent is not recorded by Claude Code and is lost. |
| 89 | The command palette drew its own status dot (amber while working, blue in the session list) | The palette uses the shared `StatusDot`. |
| 90 | The checks tested less than `AGENTS.md` said | Counted per file instead of one total, the missing folders are included with today's numbers as their start, and `AGENTS.md` says what is checked. No limit gets looser. |
| 91 | No test had a turn still running when "Stop" is pressed | The stand-in CLI can hold a turn; the stop tests use the real order. |
| 92 | Server protections without a test | Tests for the MCP consent check, the body and content-type checks, the static files, the removed environment variables, unknown content blocks and the ending of processes. |
| 93 | Reload while a waiting prompt is being sent | It comes back as failed, with a note that it may already have been sent. The queue waits until the user retries or cancels it. |
| 94 | Programs started by Claude that go on after "Stop" or after Skein closes | Tested on Haiku first (2026-12-19): shell programs did go on, MCP servers did not. So Skein ends the whole process tree, which also ends programs one might want to keep, such as a dev server. |
| 95 | The local server has no access key | Recorded in `TODO.md`; not built now. |
| 96 | Three small server faults: a body over 1 MB resets the connection, the reason of a failed start is hidden, a status check never takes effect | Fixed. |
| 97 | Small leftovers: unused code, outdated sentences, two files with one name, a limit defined twice | Cleaned up. |
| 98 | Larger cleanups without effect on behaviour (styles, logic handled in several places, the place of the settings group, the fixed waits in the UI tests) | Recorded in `TODO.md`; each is a job of its own. |

Standing constraint from the user (2026-12-13): **FLIP animations are a possible later addition.** A state
change must move or restyle an existing instance and never remount it; keys come from the
domain id, never from the state; an element is never moved by switching a portal target.

Superseded by decision 68 (2026-12-17): the picker is built in W2.22.
Standing constraint from the user (2026-12-13): **the composer gets a model picker at a
later time.** Today the composer has a model indicator only. Building the picker is out of
scope for this plan; no slice adds it. The plan must not make it harder:
- W0.7 keeps what is chosen before the first message as one start-settings record per session
  (effort now), so a model can join it later. `doAttach` already accepts a model; `/send` does
  not forward one until the picker exists.
- W2.2's "no process yet" capability is the one switch such a picker would use.
- W2.3 keeps the model indicator as its own component in the action row, so a picker can take
  its place without a change to the composer's layout.
- W2.8 keeps `ModelSelect`'s catalog loading and option list separable from the Settings
  layout.

Not carried over: the abandoned branch reworded the `default` permission label. `main` now
reads `default — promptable tools denied`; that wording stays.

## Status vocabulary (C4, decisions 2, 15, 18, 19)

Words. Session: `not started` (draft only) / `on disk` / `starting` / `active` / `working` /
`stopping` / `stopped` / `error`. Task: `queued` / `running` / `done` / `failed` / `launched`.

| Word | Dot, in code |
|---|---|
| not started, on disk | hollow `#6f8093` |
| starting | hollow `#73b7ff`, pulsing |
| active | solid `#59c98b` with a 2px halo |
| working, stopping, running | solid `#73b7ff`, pulsing |
| stopped | solid `#5b6877` at 0.75 opacity |
| error, failed | `#f07171` diamond (1px radius, rotated 45°, scale 0.9) |
| queued | hollow `#8394a8` |
| done | solid `#59c98b` |
| launched | solid `#b39cff` with a 2px halo |

- Dot 7px including a 1px border; small variant 5px (folded composer, context popover).
- One pulse: 1.4s ease-in-out, opacity 1 → 0.55, halo 0 → 3px transparent. Under
  `prefers-reduced-motion`: no animation, a static 2px halo.
- Halo is the dot colour at 0.3 alpha.
- Pills: border is the colour mixed 30% into `#080b0f`, fill is the colour mixed 9%.
- Internal values keep their names (`idle`, `exited`, `completed`, `async-launched`); the
  module maps them to words. The transient flags `stopping` and `requesting` are not statuses:
  `stopping` prints "stopping", `requesting` prints "working"; stopping wins.

Known consequences, accepted: status blue equals `--accent`, the focus and selection blue.
`--run` amber (`#e5a84b`) has 41 uses in 12 CSS files. A use becomes the status tone only where
the element shows a status from the vocabulary (dot, status word, status pill, minimap band);
every other use (for example compaction, mic, effort, MCP consent) stays amber. Each wave 2
slice lists what it changed and what it left; the user reviews the lists at the wave 2 gate.

## How every slice is verified

The orchestrator does this itself. A subagent's summary is not evidence.

1. **`npm run check` passes** (from W0.2 on): typecheck, lint, unit tests, server typecheck
   ceiling, CSS lint ratchet, duplication report, size ratchet.
2. **`npm run test:ui` passes.** If it reports "live-route checks skipped", say so; it is not a
   pass of the live route.
3. **Real routes.** Open `/` and `?session=<fixture id>` at 1440, 800 and 480 wide, plus the
   affected storybook route (`?storybook=1#/<level>/<id>`) and mock scenario. No console
   errors. No network requests from storybook or mock.
   - `?session=<fixture id>` is the disk fixture from W0.3. **Always open it through
     `npm run serve:fixture`**, also when checking by hand. The fixture server serves a
     temporary copy and replaces the CLI with a stub. Never point the normal dev server at the
     fixture. Reasons: until W0.7 lands, opening a session attaches and spawns the Claude CLI;
     after W0.7, a message sent from the page still resumes the session and writes into its
     project folder, and the context-window lookup and the model catalog still run the CLI.
   - Through the fixture server a session is in the `on disk` state until a check sends a
     message; the stub then answers like an idle process. Real `working`, `stopped` and
     `error` states are covered by storybook, the mock scenarios and the Haiku smoke run.
   - Mock scenarios are reached by clicking `button[data-scenario="<id>"]` until W1.9 makes
     them URL-addressable.
4. **Screenshot baseline** (from W0.4 on).
   - **pure** slices: every target is pixel-identical to the current baseline. Any difference
     is a defect unless the brief named it.
   - **visible** slices: the brief lists the expected differences; the orchestrator checks that
     the diff contains those and nothing else, then re-captures the baseline and shows the user
     the changed targets.
   - Pulses and spinners are frozen for capture (`prefers-reduced-motion`, animations disabled,
     fixed clock). A baseline counts only after two consecutive captures are identical.
5. **Rendered reality.** Report sizes, positions and colours as measured at 1×, not as declared.
   State the route and viewport of every measurement.
6. **Instances.** One DOM node and one `id` per logical item; state survives the transition the
   slice touched; no element remounts on a state change (decision 21, FLIP constraint).
7. **One Haiku smoke run per wave**, by the orchestrator, on the real app: new draft → first
   prompt → reply; a prompt that spawns one subagent; open the subagent pane; queue one prompt
   while busy; stop. From W0.7 on, also: reload, open that session from disk, confirm that no
   `claude` process exists, send one prompt and confirm that it resumes. A resume passes no
   `--model` today, so the CLI picks the model: pin it to Haiku in the server's environment
   (the CLI is expected to read `ANTHROPIC_MODEL`). Verify the pin before spending anything:
   create a session through `POST /api/sessions` with no model and no prompt, read
   `GET …/settings`, continue only if the applied model is Haiku, and stop that session. If the
   pin cannot be verified, skip the resume step and say so. Also reload the page while a
   session is active and confirm that its status and stream arrive without any attach.
   Report what was run, on which model, and what it cost.
8. **The slice report** lists the files changed, every consumer site touched, anything left
   behind, and the bug-table items it handled.
9. **No server, watcher, browser or shell job is left running.** This includes commands that
   only wait, and commands the app moved to the background after their time ran out.
   - Every command that waits has a time limit of its own (a deadline in the loop), and ends when
     the job it waits for ends, not only when an expected line appears.
   - Before it reports, the subagent lists its background commands, ends each one by id, and
     quotes the empty list in the report.
   - The orchestrator does not accept a report while the app still lists the subagent as running
     or waiting. On every report it lists the running tasks and processes itself, and compares
     them with what it started. Anything else is named, with what it waits for, and is ended by
     its id before the slice counts as finished.
   - The same list is made before every group check, every commit and every gate, and the gate
     report states the result.
   - The tree is clean after the commit.
10. **No window takes the focus.** The user works on the same machine (2026-12-17). Browsers run
   headless only. Electron runs with hidden windows that cannot be focused, and without dialogs;
   this is set in a test wrapper, not in the product. Console programs start hidden. What cannot
   be tested that way stays untested and is named in the report. Every brief says so.

## File-ownership map

Within a wave no file has two writers. A slice that needs a change outside its lane hands it
to the owning lane; the orchestrator sequences the hand-off and commits both together.

| Lane | Owns |
|---|---|
| shell | `App.tsx`, `main.tsx` (except its stylesheet imports), `components/SessionView.tsx` and its split under `components/shell/`, `DraftView.tsx`, `DraftEmpty.tsx`, `FirstTurn.tsx`, `ContextRing.tsx` (deleted in W2.1), their CSS, `storybook/stories/shell.tsx` |
| rails | `SessionSidebar.tsx`, `CrewRail.tsx`, `AppTitlebar.tsx`, `SidebarToggle.tsx`, `PaneResizer.tsx`, `SessionLoader.tsx`, their CSS, `storybook/stories/rails.tsx` |
| composer | `Composer.tsx` and its split under `components/composer/`, `ComposerDock.tsx`, `QueuePanel.tsx`, `CompactionStrip.tsx`, `AttachmentStrip.tsx`, `ContextStatus.tsx`, `composer-icons.tsx`, `composer-autosize.ts`, `queue-order.ts`, `useAttachmentTray.ts`, their CSS, `storybook/stories/composer.tsx`, `tests/slash-focus.test.mjs`, `src/queue-order.test.mjs` |
| transcript | `Transcript.tsx` and its split under `components/transcript/`, `Handback.tsx`, `ThinkingBlock.tsx`, `CompactionSeam.tsx`, `StatusBadge.tsx`, `Markdown.tsx`, `markdown.ts`, `sticky-block-headers.ts`, `collapse-anchor.ts`, `tool-names.ts`, their CSS, `storybook/stories/transcript.tsx`, `tests/assistant-turn-collapse.test.mjs`, `tests/task-prompt-sticky.test.mjs`, `tests/tool-group-state.test.mjs`, `src/tool-names.test.mjs` |
| minimap | `SessionMinimap.tsx` and its split under `components/minimap/`, its CSS, `storybook/stories/minimap.tsx`, `tests/minimap-treatments.test.mjs` |
| overlays | `HeaderAgentSelect.tsx`, `SplitButton.tsx`, `McpConsent.tsx`, `CommandPalette.tsx`, `Tooltip.tsx`, `commands/fuzzy.ts`, their CSS including the button styles, `storybook/stories/overlays.tsx` |
| controls | `SettingsModal.tsx`, `DictationSetup.tsx`, `ModelSelect.tsx`, `EffortControl.tsx`, `MicButton.tsx`, `DictationControl.tsx`, their CSS, `storybook/stories/controls.tsx` |
| ui | `src/ui/**`, `components/ui/**`, `src/hotkeys.ts`, `src/status.ts`. Created in wave 1; later changes go through one `app:` writer at a time. Each primitive ships its own story file under `storybook/stories/ui-*.tsx`. |
| data | `sessions.ts` and its split under `src/sessions/`, `model.ts` and its split under `src/model/`, `models.ts`, `settings.ts`, `types.ts`, `format.ts`, `layout.ts`, `platform.ts`, `attachments.ts`, `transcript-attachments.ts`, `storage.ts`, `tool-kinds.ts`, `src/selectors/**`, `app/shared/**` |
| server | `app/server/**` |
| mock | `app/src/mock/**`, `storybook/Storybook.tsx`, `storybook/storybook.css`, `storybook/assets.ts`, the story registry and coverage check, `storybook/stories/foundations.tsx`, the shared fixture kit, `src/thinking-fixtures.ts` |
| styles | `src/styles/index.css`, `src/styles/tokens.css`, `src/styles/base.css`. One writer at a time: W0.6, W1.6, W3.1, W3.6. |
| tooling | `app/package.json`, `app/package-lock.json`, `app/tsconfig*.json`, `app/vite.config.ts`, lint configs, `app/scripts/**` (W0.3 creates `serve-fixture.mjs`), `app/tests/helpers/**`, `.githooks/**`, `.gitignore` files |
| docs | `AGENTS.md`, `DEV-ORCHESTRATOR.md`, `TODO.md`, `README.md`, `app/README.md`, `notes/**`, `reports/**`, this plan |
| proto | `brand/**` including `brand/prototypes.js`, `prototypes/**` |

Out of scope (decision 33; `app/electron/main.mjs` is in scope for W2.20): `app/electron/**`, `useDictation.ts`, `useDictationModel.ts`,
`stt.ts`, `public/stt-worklet.js`. They change only where a shared constant moves.

Rules that make the map work:

- **Shared names are frozen within a wave.** See the last rule under Step 0.

- **Stories.** After W0.5 each lane owns its story file and updates it in the same slice and
  commit as the component (`AGENTS.md`, "Storybook and mocks stay current"). That is why the
  wave 2 lane slices carry the `app/mock:` prefix. Stories and coverage rows register by glob,
  so no slice edits a shared registry.
- **Mock gallery.** After W1.9 it mounts production components, so most production changes need
  no mock edit. Where a scenario seed must change, hand it to the mock lane; commit together.
- **Tests.** A test file belongs to the lane whose selectors it pins (appendix A). A slice that
  must change a pinned selector in another lane's test hands that edit over.
- **`app/package.json`** has one writer, the tooling lane. A slice that needs a dependency or a
  script asks for it.
- **CSS.** No component imports a stylesheet after W0.6. A new stylesheet for an existing
  component is registered in `styles/index.css` by the styles lane; stylesheets of `ui`
  primitives load through one glob.

---

## Wave 0a — guardrails, fixtures, study pages and one behaviour change

Every slice below states **Type**, **Owns**, **After** and **Acceptance**. "The standard checks"
in an acceptance line means items 1–3, 6, 8 and 9 of "How every slice is verified".

### W0.1 `docs: rules and notes move` — Haiku 5.5

- **Type:** none
- **Owns:** `AGENTS.md`, `DEV-ORCHESTRATOR.md`, `TODO.md`, `README.md`, `notes/**` (new), `reports/**`
- **After:** nothing

Work:
- Add the rules and the approved-exceptions list from "Rules to add" below to `AGENTS.md`.
  Do not add anything listed under "Open points for the user".
- Add the `tooling:` prefix row to the tables in `AGENTS.md` and `DEV-ORCHESTRATOR.md`
  (decision 36): owns `app/package.json` scripts, lint and test configuration, `app/scripts/**`,
  test helpers and `.githooks/**`.
- Reword "Mock first, then production" for decision 22 (text below).
- Add Step 0 of this plan to `DEV-ORCHESTRATOR.md` as a standing preflight.
- Move the root notes into `notes/` with `git mv` (no deletions): every `*-NOTES.md`,
  `*-PLAN.md` except this plan, `*-IMPLEMENTATION.md`, `COLUMNS-ANIMATION.md`, `FINDINGS.md`,
  `UI-REVIEW.md`, `COSTS.md`. `README.md`, `AGENTS.md`, `DEV-ORCHESTRATOR.md`, `TODO.md` and
  this plan stay at the root. Add `notes/README.md` as an index.
- Fix every markdown link to a moved file in `*.md`, `reports/**` and `notes/**`. Do **not**
  edit files under `app/` or `brand/`; list any path-qualified reference found there in the
  report so the owning lane can fix it. A bare file name in a code comment stays valid.
- `TODO.md`: remove the "Tooltip migration … Not started" item (it is done: no native `title=`
  tooltip remains in `app/src`), add a "Maintainability refactor" section pointing here, and
  add "Model picker in the composer" as planned work that this plan does not build.

**Acceptance:** `node reports/check-index.mjs` and `node brand/check-index.mjs` pass;
`git status` shows only renames, the new index and the listed edits; no file deleted.

### W0.2 `tooling: check command` — Sonnet 5.5

- **Type:** none
- **Owns:** `app/package.json`, lockfile, `app/tsconfig*.json`, new lint configs,
  `app/scripts/**` except `visual-baseline.mjs` and `serve-fixture.mjs`,
  `app/tests/helpers/**`, `.gitignore` files, and in this wave only `app/tests/*.test.mjs` and
  `src/queue-order.test.mjs`
- **After:** nothing

Work:
- ESLint with `typescript-eslint` and `react-hooks`. No formatting rules, no Prettier (C10).
- `npm test`: `node --test` over `server/*.test.mjs` and the unit tests under `src/`. Fix
  `src/queue-order.test.mjs`, which cannot import `.ts` on the installed Node 22.17; use the
  approach `src/tool-names.test.mjs` already uses or a test runner that handles TypeScript.
  Starting point: server 19 pass, `tool-names` 6 pass, `queue-order` fails to load.
- `tsconfig.server.json` with `allowJs`/`checkJs` over `server/` and `shared/`, non-strict to
  start. Record the error count as a ceiling that may only go down (decision 31).
- Add `shared` to the client `tsconfig.json` include so `src/` can import `app/shared/*.mjs`.
- Stylelint as a ratchet: counts per rule for raw hex colours, raw `z-index`, duplicate
  selectors and version names in selectors, stored as a baseline; a higher count fails.
- `jscpd` duplication report over `src/`, threshold recorded, not yet failing.
- Size report and baseline (decision 38): list every file over 400 lines and function over 150;
  a listed file may not grow, a new file must comply.
- Extract the Playwright boilerplate that is copy-pasted into the five UI tests (server
  start-up, Chromium check, `listen()`) into `app/tests/helpers/`. Do not change what the
  tests assert.
- `npm run check` runs all of the above plus `tsc --noEmit`. Add the script names
  `baseline:capture`, `baseline:diff` and `serve:fixture` pointing at the W0.3 and W0.4 files,
  and their dev dependencies.
- Do not fix findings; later slices lower the baselines.

**Acceptance:** `npm run check` and `npm run test:ui` pass on an otherwise unchanged tree; the
report states every baseline number.

### W0.3 `spike: disk session fixture` — Sonnet 5.5

- **Type:** none
- **Owns:** `fixtures/projects/**` (new), `app/scripts/serve-fixture.mjs` (new). Writes no
  report file; findings go in the slice report.
- **After:** nothing

Work:
- Build a committed session set in the Claude CLI's on-disk project format that the server
  loads through `CLAUDE_PROJECTS_DIR` (`server/session-index.mjs`, `server/session-loader.mjs`),
  with no model call. The existing `fixtures/*.jsonl` are stream-json captures and are not in
  that format; they may serve as source material.
- It must cover: several main turns, tool rows and a tool group, a subagent with child messages
  and a hand-back, a failed tool, a compaction boundary, an attachment, and a session with no
  messages (the empty live state).
- No user-home paths, names or other personal data in the fixture.
- **The fixture server must never start the real CLI.** At `3d6cac2` opening `?session=<id>`
  attaches by itself (`sessions.ts:2078–2082` calls `attachWithConsent` after loading), and
  attach spawns the Claude CLI. W0.7 removes that, but three other paths still run the CLI: a
  message sent from the page resumes the session; loading a session looks up its model's
  context window, which can run `claude --version` (`server/session-loader.mjs:746`,
  `server/context-windows.mjs:183`); and the model select in the Settings dialog loads
  `/api/models`, whose catalog probes the CLI (`server/models-catalog.mjs:112`).
  `serve-fixture.mjs` therefore starts the server against a temporary **copy** of the fixture
  and with the CLI replaced by a stub that starts no model process.
- The stub appends its full argument list to a log file in the temporary folder, one line per
  invocation, so a check can tell a session spawn (`--resume <id>`) from a catalog probe and
  can read the flags. W0.7's acceptance depends on this.
- Started as a session, the stub behaves like an idle process: it stays alive until its stdin
  closes or it is killed, emits the init message, answers the control requests the server
  sends (`get_settings`, `apply_flag_settings`), and answers each user message with one canned
  result. The stream-json captures in `fixtures/*.jsonl` show the format. A stub that exits at
  once would make the session `stopped` and the next message would resume again; one that
  never answers would leave it `working`. If this cannot be built without changing the
  server, report it; W0.7's two-message check then lives in its unit test only.
- The session registry reads `CLAUDE_BIN` (`server/session-registry.mjs:117`), as do
  `context-windows.mjs:183` and `models-catalog.mjs:405`; confirm that every spawn goes through
  it. If the server offers no way to do this without a code change, stop and report; the
  orchestrator then adds a `server:` slice before W0.7.

**Acceptance:** with `npm run serve:fixture`, `/` lists the fixture sessions and
`?session=<id>` renders each; the process list shows no `claude` process afterwards; the stub's
log lists every invocation with its arguments; the committed fixture files are unchanged after
a visit (`git status` clean).

### W0.4 `tooling: visual baseline script` — Sonnet 5.5

- **Type:** none
- **Owns:** `app/scripts/visual-baseline.mjs` and an ignored output folder
- **After:** W0.2 (dependencies, `.gitignore`), W0.3 (fixture server)

Work:
- Capture at 1440, 800 and 480: every storybook story variant through its embed URL
  (`?storybook=1&embed=<level>/<id>&v=<variant>`; enumerate `STORIES` by loading the module
  through Vite, as the UI tests do); every mock scenario and view by clicking
  `button[data-scenario]` and `[data-view]`; the draft at `/`; each fixture session at
  `?session=<id>`, main pane and subagent pane, through the W0.3 fixture server.
- Start its own servers on free ports and stop them.
- Freeze motion and time: reduced motion, animations disabled, a fixed clock.
- `baseline:diff` compares two captures pixel by pixel and lists the differing targets.

**Acceptance:** two consecutive captures of the unchanged tree are identical; the list of
targets and their count is in the report; no process left running. W0.7 may be editing the
same tree: run this acceptance capture once W0.7 has reported.

### W0.7 `app/server: attach on first send` — Opus 5.5

- **Type:** visible. It lands before gate B0 on purpose, so that B0 already shows the new
  behaviour; there is no earlier baseline to diff against, and the acceptance below replaces it.
- **Owns:** `app/src/sessions.ts`; `app/src/components/SessionView.tsx` (only the effort wiring
  at `:583–624` and `:1322–1329`); the comment at `app/src/components/McpConsent.tsx:19`;
  `app/server/sessions-http.mjs`, `app/server/session-registry.mjs`, a new
  `app/server/session-registry.test.mjs`. Taken over for this slice once their wave 0a owner
  has committed: `app/tests/slash-focus.test.mjs` (from W0.2), `app/README.md` and the notes
  that describe attaching (from W0.1). Also `app/src/storybook/stories.tsx` and files under
  `app/src/mock/`, only where a story or scenario shows what this slice changes.
- **After:** W0.1, W0.2, W0.3. Runs in parallel with W0.4.

Decisions 39 and 40. This is a behaviour change, not a refactor. It is first because every
later check of `?session=…` becomes read-only, and because W2.2, W2.3, W2.10 and W2.11 then
restructure less code.

State at `3d6cac2`:
- `selectSession` attaches in two places: after loading a session from disk
  (`sessions.ts:2078–2082`) and when an already loaded session is selected, with the comment
  "Selecting a stopped session should bring it back" (`sessions.ts:2028–2034`).
- The server already attaches on send (`session-registry.mjs:405–407`), and the client's `send`
  already asks for MCP consent when no process is live (`sessions.ts:2133–2147`).
- `attachWithConsent` (`sessions.ts:856–899`) re-opens the consent sheet from the server's
  fresh inspection on a stale 428/409 and retries once. `send` has no such retry: its `catch`
  only sets the error (`sessions.ts:2193–2198`).
- A resume passes `--permission-mode` from the disk entry and no `--model` and no `--effort`
  (`session-registry.mjs:333–339, 372–378`). `live.start` accepts `effort`
  (`live-session.mjs:187, 257`); `doAttach` does not pass it.
- The effort control is enabled only while the status is `starting`, `active` or `working`
  (`SessionView.tsx:583–589`, `Composer.tsx:1038`). Today that is true right after opening,
  because opening attaches.

Work:
- Remove both `attachWithConsent` calls from `selectSession`. Selecting or loading a session
  makes no `POST …/attach`, opens no consent sheet and starts no session process. A stopped
  session stays stopped when selected.
- The first message goes through the existing `send` path. Move the stale-consent handling
  into it before deleting the helper: on a 428/409 that carries an inspection, re-open the
  sheet from it and retry once; a cancel makes no further POST and keeps the typed prompt.
- **Queued rows must survive.** `drainQueue` drops the whole queue when the status is
  `exited` or `error` (`sessions.ts:1688–1692`), and its POST carries no consent. Until now a
  stopped session was brought back on selection, so a queue action met a live process. Now a
  queue action on a stopped or on-disk session (resume, retry or edit of a restored row) must
  go through the same consent-gated send and resume the session. The drop stays only for its
  original case, a process that ends under a waiting queue; find what triggers it and keep
  that.
- Then delete `attachWithConsent` and the client's use of `POST /attach`. No other caller
  exists at `3d6cac2` (`app/electron` and `app/scripts` have none; re-check). Remove the
  `attach` action from `sessions-http.mjs:401–408`; `registry.attach` stays, because `send`
  uses it. Correct the comment at `McpConsent.tsx:19`.
- **Effort before the first message (decision 40, A).** While a session has no process, the
  effort control is enabled, as it is in a draft. The chosen level is kept in one
  start-settings record per session in the store (effort now; a model can join it when the
  composer gets its picker), in memory only, shown by the control, sent as `effort` with the first `send`, and
  dropped once the applied settings have been read. An untouched control sends nothing. The
  pending level drives the control only: `appliedEffort` also labels turn footers
  (`SessionView.tsx:596–606`), and existing footers must not change.
  Server: `/send` forwards `effort`; `registry.send` hands it to `attach`; `doAttach` passes it
  to `live.start`. It applies only when that send starts the process; with a live process it
  is ignored, and effort keeps going through `/settings`.
- A resume with untouched controls spawns exactly as today: `--resume <id>`,
  `--permission-mode` from disk, no `--model`, no `--effort`.
- `slash-focus.test.mjs:219–228` and `:488` stub `/attach` because "opening a live session
  normally attaches". Remove the stubs and assert that opening makes no `/attach` request.
- Update in the same commit: `app/README.md` (`:155–171`, `:531`, `:897–913`, and the route
  rows at `:1257` and `:1262`) and every note under `notes/` that says opening or selecting a
  session attaches or resumes it (find them with a search; list them in the report).
- Stories and mock scenarios that show a session without a process: the effort control is
  enabled there now. Update them in the same commit, or state in the report that none shows it.
  Coverage rows do not change.
- Verify first and report; do not change: which model a resume runs on when the disk entry
  names another one (the composer shows the disk model until the applied settings arrive).

Expected differences, on the real app:
- An opened session shows `on disk` until its first message, then `starting` and `working`.
  Before, it went to `starting` and `active` on opening.
- A stopped session stays `stopped` when selected.
- The MCP consent sheet appears at the first message, not on opening.
- Before the first message the effort control shows the blank level or the level just chosen.
  Before, it showed the applied level of the attached process.

**Acceptance:**
- Through `npm run serve:fixture`, at 1440, 800 and 480: opening each fixture session makes no
  request to `/attach`, the stub's log has no `--resume` line, and the status reads `on disk`.
- The first message produces exactly one `--resume <id>` line with `--permission-mode` from
  disk, no `--model` and no `--effort`. With an effort level chosen first, the line carries
  `--effort <level>`. A second message adds no line.
- A fixture project with an `.mcp.json`: the sheet opens at the first message; cancel makes no
  `/send` request and keeps the prompt; a stale answer re-opens the sheet once.
- A session with restored queue rows, on disk and stopped: the rows are still there after
  selecting it, and a queue action resumes the session and runs the row; nothing is dropped.
- After the first message, a page reload shows the session as `active` with no `/attach`
  request and no new `--resume` line.
- Turn footers of earlier turns are identical before and after choosing an effort level.
- `session-registry.test.mjs` covers: send to a session without a process attaches once, also
  for two sends at the same time; `effort` reaches `start`; no `effort` means none.
- `git grep -n attachWithConsent app` prints nothing; no client code posts to `/attach` and
  no test stubs it (quote the search in the report).
- The standard checks. The orchestrator's Haiku smoke run (item 7) includes the resume step.

### G1 `proto: status study page` — Sonnet 5.5

- **Type:** none
- **Owns:** `brand/status-vocabulary.html`, `brand/prototypes.js`
- **After:** nothing

Work:
- Copy exactly one file from the abandoned branch (decision 20; this is the only approved
  use of that branch's content):
  `git show claude/maintainability-refactor-orchestrate-12fe5f:brand/status-vocabulary.html > brand/status-vocabulary.html`
- Add an "Amendments" block that shows `stopping` (tone of `working`) and `not started` (the
  `on disk` dot), marked as decided on 2026-12-13.
- Add the index entry.

No user gate: the values are confirmed (decision 18). The page is the rendered record.

**Acceptance:** `node brand/check-index.mjs` passes; the page opens with no console error and
no network request; the dot values match "Status vocabulary" above.

### G2 `proto: visual unification study` — Opus 5.5 — **user gate**

- **Type:** none
- **Owns:** `brand/visual-unification-study.html`, `brand/prototypes.js`
- **After:** G1 (both edit the index)

A standalone page (it imports no app source). For each concept: today's variants with their
values in code and where they are used, and one proposal.

The right-hand column comes from the source audit. Rows marked * were re-counted for this
plan; the others were not. The study re-measures every row and states its own numbers.

| Concept | Today, in code (audit) |
|---|---|
| Chevrons | five implementations: two rotated bars on the right; SVG on the left rotating 0→90°; SVG rotating −90→0°; CSS border; `+`/`−` glyph |
| Scrims and dialog surfaces | four scrim alphas between .55 and .80; three dialog surface and border pairs |
| Popover surfaces | menus `#1b242e` without border; context popover `#0b1016` with border; tooltip `#202b36`; 56 distinct `box-shadow` values across all CSS * |
| Disabled opacity | nine values from 0.24 to 0.65 * |
| Icon buttons | 18, 20, 22 and 24px; radius 2, 3, 6 and 50% |
| Badges and eyebrow labels | heights 16, 17, 22; letter-spacing 0.09em to 0.18em |
| Focus ring | `outline: 1px solid var(--accent)` in 46 places plus variants; nine distinct offsets * |
| List-row hover | four different backgrounds |
| Compact empty state | the crew rail's 12px/9.5px against the pane's 17px/11.5px (the pane sizes are settled by decision 16) |
| Scales | 16 font sizes, 13 radii, 17 z-index values, 10 breakpoints *; about 20 durations |

**Gate: the user approves or rejects each concept.** An approved concept is applied in W3.6.
A rejected or unanswered concept keeps its current per-site values behind the shared
component. Only W1.6 and W3.6 wait for this gate.

**Acceptance:** `node brand/check-index.mjs` passes; every row shows today's variants rendered
side by side with the proposal; no console error, no network request.

### G3 `proto: composer ring move` — Sonnet 5.5 — **user gate**

- **Type:** none
- **Owns:** `prototypes/composer-ring-move/`
- **After:** nothing

An interactive standalone prototype of the composer's compact bar and expanded card with one
context ring that is a single node. It shows two ways for the ring to get from the bar's left
slot to the action-row slot: a slide (FLIP) and a fade-out/fade-in, both at the existing 160ms.

**Gate: the user picks one.** W2.4 waits for it.

**Acceptance:** one ring node in the DOM in both variants; it works with mouse and keyboard;
no app source imported; no network request.

### Gate B0

After W0.1–W0.4 and W0.7 are committed: capture the baseline twice; the two captures must be
identical. This is baseline **B0**; it already contains the behaviour from W0.7. W0.5 and W0.6
start only now.

## Wave 0b — enabling splits

Two slices in parallel. They exist so that later waves have disjoint owners: today
`stories.tsx` (6,165 lines) and `styles.css` (4,389 lines) would force every UI slice through
one writer.

### W0.5 `mock: stories by lane` — Sonnet 5.5

- **Type:** pure
- **Owns:** `app/src/storybook/**`
- **After:** gate B0

Work:
- Split `stories.tsx` into `storybook/stories/{foundations,shell,rails,composer,transcript,minimap,overlays,controls}.tsx`
  following the ownership map, plus `storybook/stories/shared.ts` for the helpers used by more
  than one file. The context-ring story goes into `shell.tsx`.
- Each story file exports its stories and its coverage rows. The registry collects both with
  `import.meta.glob`, so a new story file needs no edit to a shared file. Ordering uses an
  explicit field, not file order.
- Story ids, routes, variants and embed URLs do not change.

**Acceptance:** baseline identical to B0; the set of story ids and the set of coverage rows
are unchanged (compare the lists before and after; do not rely on a count).

### W0.6 `app: stylesheet split` — Sonnet 5.5

- **Type:** pure
- **Owns:** `src/styles.css`, `src/layout.css`, every `components/*.css`, the new
  `src/styles/**`, the CSS import lines in `main.tsx` and in every component, and the two
  production-CSS import lines in `mock/MockSessionView.tsx`
- **After:** gate B0

Today the cascade order is implicit: `main.tsx` imports `App` before `styles.css`, so every
component stylesheet loads first and `styles.css`, `layout.css` and `buttons.css` load last
and win ties. Component files use doubled selectors (`.session-head.is-v08`,
`.composer.composer-card`) to beat them. **Keep that order exactly.**

Work:
- Create `src/styles/index.css`, imported once in `main.tsx`, that `@import`s every stylesheet
  in today's effective order. Remove every stylesheet import from component files.
- Split `styles.css` along its own section comments into one file per component or concept.
  Each new file takes the position its section had in `styles.css`; sections are not reordered
  or merged with the existing component file. Values do not change.
- Sections used only by `Transport`, `LivePanel` or `FocusMode` go to `styles/replay.css`.
- Create an empty `styles/tokens.css`, imported first, for W1.6.
- Load stylesheets under `components/ui/` through one `import.meta.glob` in `main.tsx` after
  `index.css`.
- Leave `mock/*.css` and `storybook.css` alone.

**Acceptance:**
- The CSS that `vite build` emits is byte-identical before and after, apart from the file hash.
- Baseline identical to B0.
- These pairs resolve as before (check the computed style at 1440, 800 and 480):
  `.btn-primary` (`min-width`, `font-weight`, fill); `.session-rail` (`position` at ≤1100px,
  drawer transform, z-index); `.session-workspace` and `.shell-body` (`grid-template-columns`);
  `.session-head` and `.composer` (padding, `align-items`); `.crew-card` at ≤900px (`flex`).

**Gate after wave 0:** baseline re-captured and identical to B0; `npm run check` and
`npm run test:ui` pass.

---

## Wave 1 — shared primitives, shared contract and the mock rebuild

Slices create new files, with three listed exceptions: W1.2 also owns `Tooltip.tsx`, W1.5 the
data and server lanes, W1.7 `App.tsx`. Each primitive ships unit tests and its own story file.

### W1.1 `app: status module` — Sonnet 5.5

- **Type:** none
- **Owns:** new `src/status.ts`, `components/ui/StatusDot.tsx`, `components/ui/status-dot.css`,
  their tests, `storybook/stories/ui-status.tsx`
- **After:** wave 0

Implements "Status vocabulary" above: the word tables, the mapping from internal values, the
`stopping`/`requesting` flags, the tone table, the dot with its small variant, the pill
colours. Does not import from components. Nothing adopts it yet.

**Acceptance:** a test asserts every internal session and task status maps to a word and a
tone; the story shows every word in both sizes; the existing baseline targets are identical.

### W1.2 `app: overlay primitives` — Opus 5.5

- **Type:** none
- **Owns:** new `src/ui/usePopover.ts`, `src/ui/useRovingList.ts`, `src/ui/overlay-registry.ts`,
  `components/ui/Modal.tsx` with its CSS, `src/hotkeys.ts`, their tests,
  `storybook/stories/ui-overlays.tsx`; existing `components/Tooltip.tsx`
- **After:** wave 0

Work:
- `usePopover`: placement with flip and clamp, one popover open at a time across all kinds,
  outside press, Escape, focus return to the trigger.
- `useRovingList`: arrow keys with wrap, Home/End, Tab closes.
- `Modal`: scrim, focus trap, initial focus, focus restore, Escape, and a `dismissOnScrim`
  prop so MCP consent can opt out (C6).
- `hotkeys.ts`: one registry for window-level key handlers with an explicit priority order.
  Escape resolves as modal, then palette, then composer, then picker (decision 8).
- `overlay-registry`: open overlays register themselves, and their portalled roots carry a
  `data-overlay` attribute. This replaces class-name whitelists (`.split-button-menu`,
  `.context-pop`, `.palette-backdrop`) in wave 2.
- `Tooltip`: add a way to attach hover and focus to the nearest focusable parent while the
  tooltip stays anchored to the child (decision 30). Existing call sites keep working.

**Acceptance:** tests for placement, one-open-at-a-time, Escape order, focus trap and restore;
the existing baseline targets, including the `Tooltip` stories, are identical.

### W1.3 `app: disclosure and icons` — Sonnet 5.5

- **Type:** none
- **Owns:** new `src/ui/useAnchoredDisclosure.ts`, `src/ui/useMeasure.ts`, and under
  `components/ui/`: `DisclosureHead.tsx`, `Chevron.tsx`, `icons.tsx`, `EmptyState.tsx`,
  `RangeField.tsx`, `Segmented.tsx`, with CSS, tests and `storybook/stories/ui-blocks.tsx`
- **After:** wave 0

Work:
- `useAnchoredDisclosure`: the open state, the pending-anchor ref and the layout effect that
  are copied six times today, built on `collapse-anchor.ts` (imported, not edited). The body is
  mounted on first open and hidden afterwards (decision 24), so expand state inside it survives.
- `DisclosureHead`: the head button with `aria-controls`, `data-block-head` and the chevron.
- `Chevron`: one component. Until G2 is approved it offers variants that reproduce today's
  five looks exactly.
- `icons.tsx`: attach, pause, resume, close, chevron, send, stop, mic, rail toggle. The context
  ring and the loader mark stay inline (decision 3).
- `EmptyState`: slots for illustration, label, title, note and steps. The default density uses
  the draft's sizes (decision 16); a `compact` density reproduces the crew rail's current
  sizes (decision 5) until G2 says otherwise.
- `RangeField`, `Segmented`: the field blocks repeated in `SettingsModal`.

**Acceptance:** each story shows the primitive next to today's markup for the same case and
the two are pixel-identical; the existing baseline targets are identical.

### W1.4 `app: follow and picker hooks` — Opus 5.5

- **Type:** none
- **Owns:** new `src/ui/useStickToBottom.ts`, `src/ui/useHoldPicker.ts`,
  `src/ui/usePeekablePane.ts`, `components/ui/PickerHud.tsx`, their tests,
  `storybook/stories/ui-picker.tsx`
- **After:** W1.2 (`hotkeys.ts`)

Work:
- `useStickToBottom`: one implementation with the 80px threshold and the resize and mutation
  observers that only the branch pane has today (C2).
- `useHoldPicker`: the hold-modifier number picker used by the session picker and the crew
  picker. Physical digit key from the number row and numpad, 0–9, multi-digit; with NumLock
  off the numpad keeps navigation; Shift+digit is not a digit (decision 7). The Alt crew
  picker behaves like the Ctrl session picker (decision 9). Registers through `hotkeys.ts`.
- `PickerHud`: the strip and badge copied in `SessionSidebar` and `CrewRail`.
- `usePeekablePane`: the stored flag plus transient peek written twice today.

**Acceptance:** tests for two-digit positions containing 0, layout-independent digits, key-up
ordering, and the Ctrl/Alt hand-off; the existing baseline targets are identical.

### W1.5 `app/server: shared contract` — Sonnet 5.5

- **Type:** none
- **Owns:** `app/shared/**` (new), `src/storage.ts`, `src/tool-kinds.ts`, `src/selectors/**`
  (new), and for adoption the data lane and `app/server/**`
- **After:** wave 0

Work:
- `app/shared/*.mjs` with JSDoc types (decision 31): effort levels and labels, permission
  modes and labels (main's wording), image MIME and extension tables, size and count limits
  including the server's 4 MB inline-image rule, API route builders, SSE message kinds, and
  the history-merge key (decision 12; adopted in W2.10 and W2.11).
- `src/storage.ts`: one registry of `skein.*` keys and one safe read/write helper with a
  replaceable backend, so fixture pages can use memory. Adopt it in `sessions.ts`,
  `settings.ts` and `layout.ts`.
- `format.ts` gets a copy of every formatter that lives in a component today (decision 6):
  context tokens, turn duration, relative age, megabytes and rates, bytes. Where two disagree,
  `format.ts` wins; values under 1,000 print plainly. The component copies stay until the
  owning lane adopts `format.ts` in wave 2.
- `src/tool-kinds.ts`: one tool classification (shell, file, …) and one `mcp__` normaliser for
  `format.ts`, the transcript and the minimap.
- `src/selectors/stats.ts`: header stats per decision 25.
- Delete `server/live-plugin.mjs` and `server/live-plugin.d.mts` (decision 1); nothing imports
  them.

**Acceptance:** baseline identical; `npm run check` passes; each shared table has exactly one
definition in the data and server lanes (`git grep` quoted in the report); unit tests for the
formatters and the stats selector.

### W1.6 `app: design tokens file` — Sonnet 5.5

- **Type:** pure
- **Owns:** `src/styles/tokens.css`
- **After:** gate G2

Names for spacing, radius, font size, z-index layers, durations and easing, focus ring,
disabled opacity and surface tiers, plus the status colours. Values are today's values; where
G2 approved a concept, the approved value is recorded as a comment for W3.6. No adoption.

**Acceptance:** baseline identical; every token has a name and a current value.

### W1.7 `app: extract app states` — Sonnet 5.5

- **Type:** pure
- **Owns:** `App.tsx`, new `components/shell/AppStates.tsx`
- **After:** wave 0

Extract the home state (`session-home`), the offline state and the opening state from
`App.tsx` into components that take data props, so the mock can mount them.

**Acceptance:** baseline identical; the three components take props only and read no store.

### W1.8 `mock: shared harness and fixtures` — Opus 5.5

- **Type:** none
- **Owns:** `storybook/harness.tsx`, `storybook/fixtures.ts`, `mock/data.ts`,
  `mock/crew-two-data.ts`, `src/thinking-fixtures.ts`, a new shared fixture kit
- **After:** W1.5 (storage backend)

Work:
- One fixture kit used by storybook and mock: merge the four event-builder sets and the
  duplicated data; type everything against the production types.
- **The network guard must be complete before any mock seeds a real store.** It covers
  `fetch`, `XMLHttpRequest`, `EventSource`, `WebSocket` and `sendBeacon`. Every store action
  that can reach the server is stubbed, including send (which resumes a session that has no
  process), steer and the queue drain.
  The audit found resume and steer unstubbed, reaching a real `POST …/send`; verify and close.
- Fixture pages use the in-memory storage backend from W1.5, so they never write real
  preferences.
- Stories seed `window.skeinStt` for dictation; the `dictationOverride` prop itself is removed
  in W2.3 (decision 13).
- Deterministic fixtures: no `Math.random` ids, a fixed clock, no user-home paths.

**Acceptance:** a test proves each guarded channel throws and each server-reaching action is
stubbed; storybook baseline identical; no `localStorage` write from a fixture page.

### W1.9 `mock: scenarios on real components` — Sonnet 5.5

- **Type:** visible (mock gallery only)
- **Owns:** `app/src/mock/**` except the W1.8 files
- **After:** W1.7, W1.8

Work:
- `MockSessionView`, `MockDraft` and `MockShell` are replaced by `SessionView`, `DraftView`,
  `SessionSidebar`, `AppTitlebar` and the W1.7 app states over seeded stores (C7).
- The subagent drill-in uses the real subagent pane, not `FocusMode`.
- Keep every `data-scenario` id, `data-view` and `data-action="advance"`; four UI tests drive
  the gallery through them. Scenarios also become addressable by URL.
- `MockCrewTwo` stays and is labelled as a study in its title and blurb (decision 22).
- Remove the hand-copied markup, the duplicated helpers, the retired `mock-minimap.css` (hand
  its import line in `main.tsx` to the styles lane), and the mock CSS that re-styles production
  classes.

Expected differences: the mock gallery shows what production shows (footers, the main crew
entry, the queue-paused menu item, banners). The report lists them per scenario.

**Acceptance:** `npm run test:ui` passes; no network request and no CLI process from any
scenario; production and storybook targets identical; the mock targets are re-captured and
their differences shown to the user.

### W1.10 `app/mock: replay as scenario` — Sonnet 5.5

- **Type:** pure for production
- **Owns:** `components/Transport.tsx`, `LivePanel.tsx`, `FocusMode.tsx`, `src/store.ts`,
  `src/live.ts`, `src/fixtures.ts`, `styles/replay.css`, the replay-only types in `types.ts`,
  `mock/replay/**` (new), the `publicDir` line in `vite.config.ts`
- **After:** W1.9

Work:
- Move `Transport`, `FocusMode`, `store.ts`, `src/fixtures.ts`, the replay types and
  `styles/replay.css` into `mock/replay/` and mount them as the mock scenario
  "Replay — recorded captures", labelled as a study (decision 1).
- Delete `LivePanel.tsx`, `live.ts` and their CSS.
- The scenario imports its capture files; it does not fetch them (mocks make no network
  requests). Remove `publicDir: ../fixtures` from `vite.config.ts`, so the fixture files stop
  being copied into the build.
- Update the coverage rows for the moved and deleted files.

**Acceptance:** `vite build` output contains no `.jsonl` or `.log`; the replay scenario plays a
capture with the network guard active; production baseline identical.

**Gate after wave 1:** baseline for production targets identical to B0; one Haiku smoke run.

---

## Wave 2 — adopt, lane by lane

Lanes run in parallel; slices in the same lane run in sequence. Each lane also adopts status,
icons, formatters, tooltip attachment and shared constants inside its own files, and updates
its own story file in the same commit.

Order inside the wave:
- W2.7 lands first. W2.1 and W2.3 replace class-name checks with the overlay registry, which
  only knows the menus and the palette once W2.7 has moved them onto the primitives.
- Shell: W2.1 → W2.2 → W2.14. Composer: W2.3 → W2.4. Transcript: W2.5 → W2.6 (minimap).
- W2.9 after W2.1: the shell passes picker state to the rails, and only one side of that
  interface changes at a time.
- W2.14 after W2.2 and W2.5: it wires the props W2.5 adds into the shell.

**Status colours in this wave.** A slice changes amber (`--run`) to the status tone only where
the element shows a status from the vocabulary: a dot, a status word, a status pill, a minimap
band. Every other `--run` use stays. Each report lists the `--run` uses it changed and the ones
it left, for the user's review at the wave gate.

### W2.1 `app/mock: one session header` — Opus 5.5

- **Type:** visible
- **Owns:** shell lane: `SessionView.tsx` and its split under `components/shell/`, `App.tsx`,
  `ContextRing.tsx`, their CSS, `storybook/stories/shell.tsx`
- **After:** W2.7

Work:
- One `SessionHeader` for the main pane and the subagent pane; the stats band is written once
  and reads the W1.5 selector (decision 25). Differences are data: breadcrumb, task status,
  stop button. One header instance; no hidden second header (FLIP constraint).
- The session-list toggle and the stop and truncation banners are visible in both panes (C2).
- Remove `ContextRing` from the header and delete the component, its CSS and its story (C5).
- Both panes use `useStickToBottom`; the pickers use `useHoldPicker`; window key handling goes
  through `hotkeys.ts`; `paletteIsOpen()` and the other DOM class queries in `App.tsx` use the
  overlay registry.
- The props passed to `SessionSidebar` and `CrewRail` keep their names and shapes.
- The subagent pane's hand-back is labelled `hand-back` or `background report` (decision 26).
- Expanding a row at the end of a conversation does not move the clicked row (decision 51).
- Split `SessionView.tsx` under `components/shell/` until no file is over the size budget.

Expected differences: the subagent pane shows the session-list toggle and banners and no
context ring; the subagent header's agents count follows decision 25; crew positions
containing 0 can be typed; the hand-back label.

**Acceptance:** the standard checks; one header node in the DOM in both panes and the same
node after switching panes; the diff contains only the expected differences.

### W2.2 `app/mock: draft shell state` — Opus 5.5

- **Type:** visible
- **Owns:** shell lane: the `SessionView` split, `DraftView.tsx`, `DraftEmpty.tsx`,
  `FirstTurn.tsx`, their CSS, `storybook/stories/shell.tsx`
- **After:** W2.1

Work:
- The shell takes data and capability props; no branch on "is this a draft" (C1). The 15-field
  `DraftShell`, the dummy `onInterrupt`/`onStopAll` and the `'__new__'` literals go away.
- A draft's status is `not started` (decision 15); its facts sit on the shared header's detail
  line (decision 4).
- Stop items stay visible and disabled through a capability (decision 17).
- The draft header shows "discard", which works as today, and next to it the crew pane button,
  visible but disabled through a capability (decision 44).
- Since W0.7 a draft and an opened session without a process are both "no process yet" for
  the effort control. Drive that by one capability, not by `draft` plus a second status test.
- `DraftEmpty` renders through `EmptyState` with the label, note and steps as slots. It looks
  the same as today; the live side follows in W2.14.
- Verify first, then fix or report: Ctrl+Alt+B in a draft toggles the stored crew state with no
  rail shown; the rail preference is overwritten at ≤1100px (`App.tsx:212–214` with
  `useStoredFlag`).

Expected differences: a draft's tooltip and context popover say "not started" instead of
"active"; the header detail line shows the draft facts; the draft header shows the
disabled crew pane button next to "discard".

**Acceptance:** the standard checks; no `draft ?` branch and no `isDraft`-style prop left in
the shell (`git grep` quoted in the report); the first prompt promotes the draft to a session
without remounting the shell (same header and composer nodes before and after, checked in the
Haiku smoke run); the diff contains only the expected differences.

### W2.3 `app/mock: composer split` — Opus 5.5

- **Type:** visible
- **Owns:** composer lane: `Composer.tsx` and its split under `components/composer/`,
  `ComposerDock.tsx`, `QueuePanel.tsx`, `ContextStatus.tsx`, `AttachmentStrip.tsx`,
  `CompactionStrip.tsx`, `composer-icons.tsx`, `composer-autosize.ts`, `queue-order.ts`,
  `useAttachmentTray.ts`, their CSS, `storybook/stories/composer.tsx`,
  `tests/slash-focus.test.mjs`, `src/queue-order.test.mjs`
- **After:** W2.7

Work:
- Split `Composer.tsx` (one 950-line function) under `components/composer/` into hooks and
  layers. The compact bar and the expanded card stay two cross-fading layers. Nothing in the
  split may prevent a later FLIP between a bar element and its card counterpart.
- The model indicator becomes its own component in the action row. A model picker is planned
  there and is not built in this plan.
- Remove test paths from production: `dictationOverride`, `attachmentOverride`, the
  `isFixtureMode()` call, the `ComposerDock` local queue fallback, the unused `data-*`
  attributes and the observer that feeds them. Verify first: the fallback is active on the
  draft route with an empty queue; confirm nothing visible depends on it.
- Class-name whitelists become the overlay registry; `ContextStatus` uses `usePopover`.
- Status words from `status.ts`; token counts through `format.ts` (decision 6); the attach
  tooltip is built from the shared limits. Verify first: which images take the inline path
  that the server limits to 4 MB, then make the tooltip state the real limits. An image that
  would exceed the 4 MB total of inline images per message is refused when it is attached,
  with the reason (decision 46).
- Queue (C8): fix the invalid `transition` on `.composer-queue-actions`; add
  `.composer-queue-steer` to the reduced-motion list; give the pause button a tooltip like its
  siblings; correct the stale "fixed 20px slot" comment. Re-read `AGENTS.md`, "Queue hover and
  drag handles", before touching this; row geometry must not change.
- **Send race (decision 35).** Check on this tree whether text typed, or attachments added,
  while a send is in flight are lost when the send returns (the send at `Composer.tsx:744–748`
  and the clear at `:709–721`). If it happens, clear only the text and attachment ids that
  were sent, with a test. If it does not, say so in the report and change nothing.
- Verify first: the context popover says "Put /compact in the composer" while the button runs
  `/compact`; make the copy match the behaviour.

Expected differences: queue row actions animate their width over 0.14s where they snap today;
the context ring prints `12k` and `1.2M` where it prints `12.3k` and `1.2m`; the pause button
has a tooltip; an image over the 4 MB inline total is refused when attached, with the reason.

**Acceptance:** the standard checks; queue row height and positions measured identical at
rest and on hover at 1440, 800 and 480; no `Override` prop and no fixture detection left in the
lane (`git grep` quoted); the send-race finding stated either way; the diff contains only the
expected differences.

### W2.4 `app/mock: single context ring` — Opus 5.5

- **Type:** visible
- **Owns:** composer lane (as W2.3)
- **After:** W2.3, gate G3

The context ring is one instance (decision 21): one persistent node rendered outside both
layers and positioned over the visible layer's slot. Each layer keeps an empty slot of the
ring's size, so neither layout changes. It is never re-parented and never remounts on fold.
The move uses what the user picked in G3. The popover's open state survives fold and expand.
Keyboard order must still follow the visual order in both states.

Expected differences: the ring moves as chosen in G3 where it cross-fades today.

**Acceptance:** exactly one ring node in the DOM in both states and during the transition; a
test asserts the node is the same object before and after a fold; tab order checked at 1440,
800 and 480; both layers' other pixels identical to the baseline at rest.

### W2.5 `app/mock: transcript blocks` — Opus 5.5

- **Type:** visible
- **Owns:** transcript lane: `Transcript.tsx` and its split under `components/transcript/`,
  `Handback.tsx`, `ThinkingBlock.tsx`, `CompactionSeam.tsx`, `StatusBadge.tsx`, `Markdown.tsx`,
  `markdown.ts`, `sticky-block-headers.ts`, `collapse-anchor.ts`, `tool-names.ts`, their CSS,
  `storybook/stories/transcript.tsx`, the three transcript UI tests, `src/tool-names.test.mjs`
- **After:** wave 1

Work:
- Split `Transcript.tsx` under `components/transcript/`, one file per block, with the grouping
  logic and the footer hover logic in their own modules. Existing exports keep their names.
- Every collapsible block uses `useAnchoredDisclosure` and `DisclosureHead`, including the task
  prompt toggle and the user clamp, which have no anchor today (decision 24).
- Card versus rollup is decided relative to the pane being viewed (C3): add an optional
  `baseDepth` prop that defaults to today's behaviour. W2.14 passes it.
- Nested lists get turn footers (C3).
- One task-prompt renderer, as a message (C3, decision 11): export a `TaskPrompt` block and use
  it in the task card. W2.14 uses it for the subagent pane's prompt.
- The empty branch renders `EmptyState` and takes its content through an optional `empty`
  prop that defaults to today's text. W2.14 passes the content (decision 16).
- Status words and dots from `status.ts`; the `async` tag means backgrounded only
  (decision 27); the card's hand-back labels per decision 26; turn duration through
  `format.ts`.
- One tool classification from `src/tool-kinds.ts`.
- Every block, including the hand-back, exposes `data-mm-*` hooks so the minimap needs no
  class names. Existing class names stay.
- One rule for disabled rows (see "Rules to add").
- Remove the dead `clampLines` prop, the unreachable empty-thinking marker and the unused
  default exports, after checking no other lane uses them. `data-mm-depth` goes in W2.6.
- Verify first, then fix or report: collapse-anchor and sticky-header math disagree about
  closed prompt toggles; a running tool row toggles `aria-expanded` with no body.
- Keep the class names in appendix A.

Expected differences: nested lists show turn footers; the task card shows its prompt as a
message; a turn footer reads `1.5s` where it reads `2s`; `done`/`launched` wording; the
transcript's empty text uses the draft's type sizes.

**Acceptance:** the standard checks; the three transcript UI tests pass unchanged; a tool
result expanded by the user stays expanded across collapse and expand of its group and its
turn; one node and one `id` per block; the diff contains only the expected differences.

### W2.6 `app/mock: minimap on hooks` — Opus 5.5

- **Type:** visible
- **Owns:** minimap lane: `SessionMinimap.tsx` and its split under `components/minimap/`, its
  CSS, `storybook/stories/minimap.tsx`, `tests/minimap-treatments.test.mjs`
- **After:** W2.5

Work:
- Split `SessionMinimap.tsx` under `components/minimap/`: classification, measurement, layout,
  preview, component.
- Read only `data-mm-*` and `data-block*` attributes; no transcript class names, no copy.
- Legend and band labels use the status words; colours come from the status tokens: running
  blue, launched violet where async is amber today (decision 10).
- Verify first, report only: scrolling triggers a full remeasure.

Expected differences: legend words (`launched` for `async`), the launched colour.

**Acceptance:** the standard checks; `minimap-treatments` passes; no transcript class name in
the minimap sources (`git grep` quoted); band positions measured identical to the baseline;
the diff contains only the expected differences.

### W2.7 `app/mock: overlays on primitives` — Sonnet 5.5

- **Type:** pure
- **Owns:** overlays lane: `HeaderAgentSelect.tsx`, `SplitButton.tsx`, `McpConsent.tsx`,
  `CommandPalette.tsx`, `commands/fuzzy.ts`, their CSS including the button styles,
  `storybook/stories/overlays.tsx`
- **After:** wave 1

`HeaderAgentSelect` and `SplitButton` use `usePopover` and `useRovingList`; `McpConsent`
(`dismissOnScrim={false}`) and `CommandPalette` use `Modal`; local `clamp` copies go;
`CommandPalette` takes status words from `status.ts`; chevrons and icons from `components/ui`.
The existing class names on the menus and the palette stay until W2.1 and W2.3 have landed.

**Acceptance:** the standard checks; baseline identical; opening one menu from the keyboard
closes any other; clicking the MCP consent scrim does not dismiss it; focus returns to the
trigger after each overlay closes.

### W2.8 `app/mock: settings and controls` — Sonnet 5.5

- **Type:** pure
- **Owns:** controls lane: `SettingsModal.tsx`, `DictationSetup.tsx`, `ModelSelect.tsx`,
  `EffortControl.tsx`, `MicButton.tsx`, `DictationControl.tsx`, their CSS,
  `storybook/stories/controls.tsx`
- **After:** wave 1

`SettingsModal` uses `Modal` (it gains focus restore and Escape from anywhere), `RangeField`
and `Segmented`; `DictationSetup`'s six near-identical panels become one component; its local
`formatMegabytes` and `formatRate` are deleted in favour of the `format.ts` functions W1.5
added (this slice does not edit `format.ts`); effort and permission options come from
`app/shared`; the dead `ModelSelect` `variant='draft'` goes. `ModelSelect`'s catalog loading
and option list stay separable from the Settings layout, because a model picker in the
composer is planned. The model catalog age uses the relative-only formatter and never turns
into a date (decision 47).

**Acceptance:** the standard checks; baseline identical; Escape closes Settings from any
focused control and focus returns to the opener.

### W2.9 `app/mock: rails on primitives` — Sonnet 5.5

- **Type:** visible
- **Owns:** rails lane: `SessionSidebar.tsx`, `CrewRail.tsx`, `AppTitlebar.tsx`,
  `SidebarToggle.tsx`, `PaneResizer.tsx`, `SessionLoader.tsx`, their CSS,
  `storybook/stories/rails.tsx`
- **After:** W2.1

Work:
- `SessionSidebar`: one row component for the draft row and session rows with a stable key and
  the session-row tooltip pattern (decision 29); status from `status.ts` and `StatusDot`; the
  rail's hide control is the icon toggle (decision 28); `PickerHud`; `EmptyState`.
- `CrewRail`: status words and dot, stats from the selector, `PickerHud`, `EmptyState` compact
  (decision 5), the `async` tag per decision 27; remove the mock-only copy.
- Props received from the shell keep their names and shapes. The legacy `onFocus` prop and the
  always-true `open` prop are removed in W4.1.

Expected differences: the rail shows the icon toggle where it shows the text "close"; crew
status words and colours follow the vocabulary; the draft row's tooltip sits on dot and title.

**Acceptance:** the standard checks; the draft row and the session row it becomes are the same
DOM node across the first send (checked in the Haiku smoke run); the diff contains only the
expected differences.

### W2.10 `app: sessions and model split` — Opus 5.5

- **Type:** none
- **Owns:** data lane (client): `sessions.ts` and its split under `src/sessions/`, `model.ts`
  and its split under `src/model/`, `models.ts`, `settings.ts`, `types.ts`, `format.ts`,
  `layout.ts`, `attachments.ts`, `transcript-attachments.ts`, new test files beside them
- **After:** wave 1

Work:
- **Tests first:** `buildModel` over the captures in `fixtures/*.jsonl`, `mergeEvents`, queue
  persistence and restore, `handleMessage`, `summarizeSession`, and the first send to a
  session without a process from W0.7 (consent gate, stale-consent retry, pending effort).
- Split the store factory in `sessions.ts` (861 lines) along its seams (transport, history
  merge, queue, compaction, MCP consent, draft and first turn, selectors) and `buildModel`
  (632 lines) into stages, behind unchanged exports. Mind the module-level state and the
  import-time side effects; the order of storage reads must not change.
- The data lane stops calling `isFixtureMode`; fixture pages use the storage backend. The
  export stays until W4.1, because the composer imports it until W2.3 lands.
- One task-status mapper. Today a notification status of `done` or `success` maps to failed
  (`model.ts:1479`) while `terminalStatus` maps it to completed. Fix and name it in the report.
- Adopt the shared history key on the client (decision 12).
- Unused exports and the unused `ReplayModel.result` are listed for W4.1, not removed here.

**Acceptance:** the new tests pass before and after the split with unchanged expectations
(apart from the named status fix); every export other lanes import still exists with the same
signature; baseline identical.

### W2.11 `server: helpers and contract` — Sonnet 5.5

- **Type:** none
- **Owns:** `app/server/**`
- **After:** wave 1

One `numberValue`, one JSON response helper that always sends `nosniff` and CORP, one
`readJson`, one `normalizePath`, one line parser, one text extraction with named variants.
Adopt the shared history key in `mergeHistory`, with a test for attachment-only turns
(decision 12). Lower the server typecheck ceiling.

**Acceptance:** `npm test` passes with the new test; each helper has one definition
(`git grep` quoted); the server typecheck count is lower than the ceiling and the ceiling is
updated; routes and response bodies unchanged (compare the fixture server's responses for the
index and one session before and after).

### W2.12 `mock: specimens on real classes` — Sonnet 5.5

- **Type:** visible (storybook foundations only)
- **Owns:** `storybook/stories/foundations.tsx`, `storybook/storybook.css`
- **After:** W2.1–W2.11, W2.14 and W2.15

The foundation specimens that use hand markup (typography, buttons, inputs, forms, status
dots) and the two stale ones (labels, rules) show real components and classes production
emits. Check coverage rows against `components/**`.

Expected differences: the foundation stories only; listed per story in the report.

**Acceptance:** no class in the foundation stories that production does not emit (`git grep`
quoted); every file under `components/**` has a coverage row; all other targets identical.

### W2.13 `docs: notes after wave two` — Haiku 5.5

- **Type:** none
- **Owns:** `notes/**`, `app/README.md`, `TODO.md`, `reports/**`
- **After:** W2.12

Update the notes, `app/README.md` and `TODO.md` where a slice changed what they describe, from
the slice reports. Regenerate the reports index.

**Acceptance:** both index checks pass; every file path named in a changed note exists; no
note deleted.

### W2.14 `app/mock: shell transcript wiring` — Sonnet 5.5

- **Type:** visible
- **Owns:** shell lane (as W2.2)
- **After:** W2.2, W2.5

Work:
- Pass `baseDepth` for the subagent pane, so a direct child renders as a card there (C3).
- The subagent pane's prompt uses the `TaskPrompt` block from W2.5 (C3).
- Empty states (decision 16): the shell passes one `EmptyState` content for a pane without
  messages. A draft shows illustration, the "draft" label, the title, the note and the steps.
  A live session without messages shows the same illustration, sizes and title, the note
  "Claude's reply, tool calls and subagents will stream here.", and no label or steps. The
  empty-state node is the same instance in draft and live.
- The two other texts ("No transcript messages on disk.", "No forwarded child messages.") use
  the same component, sizes and illustration, with their own text (decision 45).

Expected differences: direct children in the subagent pane render as cards; an empty live
session shows the illustration and the draft's title; the on-disk and subagent empty texts
use the draft's type sizes and illustration, with their own text.

**Acceptance:** the standard checks, including the fixture's empty session at 1440, 800 and
480; one empty-state node; the diff contains only the expected differences.

### W2.15 `app/mock: offline screen` — Opus 5.5

- **Type:** visible
- **Owns:** shell lane (as W2.2), and in the data lane only the connection code
- **After:** W2.14, W2.10

Work:
- W1.7 shows the offline screen in place of the home and opening states. This slice adds
  the offline message to a draft, in the empty area above the composer, with the composer and
  the typed text untouched. An open conversation stays readable; only the status in the
  titlebar shows the problem (decision 52).
- The app retries every few seconds while the server is unreachable, and the offline screen has
  a "Try again" button (decision 53). One retry at a time; it stops once connected, and the
  draft, the queue and the selected session survive it.
- Today a failed probe closes the event stream, sets `connection` to `unsupported`, and nothing
  connects again until the page is reloaded.
- The store's error text and the titlebar status say "npm run dev", which is wrong in the
  desktop app and contradicts the offline screen; both get a text that is true in both.
- While the server is unreachable the session list says "No sessions on disk yet.", which is
  false. It says that the sessions cannot be read (one text in `SessionSidebar`, rails lane).

Expected differences: the offline message in a draft, the "Try again" button, and the
automatic reconnect.

**Acceptance:** the standard checks; with the server stopped and started again, the app
behaves as decided without losing typed text; the diff contains only the expected
differences.

**Gate after wave 2:** the user reviews the re-captured baseline diffs for every visible slice
and the `--run` lists; one Haiku smoke run.

---

## Wave 2b — fixes decided at the gate after wave 2

W2.16–W2.20 in parallel, then W2.21, W2.22, W2.23, W2.26, W2.24 in sequence. Reference capture: `w2-g4`.

The user approved wave 2 on 2026-12-17. The one exception, the second line in a new session's
header, is decision 57 and done in W2.18.

### W2.16 `app/mock: transcript and crew fixes` — Opus 5.5

- **Type:** visible
- **Owns:** transcript lane; `crew-view.css`, `CrewRail.tsx`, `SessionRow.tsx`, `storybook/stories/rails.tsx`

Work:
- Decision 56: the left edge of a running task card and of a running crew card, and the
  "active" count above the crew pane, use the running tone of `status.ts`.
- Decision 58: when a second call turns a single tool row into a group and that row was opened by
  the reader, the group is open and the result stays visible. The row stays the same instance
  (no remount, no state in the key), opened or not, and the scroll position does not jump.
- "1 lines" becomes "1 line" (`Handback.tsx`, `transcript/ToolResult.tsx`), through one shared
  helper.

### W2.17 `app/mock: queue fixes` — Opus 5.5

- **Type:** visible
- **Owns:** composer lane; in the data lane the queue code (`sessions/queue*.ts`, `drain.ts`,
  `messages.ts`, `missed-events.ts`, `connection.ts`, `attachment-tray.ts`) and their tests

Work:
- Decision 61: editing a queued or failed prompt while the prompt field holds text or files first
  saves those as a paused item at the end of the paused group. Nothing is lost if saving is not
  possible yet (an upload is still running).
- The edited prompt's own files come back with its text (today they are lost).
- Pausing and resuming a prompt keeps its row instance.
- Files dropped on a draft or session that is just starting are kept.
- Decision 64: no waiting prompt is deleted when the process ends by itself, whether the page
  sees it live or learns of it after a connection break. "Stop all · drop queue" and stopping the
  process by hand delete them as today.
- Decision 59: after a break, nothing is sent by itself.

### W2.18 `app/mock: draft header and list texts` — Sonnet 5.5

- **Type:** visible
- **Owns:** shell lane; `SessionSidebar.tsx`, `AppTitlebar.tsx`; in the data lane `sessions/draft.ts`,
  `history.ts` and their tests

Work:
- Decision 57: the draft header has no second line. Its facts are in the title's tooltip, as in a
  session, and "discard" stands left of the numbers. At the first send nothing moves.
- After a refused first prompt the facts show the created session's id.
- A first prompt that is refused after its draft was discarded does not open the session.
- The first draft after loading gets the default folder when it arrives, unless the user has
  typed one.
- While the server cannot be reached, the list and the titlebar give no session count.

### W2.25 `app/mock: no second header line` — Sonnet 5.5

- **Type:** visible
- **Owns:** shell lane; `mock/MockCrewTwo.tsx`, `mock/mock-crew.css`, `storybook/stories/foundations.tsx`; the `.session-head-sub` rules in `styles/session-view.css`
- **After:** W2.18; in parallel with W2.21

The rest of decision 57: the subagent's detail line goes away as well. Its place in the tree,
status, model, effort, calls and duration are in the title's tooltip.

### W2.19 `server: lasting attachment store` — Opus 5.5

- **Type:** none
- **Owns:** `app/server/**` except `standalone.mjs`; `app/shared/attachments.mjs`, `routes.mjs`;
  `app/scripts/serve-fixture.mjs`

W5.1 is done here, with decisions 60 and 67 added:
- Uploads are kept in the user's application data folder, with what is known about them, and
  survive a restart of the server. An environment variable moves the folder; the fixture server
  and the tests never use the real one.
- An unsent file lies in a staging folder and moves into its session's folder on the first send.
  A file sent to another session is refused. Session ids are validated as UUIDs.
- Each Claude process gets one read-only rule for its own session's folder, no `--add-dir`.
- Files unused for 30 days are deleted at start and once a day. Two servers may run at the same
  time; neither deletes what the other uses.
- The page can ask for what is known about a list of ids, and for the bytes of a raster image.
  Nothing else is served, and only to the same origin.

**Acceptance:** tests for restart, staging, move, refusal, id validation, expiry and the image
route; verified live with Haiku that a second session cannot read the first one's file and that a
resumed session can read its own.

### W2.20 `electron: fixed port` — Sonnet 5.5

- **Type:** none
- **Owns:** `app/electron/**`, `app/server/standalone.mjs`

Decision 66. **Acceptance:** tested in the real desktop app with its own user data folder:
settings, a draft and a waiting prompt survive a restart; with the port taken the app still
starts and says so in its log.

### W2.21 `server: model and mode per session` — Sonnet 5.5

- **Type:** none
- **Owns:** `app/server/**`, `app/shared/permissions.mjs`, `app/scripts/fixture-stub/**`
- **After:** W2.19, W2.20

A send that starts the process accepts model and permission mode next to effort. A running
process can change model and mode (`set_model`, `set_permission_mode`); `bypassPermissions` is
refused there (decision 69). Both are read back, and the session's state carries them. A session
started elsewhere with a mode Skein does not offer can still be resumed.

**Acceptance:** tests for each path and refusal; verified live with Haiku.

### W2.22 `app/mock: session settings group` — Opus 5.5

- **Type:** visible
- **Owns:** controls and composer lanes; shell lane; in the data lane `start-settings.ts`,
  `session-effort.ts`, `process-settings.ts`, `draft.ts`, `settings.ts`, `models.ts`
- **After:** W2.17, W2.18, W2.21

Decisions 68 to 70: one component holds model, effort and permission mode. It is used in the
prompt field (draft, opened session, running session) and on the Settings page "New sessions".
The same rules apply to all three: before the process starts a choice goes into the start, after
that it changes the running process.

### W2.23 `app/mock: drafts and files after a reload` — Opus 5.5

- **Type:** visible
- **Owns:** composer lane; in the data lane `draft.ts`, `composer-text.ts`, `storage.ts`,
  `attachments.ts`, `attachment-tray.ts`, the queue code
- **After:** W2.22

Decisions 60 and 67: a draft returns with text, folder, model, effort, permission mode and files;
an open session returns with its unsent text and files; waiting prompts keep their files.
Removing a file, discarding a draft and deleting a waiting prompt delete the files on the server.

### W2.26 `app/server: remembered model and effort` — Sonnet 5.5

- **Type:** visible
- **Owns:** `app/server/**`, `app/src/sessions/start-settings.ts`, `app/src/sessions/session-settings.ts`,
  their tests, the matching stories and mock states
- **After:** W2.23

Decisions 73 and 74: a session whose process is not running starts its next process with the
model and effort it last used, unless the user chooses others. The prompt field shows them
before sending. They come from the last answer in the session's transcript (`message.model`,
`effort`), not the first; a value Skein does not know counts as not recorded and shows
"CLI default". After a process ends in this run of Skein, its last applied values are used.

**Acceptance:** tests for the transcript reading (last answer wins, unknown or missing values),
for the start (chosen beats remembered beats CLI default) and for what the field shows; verified
live with Haiku: a stopped session resumes with the remembered model and effort, also after a
restart of the server.

### W2.24 `docs: notes after wave 2b` — Haiku 5.5

- **Type:** none
- **Owns:** docs lane
- **After:** W2.26

Includes the `TODO.md` entry "desktop app without a port": IPC or an own address such as
`skein://app`, with the test results of 2026-12-17.

**Acceptance for each:** the standard checks; a test per fixed fault that fails without the fix;
the diff contains only the decided differences.

**Gate after wave 2b:** the user reviews before and after pictures and the changed behaviour.

The user approved wave 2b on 2026-12-18 (decision 76b); decisions 71 and 75 move to W3.0.
Wave 3 starts only after the approval.

---

## Wave 3 — CSS consolidation

W3.0, then W3.1 alone, then W3.2–W3.5 in parallel, then W3.6 and W3.7.

### W3.0 `app/mock: failed-row edit, menu stop keeps queue` — Sonnet 5.5

- **Type:** visible
- **Owns:** composer lane (`QueueRow.tsx` and the queue hooks), `src/sessions/queue-actions.ts`,
  `src/sessions/process-actions.ts`, their tests, the queue stories and mock states
- **After:** wave 2b

Decision 71: failed rows get an edit action, revealed with the group's other actions (AGENTS.md
"Queue hover and drag handles"); the prompt returns to the field with its text and files, and a
half-typed prompt there is first saved as a paused item at the end of the queue. Decision 75: a
stop from the command menu keeps the waiting prompts, paused ones too, and their files; only
"Stop all · drop queue" deletes them.

**Acceptance:** a test per decision that fails without the change; stories and mock show a
failed row's actions on group hover at 1440, 800 and 480; `app/README.md` and
`notes/QUEUE-IMPLEMENTATION.md` updated in the same slice by a docs hand-off.

### W3.1 `app: css order by lane` — Opus 5.5

- **Type:** pure
- **Owns:** `src/styles/index.css`, new per-lane import lists under `src/styles/`
- **After:** wave 2

Regroup the flat import list from W0.6 into one import list per lane, so each lane owns the
order of its own files. Where two lanes' files rely on their relative order, resolve it here
and name the selector pair in the report.

**Acceptance:** baseline identical; the selector pairs listed under W0.6 resolve as before.

### W3.2 `app: shell and rails css` — Opus 5.5

- **Type:** pure
- **Owns:** the stylesheets of the shell and rails lanes, their import list, `src/styles/base.css`
- **After:** W3.1

**Acceptance:** the shared acceptance stated after W3.5.

### W3.3 `app: composer css` — Sonnet 5.5

- **Type:** pure
- **Owns:** the stylesheets of the composer lane and their import list
- **After:** W3.1

**Acceptance:** the shared acceptance stated after W3.5.

### W3.4 `app: transcript and minimap css` — Sonnet 5.5

- **Type:** pure
- **Owns:** the stylesheets of the transcript and minimap lanes and their import list
- **After:** W3.1

**Acceptance:** the shared acceptance stated after W3.5.

### W3.5 `app: overlays and controls css` — Sonnet 5.5

- **Type:** pure
- **Owns:** the stylesheets of the overlays and controls lanes and their import list
- **After:** W3.1

Work for each of W3.2–W3.5, inside its own files:
- Merge the two files each component has since W0.6 into one; a selector is defined in exactly
  one file.
- Remove the specificity hacks and version names: `is-v08` (the class is removed from the TSX
  of the same lane in the same slice; these slices own that one-line TSX edit), `--btn10-*` →
  `--btn-*`, `--v07-ease` (now `--composer-ease`) → an easing token.
- Replace literals with tokens of the same value.
- Delete the lane's dead classes; prove each with a search quoted in the report.
- W3.5 merges the two `.btn` blocks; `.btn-primary` keeps its computed `min-width`,
  `font-weight` and fill.
- W3.2 keeps the drawer and grid behaviour listed under W0.6.

**Acceptance for each:** baseline identical; the stylelint baselines go down and are updated;
no selector of the lane is defined in two files (script output quoted).

### W3.6 `app: apply approved tokens` — Sonnet 5.5

- **Type:** visible
- **Owns:** `src/styles/tokens.css`, `components/ui/**` and every production stylesheet
  (decision 78)
- **After:** W3.2–W3.5, gate G2

Apply the concepts the user approved in G2, and only those, by changing token values and the
`ui` components' variants.

Expected differences: exactly the approved concepts; the report lists each with before and
after, measured on screen.

**Acceptance:** the standard checks; a rejected or unanswered concept shows no difference; the
diff contains only the approved changes.

### W3.7 `mock: stylesheet follow-up` — Sonnet 5.5

- **Type:** pure
- **Owns:** `app/src/mock/*.css`, `storybook/storybook.css`
- **After:** W3.2–W3.6

Mock and storybook CSS follow the renames from W3.2–W3.6.

**Acceptance:** baseline identical to the capture after W3.6; no reference to a removed class
or custom property (`git grep` quoted).

**Gate after wave 3:** the user reviews the W3.6 diffs.

The user approved wave 3 on 2026-12-18 as shown on the review page (21 before/after pairs), with decision 79a.

## Wave 4 — sweep and enforcement

In sequence.

### W4.1 `app: dead code sweep` — Sonnet 5.5

- **Type:** pure
- **Owns:** all of `app/src` (runs alone)
- **After:** wave 3

Unused props, exports, classes and CSS that the lane slices left or listed for this slice:
the `isFixtureMode` export, the always-true props (`SessionSidebar` `open`, `SettingsModal`
`open`), `CrewRail`'s legacy `onFocus`, the unused `ReplayModel.result`.

**Acceptance:** each removal is proven unused by a search quoted in the report; baseline
identical; `npm run check` and `npm run test:ui` pass.

### W4.2 `tooling: enforce checks` — Sonnet 5.5

- **Type:** none
- **Owns:** tooling lane, `.githooks/**`
- **After:** W4.1

Work:
- Turn the "Rules to add" checks into failing lint rules (listed with each rule).
- Make the duplication threshold, the size ratchet, the stylelint baselines and the server
  typecheck ceiling failing checks at the levels reached.
- A coverage check: every file under `components/**` has a coverage row.
- A check that reports selectors defined in two stylesheets, failing above a baseline of the
  cross-lane ones left by wave 3 (decision 77).
- `.githooks/pre-commit` (decision 37). `core.hooksPath` is already set to an absolute path
  inside the main checkout, so the hook starts working only once this branch is merged into
  `main`, and it then fires for **every** worktree of the repository. It must run the check of
  the worktree being committed, and it must do nothing when that tree has no `check` script.

**Acceptance:** `npm run check` passes; for each new lint rule, a deliberately wrong sample
fails it (shown in the report, not committed); the hook exits 0 in a tree without a `check`
script and fails a commit that breaks the check.

### W4.3 `docs: final pass` — Haiku 5.5

- **Type:** none
- **Owns:** docs lane
- **After:** W4.2

`TODO.md`, `README.md`, `app/README.md` (drop the stale test counts, keep the history), the
notes index, the reports index, and a report under `reports/` with what changed, per-slice
commits, and the before and after of the Appendix B numbers.

**Acceptance:** both index checks pass; every number in the report is produced by a command
quoted next to it.

### W4.4 `app: fix rule breaks` — Sonnet 5.5

- **Type:** pure
- **Owns:** the production files named below with their callers, `src/hotkeys.ts`, `src/format.ts`,
  `components/ui/**`, the stories that show them, and tests for them
- **After:** the gate after wave 4 (decision 81)

The 9 production entries of `scripts/baselines/lint-rules.json`: `useCardFold.ts` (document
press listener), `useDictation.ts` (two window key listeners), the inline icons of `MicButton`
and `SidebarToggle`, `CommandPalette` `mode`, `EffortControl` `variant`, and `toFixed` in
`minimap/rail-attributes.ts` (two). Each uses the shared implementation; none is renamed or moved
only to get past the check.

**Acceptance:** the 9 entries are gone from the baseline; baseline pictures identical; key and
press behaviour of the composer and dictation covered by tests that also pass on the old code;
`npm run check` and `npm run test:ui` pass.

The orchestrator then has `TODO.md` and the `AGENTS.md` exception updated (`docs:`).

**Gate after wave 4:** the user approved wave 4 (W4.1 to W4.3) on 2026-12-19, with decision 81a.

## Wave 5 — work that existed only on the abandoned branch (decision 35)

After wave 4. Each slice is implemented fresh on the new structure. The abandoned branch's
plan and report describe what was built; read them with `git show`, never cherry-pick.
W5.1 and W5.2 both touch the server and run in sequence; W5.3 runs beside them.

### W5.1 `server: per-session attachment folders` — Opus 5.5

Moved forward into W2.19 (decision 60). The text below is kept as its source; the lifetime of the
folders follows decision 67.

- **Type:** none
- **Owns:** `app/server/**`
- **After:** wave 4

Uploads land in `<runRoot>/staging/` and move into `<runRoot>/<sessionId>/` on first send. A
file sent to another session is refused. Session ids are validated as UUIDs. Each CLI process
gets exactly one read-only rule for its own folder and no `--add-dir`. The run root's lifetime
is unchanged. Recorded limits, to keep in the notes: `bypassPermissions` skips all checks;
macOS symlinked temp directories were not verified; a folder path with `( ) * ? [ ] { } !` or a
UNC path gets no rule.

**Acceptance:** tests for staging, move, refusal and id validation; verified live with Haiku
that a second session cannot read the first session's file.

### W5.2 `app/server: attachment-only titles` — Sonnet 5.5

- **Type:** visible
- **Owns:** `app/server/**`, and in the data lane only the title code
- **After:** W5.1

An attachment-only first prompt titles the session by file name: `name.txt`, `name.png`,
`name.png + 1 more`.

Expected differences: the session title in the rail and the header for attachment-only first
prompts.

**Acceptance:** a test per title form; checked at `/` and `?session=…` with the fixture's
attachment session; all other targets identical.

### W5.2b `app: send files without text` — Sonnet 5.5

- **Type:** visible
- **Owns:** the composer, its stories and tests; the send, draft and queue code in `app/src/sessions/**`
- **After:** W5.2

Decision 83. A prompt that has at least one uploaded file and no text can be sent, held and queued
like any other, in a new and in a running session.

Expected differences: the send button and its hint when a file is attached and the field is empty;
the title of a session that starts that way.

**Acceptance:** UI tests for a new session, a running session and a waiting prompt; a live check on
Haiku that Claude answers a message of only files; all other targets identical.

### W5.3 `app/mock: minimap edges and band` — Sonnet 5.5

- **Type:** visible
- **Owns:** minimap lane
- **After:** wave 4

Higher-contrast launched and running edges on agent bands, and a full-width hand-back band in
the agent colour with a hover preview and a legend row, in both panes. The minimap stays
mouse-only. The abandoned run reported about 3:1 against 1.2:1 for the edges; measure on
screen and report your own numbers.

Expected differences: the band edges, the hand-back band and its legend row.

**Acceptance:** the standard checks; `minimap-treatments` passes; the hover preview does not
change layout; measured contrast in the report.

### W5.4 `docs: record wave five` — Haiku 5.5

- **Type:** none
- **Owns:** docs lane
- **After:** W5.1–W5.3

Notes, `TODO.md`, the reports index. Record as still open and not decided: inlining small text
files.

**Acceptance:** both index checks pass; the attachment limits from W5.1 are in the notes.

**Gate after wave 5:** the user reviews the visible changes (titles, files without text, the
hand-back band).

---

## Wave 6 — independent review of the branch (added by the user on 2026-12-19)

After the gate after wave 5. Two reviewers on Fable 5.2 at high effort look at everything the
branch changed against `main` (`849e45e`), not only at the last slices. They start without the
orchestrator's opinion of the work, do not see each other's findings and change no file in the
repository. W6.1 and W6.2 run at the same time; only W6.2 runs UI tests.

### W6.1 `review: maintainability` — Fable 5.2, high effort

- **Type:** none
- **Owns:** nothing; writes its report to the scratchpad

Is the code easier to change than on `main`, and where is it not? Structure and module
boundaries, names, duplicate concepts, files split too far or not enough, state and data flow,
dead code, the stylesheets, the `AGENTS.md` rules and how well the checks enforce them, fixture
kit, stories and mocks, and whether the docs match the code.

### W6.2 `review: behaviour and tests` — Fable 5.2, high effort

- **Type:** none
- **Owns:** nothing; writes its report to the scratchpad

Does the app do what `main` did, plus the recorded decisions? Regressions, races, error paths,
process start and stop, file access and the local server's request checks, accessibility. Which
behaviour has no test, which tests would pass with the code broken (tried out on a copy in the
scratchpad), and which are unstable.

**Both reports:** every finding with file and line, how it shows, how sure the reviewer is and how
severe it is; what was looked at and what was not.

**After the reviews:** the orchestrator checks every finding in the code, removes what is wrong or
already decided, and gives the user one list ordered by severity, with a recommendation for each:
fix now, put into `TODO.md`, or leave. Nothing is fixed before the user has chosen. What is chosen
becomes W6.3 and following steps, with the usual checks.

### The chosen fixes (2026-12-19, decisions 87-98: all recommendations)

| Slice | Name | Model | Decisions |
|---|---|---|---|
| W6.3 | `app: stop and queue` | Opus 5.5 | 87, 91, 93, part of 92 |
| W6.4 | `server: resume mode, tests` | Opus 5.5 | 88, 92, 94, 96, part of 97 |
| W6.5 | `app: palette dot, leftovers` | Sonnet 5.5 | 89, part of 97 |
| W6.6 | `tooling: checks per file` | Opus 5.5 | 90 |
| W6.7 | `docs: wave six` | Sonnet 5.5 | 95, 98, part of 97 |

W6.3 to W6.5 run at the same time with disjoint files; W6.6 works on a copy and lands after them.

**Gate after wave 6:** dropped by the user on 2026-12-19, as a one-time exception to decision 48.
The one merge to `main` came on 2026-12-19, on the user's word (decision 49).

---

## Hand-offs across lanes

Sequence these; never share the file.

| From | To | What |
|---|---|---|
| W0.1 | owning lanes | path-qualified references to moved notes found in `app/` or `brand/` |
| W0.1, W0.2 | W0.7 | `app/README.md` and the notes that describe attaching; `tests/slash-focus.test.mjs` |
| W0.6 | mock | the two production-CSS import lines in `MockSessionView.tsx` (owned by W0.6 for that wave) |
| W1.9 | styles | the `mock-minimap.css` import line in `main.tsx` |
| any | tooling | a new dependency or npm script |
| any | styles | registering a new stylesheet in `styles/index.css` |
| W2.5 | shell (W2.14) | `baseDepth`, the `TaskPrompt` block and the `empty` prop |
| W2.3, W2.9, W2.10 | W4.1 | removing `isFixtureMode`, the always-true `open` props, `CrewRail` `onFocus`, unused exports |
| W2.x | mock | a scenario seed that must change with a component's props |
| W2.x | composer / transcript / minimap | a change to a class name pinned by that lane's test |
| W3.2–W3.5 | mock (W3.7) | class and custom-property renames that mock or storybook CSS refers to |

## Dependency summary

```
W0.2 ─┬> W0.4          G1 ─> G2 (user) ──────────────> W1.6 ───────────> W3.6
W0.3 ─┤                G3 (user) ─────────────────────────> W2.4
W0.1 ─┴> W0.7
  └── gate B0 ──> W0.5  W0.6 ── gate
W1.1  W1.3  W1.2 ─> W1.4
W1.5 ─> W1.8 ─┬> W1.9 ─> W1.10 ── gate
W1.7 ─────────┘
W2.7 ─┬> W2.1 ─┬> W2.2 ─┬> W2.14      (overlays, then shell)
      │        └> W2.9  │             (rails)
      └> W2.3 ─> W2.4   │             (composer)
W2.5 ─┬─────────────────┘             (transcript)
      └> W2.6                         (minimap)
W2.14 ─┬> W2.15                        (offline screen)
W2.10 ─┘
W2.8  W2.10  W2.11                    (controls, data, server)
  └── W2.12 ─> W2.13 ── gate
W2.16  W2.17  W2.18 ─> W2.25  W2.19  W2.20 ─> W2.21 ─> W2.22 ─> W2.23 ─> W2.26 ─> W2.24 ── gate
W3.0 ─> W3.1 ─> W3.2  W3.3  W3.4  W3.5 ─> W3.6 ─> W3.7 ── gate
W4.1 ─> W4.2 ─> W4.3 ── gate ─> W4.4
W5.1 ─> W5.2 ─> W5.2b     W5.3     then W5.4 ── gate
W6.1  W6.2 ─> W6.3  W6.4  W6.5 ─> W6.6 ─> W6.7 ─> merge to main on the user's word
```

## Bugs and unverified claims

Decision 34: fix in the slice that touches the code and name it in the report. "Verify first"
means the audit did not trace it end to end: reproduce it, then fix it or report that it does
not occur.

| Item | Status | Slice |
|---|---|---|
| `src/queue-order.test.mjs` cannot load on Node 22.17 | confirmed by running it | W0.2 |
| Crew picker cannot type positions containing 0 | confirmed in code | W1.4, W2.1 |
| Notification status `done`/`success` maps to failed | confirmed in code | W2.10 |
| Queue pause button has no tooltip; steer missing from the reduced-motion list | confirmed in code | W2.3 |
| Collapse-anchor and sticky-header math disagree on closed prompt toggles | from the audit, verify first | W2.5 |
| A running tool row toggles into no body | from the audit, verify first | W2.5 |
| Rail preference overwritten at ≤1100px | two code sites match, verify first | W2.2 |
| Ctrl+Alt+B toggles the stored crew state in a draft | from the audit, verify first | W2.2 |
| Attach tooltip promises 10 MB per image; server rejects more than 4 MB inline | limit confirmed, inline path untraced, verify first | W2.3 |
| Context popover copy contradicts what its button does | handler confirmed, copy unverified, verify first | W2.3 |
| Escape on the hover-opened context popover also folds the composer | from the audit, verify first | W1.2, W2.3 |
| Send race: input lost while a send is in flight | not checked on `main`, verify first | W2.3 |
| Scrolling triggers a full minimap remeasure | from the audit, verify first; report only | W2.6 |
| `send` does not retry a stale MCP consent answer; only attach and create do | confirmed in code | W0.7 |
| A queue action on a stopped session drops the queue; on any session without a process it posts `/send` with no consent | both branches confirmed in code, triggers untraced | W0.7 |
| A resume passes no `--model`; the composer shows the disk model until applied settings arrive | confirmed in code; effect unverified, report only | W0.7 |
| Loading a session can run `claude --version` for the context-window cache | call path read, cache conditions untraced; report only | W0.3 |

## Rules to add (W0.1)

Proposed text for `AGENTS.md`. Each rule names how it is checked. Lint rules are added in W4.2;
until then the reviewer applies them.

### One concept, one implementation
Before writing a component, hook, formatter, label table, icon or constant, search for an
existing one and use or extend it. Two things that are the same to the user are one
implementation with data props. A second implementation needs the user's approval and a line
under "Approved exceptions".
Check: the duplication report; the single-source lint rules below.

### Single sources
| Concept | Lives in | Lint rule |
|---|---|---|
| Status words, tones, dots | `src/status.ts`, `components/ui/StatusDot` | no `Record<SessionStatus` or `Record<TaskStatus` label tables elsewhere |
| Numbers, durations, sizes, dates | `src/format.ts` | no `toFixed`, `toLocaleString` or `Intl.*Format` in components |
| Icons | `components/ui/icons.tsx` | no `<svg>` elsewhere, except the approved exceptions |
| Popovers, modals, disclosures, scroll-follow, pickers | `src/ui/`, `components/ui/` | no `document.addEventListener('pointerdown'` or `'keydown'` in components |
| Window-level keys | `src/hotkeys.ts` | no `window.addEventListener('key…'` elsewhere |
| `localStorage` | `src/storage.ts` | no `localStorage`/`sessionStorage` elsewhere |
| Effort levels, permission modes, MIME tables, limits, routes, history key | `app/shared/` | no second definition (duplication report) |
| Tool classification | `src/tool-kinds.ts` | reviewer |

### Change the concept, not the site
A change to shared behaviour, copy, colour or spacing is made in the shared implementation. If
you find yourself editing one of several similar places, stop: unify them first or ask. The
slice report lists every consumer.

### Props describe data and capability, never identity
No `mode`, `isDraft`, `isSubagent`, `isBranch` or `kind` prop that switches markup or behaviour
by which screen the component is on. Pass what is available (`canStop`, `context`, `footers`)
and let missing data render as `—`. A `variant` or `density` prop is allowed only on
`components/ui/*` for a visual size.
Check: a lint rule on those prop names outside `components/ui/`.

### No test paths in production components
Production code does not detect storybook, mock or fixture mode, takes no `*Override` prop and
carries no fallback for stories. Stories and mocks seed the real stores through the shared
harness.
Check: lint bans reading `storybook` or `mock` from the URL outside `main.tsx`, and prop names
ending in `Override`.

### Mocks mount production components
A mock or story does not re-implement production markup. A deliberate study says "study" in
its title and lives under `mock/replay/` or is listed under "Approved exceptions". The mock
gallery and the storybook make no network request and write no real preference.
Check: the coverage check; the harness guard test.

### Mock first, then production (reworded, decision 22)
Explore a visual or structural change in a standalone page under `brand/` or a prototype under
`prototypes/` first. The mock gallery shows production components in seeded scenarios; it is
not where a change is explored. Do not change production structure because of a study unless
the user approves moving it into the app.

### State changes keep the instance
A state change moves or restyles an existing instance; it never mounts a second copy and never
remounts. React keys come from the domain id, never from the state. An element is not moved by
switching a portal target. This keeps FLIP animations possible.
Check: the reviewer counts DOM nodes per logical item and compares node identity across the
transition the slice touched.

### Viewing never starts a session
Selecting, opening or reloading a session starts or resumes no Claude session process and
opens no consent sheet. Only sending a message does (decision 39). Check: a registry test, and
no call to the attach or send path from selection or load code.

### One rule for disabled controls
Use the real `disabled` attribute. Use `aria-disabled` with a guard only when the control must
stay focusable to explain why it is unavailable, and then give it a tooltip that says why.

### Tooltips need a focusable host
A tooltip opens on hover and on keyboard focus. Attach it to a focusable element; for text
inside a button, attach to the button.

### CSS
One stylesheet per component; a selector is defined in exactly one file. Components do not
import stylesheets; the order is fixed in `styles/index.css`. Colours, spacing, radii, font
sizes, z-index, durations and focus rings come from tokens. No version names in class or
property names.
Check: the stylelint baselines; a script that reports selectors defined in two files.

### Size budget
A file stays under 400 lines and a function under 150. Files over the budget are listed in a
baseline and may not grow; a new file must comply.
Check: the size ratchet.

### Delete what you replace
When code is superseded, remove the old code, its CSS, its props and its comments in the same
slice, or list what was left and why in the report.

### The check must pass
`npm run check` passes before a slice is reported done. Do not weaken a rule, threshold,
baseline or test to get there; ask.

### Know what you are changing
Before planning or delegating, run Step 0 of this plan: your branch is based on the tip of
`main`, the main checkout is clean, and you say so. A stale copy is not a place to work.

### Approved exceptions
- Queue rows reveal grip and actions on group hover inside a row whose parent keeps its size.
- The MCP consent dialog cannot be dismissed by clicking the scrim.
- The subagent pane has no composer and therefore no context-window indicator.
- A nested entry list inside a task card is indented; the indent belongs to the card.
- Inline `<svg>` for the context ring (`ContextStatus`) and the loader mark (`SessionLoader`).
- The composer's compact bar and expanded card are two layers that cross-fade; they hold
  different controls. Anything shown in both is one instance.
- Truncated plain text with no focusable parent has a hover-only tooltip.
- Two mock items are studies and are not built on production components: the scenario
  "Replay — recorded captures" (`mock/replay/`) and `MockCrewTwo`.

## Open points for the user

None at the moment. The next question is number 100.

## Appendix A — selectors pinned by the UI tests

These constrain every slice until the tests are changed by their owning lane.

| Test | Lane | Selectors and hooks |
|---|---|---|
| `assistant-turn-collapse` | transcript | `.assistant-turn-head`, `.assistant-turn-body`, `.turn-footer`, `.tool-group`, `.tool-expanded`, `.tool-row`, `.session-minimap`, `.is-empty`, `.block-chev`, `aria-controls` on the head |
| `task-prompt-sticky` | transcript | `.task-card`, `.task-toggle`, `.task-prompt-toggle`, `.task-head`, `.tool-group-head`, `.transcript-scroll`, the `.stuck`/`.sticky`/`.expanded` classes, sticky `top` |
| `tool-group-state` | transcript | `.tool-group`, `.tool-group-head`, `.tool-group-pinned`, `.tool-group-pinned-head`, `.tool-row`, `.tool-name`, `.tool-head`, `.tool-expanded`, `.has-error`, `[data-pinned]`, `[data-probe-*]`, `.mock-playground-last` |
| `minimap-treatments` | minimap | `.session-minimap` and its `-message`, `-band`, `-tick`, `-container-outline` classes, `.is-empty`, `dataset` fields, the `skein.settings` key, `mapMode` |
| `slash-focus` | composer | `.composer-input`, `.composer-card`, `.draft-empty-title`, the `window.__skeinSlashEvents` probe |
| all mock-driven tests | mock | `[data-scenario="running" \| "minimap-combined" \| "thinking-playground"]`, `[data-view="mixed"]`, `[data-action="advance"]` |

Four of the five tests drive `/?mock=1`; none exercises a live session with messages.
`slash-focus` skips its `?session=` checks silently when the machine has no session; from W0.3
on, run it against the disk fixture. Its two `/attach` stubs go away in W0.7.

## Appendix B — numbers at `3d6cac2`

For the final report's before and after.

| Measure | Value |
|---|---|
| Files over 400 lines (`app/src`, `app/server`, `app/electron`) | 32 code files, 41 with stylesheets |
| `SessionView.tsx` / `Composer.tsx` / `Transcript.tsx` / `SessionMinimap.tsx` | 1,411 / 1,130 / 1,738 / 2,173 lines |
| `sessions.ts` / `model.ts` | 2,876 / 1,627 lines; store factory 861, `buildModel` 632 |
| `styles.css` | 4,389 lines |
| `stories.tsx` | 6,165 lines; 45 stories (`grep -cE '^    level:'`); coverage rows 40 by the audit, 41 by a grep for `status:` lines |
| Raw colours outside token definitions | 826 occurrences, 470 distinct |
| Font sizes / radii / z-index values / breakpoints | 16 / 13 / 17 / 10 |
| Session-status word tables / pulse keyframes for status dots | 5 / 5 |
| Unit tests | 25 pass, one file fails to load |
| Mock scenarios in hand-copied shells | 11 of 16 (from the audit) |
