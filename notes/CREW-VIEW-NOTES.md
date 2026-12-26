# Inline crew view switcher

Status: implemented; committed as `4c40754`. The shell landed first; the
transcript unification is the second half (data/renderer half committed as
`e9058ec`, branch view in `4c40754`). No paid model calls. All stop/attach/settings
requests in the browser checks were stubbed with Playwright routes; the app read
existing on-disk sessions only.

## Files

- `app/src/App.tsx` — removed `focusTaskId`, the `FocusMode` import/render and the
  session-change reset effect. SessionView is still keyed by session id.
- `app/src/components/SessionView.tsx` — owns `selectedTaskId`; renders the main
  pane and subagent pane in the same center container. The branch now uses the
  shared `Transcript` with `entries`, `leading` and `footers`; the prompt is a
  synthetic user block in the entry list, followed by the hand-back; branch
  header with the main session title and an inline task breadcrumb, scoped
  stats/ring, scoped STOP, branch minimap and branch footer; bottom-start/follow;
  main STOP and composer stop handlers.
- `app/src/components/CrewRail.tsx` — main session entry first, tree-ordered task
  rows with depth indentation, active/selected highlight, optional cost/agents.
  Legacy `onFocus`/no-session props remain for the mock gallery.
- `app/src/components/Transcript.tsx` — the one transcript renderer. Accepts
  `entries` and `leading`; the leading slot renders inside `.entry-list` before
  the entries, with no turn or footer, and still renders when the branch has no
  entries. `TextEntryView` is exported for the branch prompt. (Committed as
  `e9058ec`.)
- `app/src/model.ts` — task-scoped `model`, `effort`, `costUsd`, `context`,
  stable `spawnOrder`; parent link recovery; explicit-cost helper `getTaskCost`;
  `buildBranchTurnFooters` with the same run boundaries as the root. (Footer
  helper committed as `e9058ec`.)
- `app/server/session-loader.mjs` — drops the CLI's exact
  `[Image: original …]` coordinate note from main and child user entries; images
  still render from the tool result. (Committed as `e9058ec`.)
- `app/src/components/crew-view.css` — pane swap, crew main row, branch
  title row and inline breadcrumb (fixed title-row height, 26px subline floor,
  single-line kicker, current-crumb truncation), ring mute, branch footer and
  responsive rules. The header prompt line, the old branch lead/empty wrappers
  and `.crew-branch-title` are removed.
- `app/src/components/FocusMode.tsx` — left in place only because the off-limits
  mock gallery imports it. No production route imports or renders it.
- `CREW-VIEW-NOTES.md` — this file.

## Behaviour

### Selection

`SessionView` keeps `selectedTaskId: string | null`; `null` is main. Crew rows and
the transcript task-card `open` control select a task. Selecting a nested task
shows that branch. `App` keeps `<SessionView key={session.id}>`, so a session
switch remounts the view and resets selection to main.

### Crew rail

The rail is unchanged in width/resizer behaviour. Its list starts with the main
session row, then `local_agent` tasks in tree order (parent before children,
stable `spawnOrder` within siblings). A task row is padded by
`(depth - 1) * 14px`; depth 2 renders at 23px padding (9px base + 14px). The
selected row is highlighted and marked `aria-pressed`. Status, tokens, calls,
duration, cost (when an explicit cost exists), nested-agent count (>1) and the
existing summary/progress lines are shown. The empty state still sits under the
main row.

### Main pane preservation

The main pane stays mounted inside the same center container and is hidden with
`hidden`/`display: none` while a branch is selected. The composer, attachment
tray, queue and transcript scroller therefore keep their state. Returning to main
restores text, uploaded attachments and queued messages. The main minimap is
also still mounted and remeasures when shown again.

### Subagent view

The branch view is a full center pane and uses the same `Transcript` renderer as
main:

- Header: status pill, provider, task id, depth, subagent type; the **main
  session title** in the same `.session-title` style as main; the task path
  breadcrumb `main / parent / current` inline on the right of that title;
  read-only model and effort; real token/call/duration values when available;
  scoped cost/messages/agents/turns; crew toggle; scoped STOP.
  There is no prompt line in the header and no second title/breadcrumb row.
- Body: `.transcript-scroll` with one `Transcript`, plus a real
  `SessionMinimap`. The branch entry list order is **prompt, hand-back, entries**:
  1. the task prompt as a `TaskPrompt` block, the same block the task
     card uses, with no clamp;
  2. the existing `Handback` (labelled `hand-back`, or `background report` for a
     backgrounded agent) when
     the task has a summary;
  3. the child entries.
  The prompt and handback are direct children of `.entry-list`; they are branch
  content, scroll with the transcript, and are never in the header. The prompt
  is absent only when `task.prompt` is empty; the handback only when there is no
  summary.
- Footers: one turn footer after each assistant run, using
  `buildBranchTurnFooters` so run boundaries match the root. The left side shows
  the task's real model and effort; duration, finish and cost are `null` and
  render as `— · — · —` because a child JSONL has no `result` events. No parent
  totals are borrowed.
- Bottom start/follow: selecting a branch sets the stick flag and scrolls to the
  bottom after render (rAF). New entries follow while the reader is at the
  bottom; scrolling up stops following. A `ResizeObserver` also keeps the bottom
  while stick is true when lazy Read previews or disclosures change the height,
  so an image loading after selection cannot strand the view above the end.
- Empty branches still render the minimap track and the prompt/handback leading
  content. The empty state is the shared `Transcript` one.
- Footer: task id, cost (`—` when unknown), branch event count, tools, status,
  subagent type. No fake totals.
- No composer and no main queue panel. The branch view has no `nested` prop,
  `.is-nested` class or branch-only indentation; block markup, typography,
  hover/focus reveals and minimap behaviour are identical to main.

There is no overlay, back button or close button. The crew main row, breadcrumb
and crew task rows are the navigation.

### Header title and inline breadcrumb

Main and branch headers share the title style, not just a similar one:

- `.crew-title-row` wraps the title and `nav.breadcrumbs.crew-breadcrumbs` in one
  baseline-aligned flex row (`gap: 10px`, `min-width: 0`). The row has the exact
  title line height (`height: 1.25em`, `font-size: 17px`; `15px` under 720px),
  so the breadcrumb's smaller line box cannot make the row taller.
- The title is the session title from the session list in **both** views:
  `.session-title` at 17px/1.25, ellipsized, with the full text in `title=`.
  `.crew-branch-title` and its 15px rule are gone. The task description remains
  in the breadcrumb, the crew rail and the branch `aria-label`, so no task
  identification was removed.
- The breadcrumb is `flex: 0 0 auto; min-width: 0; max-width: 50%; margin: 0;
  flex-wrap: nowrap; white-space: nowrap; overflow: hidden; font-size: 9.5px`.
  It sits on the title baseline to the right of the title. The title is the
  ellipsis target; the path gets its content width up to the 50% cap. `main` and
  ancestor crumbs keep their labels (`flex: 0 0 auto`); only the current crumb
  shrinks and ellipsizes (`flex: 0 1 auto`). Separators never wrap. `main` and
  ancestor crumbs are buttons; the current crumb is a `span` with
  `aria-current="page"`.
- The branch subline (`.crew-branch-sub`) is one non-wrapping line with a 26px
  `min-height`. 26px is the measured height of main's subline, whose effort rail
  is 26px tall. The branch kicker is also a single non-wrapping line.
- The result is constructed parity, not a closer match: kicker 17px + title row
  21.25px + 4px gap + 26px subline = 72.25px of header content in both views.
  With the 11px/10px padding and 1px border (and, at ≤900px, the 9px column gap
  plus 35px stats row), `.session-head` is identical at every tested width.

### STOP

- Subagent STOP calls `stopTask(session.id, task.taskId)` only. The button is
  disabled for a completed/failed/queued task and shows `stopping…` while the
  request is in flight. A refusal/error is shown in a branch banner.
- Main process STOP first sends `stopTask` for every running `local_agent`, then
  performs the existing `stop(session.id)` process kill.
- Composer `stop turn` sends the task stops, then `interrupt(session.id)`.
- Composer `stop all` sends the task stops, then `stopAll(session.id)` (interrupt
  plus queue drop).
- If `state.perTaskStop` is false, main STOP skips per-task stops, uses the
  existing whole-stop path and shows
  `per-task stop unavailable · stopping the whole process|turn`.

The task-stop calls are not made for completed tasks. The CLI treats an unknown
task id as a successful no-op; the UI only enables scoped STOP for a task the
model still reports active.

### Scoped stats and data sources

| Stat | Source | Unknown |
| --- | --- | --- |
| model | last child `assistant.message.model`, or `task_started.model` | `—` |
| effort | child assistant `perTurnEffort` (fallback `effort`) | `—` |
| cost | explicit `cost_usd`/`costUsd`/`total_cost_usd` on task usage or a sidechain result | `—` |
| messages | branch text entries after model dedupe | `0` |
| turns | assistant runs in branch entries | `0` |
| agents | task subtree size including the selected task | `1` for a leaf |
| tools | task usage `tool_uses`, else branch tool/task entries | never fabricated |
| events | loaded events parented to the task (`parent_tool_use_id` / `task_id`) | `0` |
| context | none; the subagent pane shows no context value and no ring | — |
| turn footer model | shortened task model (`shortenModelName(task.model)`) | `—` |
| turn footer effort | `task.effort` | `—` |
| turn footer duration / finish / cost | child JSONL has no per-turn result; always `null` | `—` |

Costs are never derived from tokens. No cost field exists in the on-disk
sessions used for verification, so every branch cost is `—`. Branch turn
footers deliberately show `—` for duration, finish time and cost rather than
borrowing the parent's session totals or inferring a clock from message
timestamps; the child model and effort are real task values.

## Verification

### Build

`cd app && npm run build` passes (`tsc --noEmit` + Vite).

### Transcript unification (second half), 1440 and 800

Standalone app served from `app/dist` on 4173 after `npm run build`. The 4173
server was restarted so the committed child-loader change was live. Harness:
`verify.py` in `%TEMP%\opencode\transcript-unify-ui\`; 166 checks, 0 failed.

#### `…000000000011` (two agents), both widths

- Both branches use one `.transcript` with one `.entry-list`; no `.is-nested`,
  and the branch is not a bare `EntryList`. Padding/border/margin left of the
  entry list are all `0px`, same as main.
- Branch order is the synthetic user prompt (first child), the hand-back (second
  child), then child entries. The prompt's first ~180 characters match the
  `task_started.prompt`; the hand-back matches the `task_notification.summary`.
  There is no `.crew-branch-prompt` anywhere in the branch header.
- One footer per assistant run, including a tool-only run. Each footer follows
  its run's last entry, turns are ordered 0..n-1, the left group is
  `claude · fable-5.2 · medium` (real task model/effort), and the right group is
  `— · — · —` (`textContent` is `—·—·—`; the separators' visual spacing comes
  from padding).
- Branch minimap is present; `data-minimap-content` equals the scroller's
  `scrollHeight` (725px in the short row-a branch), so the prompt, handback,
  entries and turn footer are all inside the measured content. The prompt is
  measured as a user block (2 messages: prompt + tool block in row-a).
- Selecting a branch lands at the bottom: `scrollTop 0 + clientHeight 725 =
  scrollHeight 725` for the short branch. Scrolling up is not forced back; the
  follow effect and `ResizeObserver` both check the same stick ref.
- Hovering the message, the 5px gap below it, and the empty 22.5px footer slot
  each reveals the footer. Footer top stayed at 444.25px and the entry-list
  height/scrollHeight did not change; 0 `data-minimap-*` mutations and the
  minimap attributes were identical before/after.
- Returning to main restores the main pane, root footers and main header
  height. Main has no handback direct child and no indentation.
- 0 console/page errors; 0 horizontal overflow at 1440 and 800.

#### Header height before/after the prompt removal

Measured with the same session and branch (`Create row-a.txt`) against the
pre-change build on 4174 and the new build on 4173.

| Viewport | Main header | Branch before | Branch after | Before − main | After − main |
| --- | --- | --- | --- | --- | --- |
| 1440×900 | 94.25px | 114.25px | 99.25px | +20.00px | +5.00px |
| 800×900 | 138.25px | 158.25px | 143.25px | +20.00px | +5.00px |

The removed prompt row was 10px tall plus a 5px top margin (15px). The remaining
5px is task meta: the branch breadcrumb row (`margin-top: 4px`, 17px tall)
versus main's cwd/effort sub-line. No prompt pixels remain in the header. This
table is historical; the title/breadcrumb change below removes the last 5px.

#### Header title/breadcrumb parity (current build)

In this section `s11` is session `…000000000011` and `s13` is session `…000000000013`.

Chromium/Playwright against the standalone build on 4175, 1× DPR. Each branch
was opened from the crew rail and returned to main through the breadcrumb
`main` button. Heights are `getBoundingClientRect().height`.

| Viewport | Main head | s11 branch A | s11 branch B | Δ branch − main | Workspace top main/branch |
| --- | --- | --- | --- | --- | --- |
| 1440×900 | 94.25px | 94.25px | 94.25px | **0.00px** | 138.25 / 138.25px |
| 1280×900 | 94.25px | 94.25px | 94.25px | **0.00px** | 138.25 / 138.25px |
| 800×900 | 138.25px | 138.25px | 138.25px | **0.00px** | 182.25 / 182.25px |

Returning to main gave the same 94.25/138.25px and the same workspace top; the
branch-to-main-to-branch-to-main sequence never moved either value. s13's real
`Prune the orchard rows` branch also measured 94.25px at 1440 and 1280 and
138.25px at 800, with the same workspace tops (0.00px delta). The 900px and
720px breakpoint edges were checked as well: 901/900/721px all measured 94.25px
or 138.25px with 0.00px delta, and 720/700px measured 134.75px in both views
(15px title, 18.75px title row).

Inside the branch header at all three widths:

| Part | 1440 | 1280 | 800 |
| --- | --- | --- | --- |
| title row | 714.95 × 21.25px | 554.95 × 21.25px | 768.00 × 21.25px |
| title | 568.78 × 21.25px (A/B) | 408.78 × 21.25px | 621.83 × 21.25px |
| breadcrumb | 136.17 × 12px (A/B) | 136.17 × 12px | 136.17 × 12px |
| title / crumb baseline | 93 / 93px | 93 / 93px | 93 / 93px |
| subline | 26px | 26px | 26px |
| kicker / stats | 17 / 35px | 17 / 35px | 17 / 35px |

The title and crumb baselines are measured with a zero-size inline-block probe,
not estimated from line boxes. The current crumb is the only shrunk breadcrumb:
at 1440 the long nested path (client-side route fixture, detailed below) gave a
357.47px nav (50% cap of 714.95px) with the current crumb at 185px client /
484px scroll; at 800 the nav was 384px (50% of 768px) and the current crumb
212px / 484px. `main` and `Prune the orchard rows` stayed at their full 22px and
122px labels. The long title truncated with an ellipsis; the path did not wrap.
There was no second row at 800 with the longest available title and breadcrumb.

Hovering and focusing the `main` and ancestor crumbs left the header, nav,
crumb and workspace bounding boxes byte-identical (no height or width shift).
228 checks, 0 failed, 0 console/page errors, 0 page horizontal overflow.

Screenshots: `%TEMP%\opencode\header-height\` (`s11-{1440,1280,800}-main.png`,
`…-branch-a.png`, `…-branch-a-hover.png`, `…-branch-b.png`,
`s13-{1440,1280,800}-main.png`, `…-branch-prune.png`, `…-branch-nested.png`,
`report.json`).

The nested fixture is browser-only: the `/api/sessions` list and s13 detail
responses were intercepted to add a depth-2 task under the prune task with a long
description and to lengthen the session title. No session file or server data
was changed, and no model/CLI call was made.

#### `…000000000013` — long branch (`Prune the orchard rows`), 1440

- 202 entry-list children, 1 assistant run (all tool/assistant blocks, then one
  trailing system-notification user block that has no assistant response, so no
  footer after it). 1 footer, left `claude · fable-5.2 · medium`, right
  `— · — · —`.
- Branch minimap window mode: content 21,962px, viewport 725px, 7 messages,
  194 bands; content equals scrollHeight.
- Selection landed at the bottom (`scrollTop 21,237 + 725 = 21,962`) and the
  footer hover kept its top at 783.28px with 0 minimap mutations.
- DOM-growth stick probe (no data change): appending 400px while at the bottom
  moved scrollTop 21,237→21,637 and kept distance 0; after scrolling up 1,000px,
  appending another 400px left scrollTop at 20,877 (distance 1,400).
- Click → branch rendered in 1.27s (headless, local data); 0 horizontal
  overflow, 0 console/page errors.
- Trailing system notification is branch content after the last assistant run;
  it is not an assistant run, so a footer after it would be wrong.

#### `…000000000020` — `Label the tree photos`, 1440

- 246 entry-list children, 6 assistant runs → 6 footers; left model/effort real,
  right all `—`.
- Zero `[Image: original …]` user blocks (the child loader drop is live); 34
  Read image previews still render, 0 missing previews. Main has 0 annotated
  user blocks and 47 previews.
- The prompt is the first block; the hand-back is second; entry list has no
  indentation. The branch minimap: content 29,423px = scrollHeight, 31 messages
  (6 user blocks), 212 bands, window mode.
- Lazy previews grow the content after the selection frame. The first rAF put
  the scroller at 28,218px, then the 4 near-bottom images added 480px; the
  ResizeObserver re-pinned it to 28,698px (`+ clientHeight 725 = 29,423`).
- 0 horizontal overflow, 0 console/page errors.

#### Empty branch (client-only response probe, no disk change)

Removed row-a's child events from an intercepted `…000000000011` response. The
branch still renders the shared `Transcript`: the prompt (user block) and
hand-back are the two direct `.entry-list` children, followed by the shared
empty state (`No forwarded child messages.`). 0 turn footers; minimap content
725px = 725px client height; one user block; no console errors, no overflow.
Screenshot: `s11-1440-branch-a-empty.png`.

#### Screenshots

`%TEMP%\opencode\transcript-unify-ui\`:

- `s11-1440-main.png`, `s11-1440-branch-a.png`, `s11-1440-branch-a-hover.png`,
  `s11-1440-branch-a-empty.png`, `s11-1440-branch-b.png`,
  `s11-1440-main-return-*.png`
- `s11-800-main.png`, `s11-800-branch-a.png`, `s11-800-branch-b.png`,
  `s11-800-main-return-*.png`
- `s13-1440-main.png`, `s13-1440-branch-prune.png`,
  `s13-1440-branch-prune-hover.png`
- `s20-1440-main.png`, `s20-1440-branch-label.png`
- `report.json`, `header-measure.json`, `stick-probe.json`

### Earlier shell checks

The sections below are from the first (shell) half and remain the record for
selection, rail, STOP, scoped stats, session switching and the nested fixture.

#### `…000000000011`, 1440 and 800

- Crew list: main first, then both agents (3 entries). Main selected initially.
- Opening via a transcript task-card `open` and via a crew row both swapped the
  center to the branch.
- Branch header showed title, `main / Create row-a.txt`, model
  `claude-fable-5-2`, effort `medium`, cost `—`, messages 0, agents 1, turns 0,
  a muted/track-only context ring, crew toggle and scoped STOP.
- Main pane hidden; composer not visible; branch minimap present; branch footer
  showed `cost — · 6 branch events · 1 tool · done`.
- Composer draft text, one uploaded attachment and one queued message all
  survived branch → main. The queue item was still visible after return.
- Crew toggle in the branch header and `Ctrl+Alt+B` both hid/revealed the rail.
- Main header was absent in the branch view, so only the scoped STOP was
  presented.
- 0 console errors, 0 horizontal overflow at 1440 and 800.

#### STOP dispatch (stubbed, no paid calls)

- Subagent: only `stopTask a0000000000000001`; no `interrupt`, no process `stop`.
- Subagent refusal: 502 produced `stubbed control refusal` in the branch banner.
- Main process STOP: `stopTask …0001`, `stopTask …0002`, then `stop`; no
  `interrupt`.
- Stop all: both task stops, then `interrupt`; no process `stop`.
- Stop turn: both task stops, then `interrupt`; no process `stop`.
- `perTaskStop: false`: no task stops, process `stop`, banner
  `per-task stop unavailable · stopping the whole process`.

#### `…000000000013` (long, 19 subagents), 1440

- Crew list: main + 19 agents (20 entries), main first.
- Selected `Prune the orchard rows`: branch scroll height 20,393px against 710px
  client height; minimap reported 7 messages, 194 bands, window mode; cost `—`,
  messages 6, agents 1, turns 1; footer `537 branch events · 194 tools · done`.
- `Check the harvest list` (sonnet) showed model `claude-sonnet-5-5`, effort
  `medium`, cost `—`, and a muted ring because this capture has no window for
  that model.
- Clean single-page load was ~3.0s; the consolidated harness measured ~4.6s with
  its route setup. No horizontal overflow and no console/page errors.

#### Session switch

Selecting `f0e1d2c3-0000-4000-8000-000000000009` remounted SessionView, returned
to main, cleared the branch and showed the empty crew state under the main row.

#### Nested indentation

The on-disk `…000000000013` metas are all `spawnDepth: 1`, so a client-only fixture was
injected into the `…000000000011` response: one `task_started`/`task_notification`
pair under `Create row-a.txt` with `spawn_depth: 2` and `parent_task_id`.
Result:

- nested row padding-left `23px`, label `DEPTH 2`, ordered directly under its
  parent;
- breadcrumb `main / Create row-a.txt / Nested review`;
- model `—`, effort `—`, cost `—`, messages 0, turns 0, muted ring;
- empty branch state with the hand-back report and a real empty minimap track.

No disk or server data was changed.

#### Hover and minimap

- Turn footer hover set `data-revealed="true"` without changing its y position or
  height (22.5px slot preserved), and cleared on leave.
- Wheel over the main minimap moved the transcript scroller.
- Branch minimap measured real branch blocks and used window mode for long
  branches.

#### Earlier shell screenshots

`%TEMP%\opencode\crew-view\`:

- `1440-main.png`, `1440-branch.png`
- `800-main-final.png`, `800-branch-final.png`
- `s13-1440-main.png`, `s13-1440-branch-final.png`
- `1440-nested.png`

## Limitations / follow-ups

- On-disk subagent cost is unknown in both test sessions; the UI correctly shows
  `—`. The code supports explicit cost fields if a CLI capture provides them.
- Branch turn footers always render duration/finish/cost as `—`. A child JSONL
  contains no `result` events, so there is no per-turn duration, clock or cost to
  read; the parent's session totals are deliberately not borrowed. Model and
  effort are real task values.
- `…000000000011` dedupes the child’s final text into the hand-back report, so the
  branch has 0 text messages and 1 tool. That is the actual branch content, not a
  missing panel. The header's `messages`/`turns` stats count branch entries only,
  not the synthetic prompt or hand-back, so they can read 0 above a visible
  prompt.
- `…000000000013`'s prune task ends with a system-notification user block after the last
  assistant run. That block has no assistant response and therefore no turn
  footer; a footer there would describe a run that does not exist.
- Live append/follow was not exercised with real new entries against a static
  on-disk session. A DOM-growth probe on the prune branch (appending a 400px block, no data
  change) verified the observer path: at the bottom, scrollTop moved
  21,237→21,637 and stayed at distance 0; after scrolling up 1,000px, appending
  another 400px left scrollTop at 20,877 (distance 1,400). The React follow
  effect remains wired to the branch entry count, and scrolling up clears the
  same stick flag.
- The branch header is now the same height as the main header (0.00px at 1440,
  1280 and 800) because the title row is fixed to the title line height (21.25px)
  and the branch subline has the same 26px floor as main's effort rail. The
  breadcrumb is inline, so it has no row of its own. The task description is
  no longer the header title; it remains in the breadcrumb, rail and branch
  `aria-label`.
- Many `…000000000013` child token/duration usages are absent from the parent
  tool_result, so tokens/duration show `—`; calls fall back to branch tool entries
  (for example 194 calls on the prune task).
- The real `…000000000013` capture has no depth-2 metas. Nested indentation,
  breadcrumb and unknown-ring states were verified with the client-only injected
  task above.
- `FocusMode.tsx` remains in the tree only for the dev-only `?mock=1` gallery,
  because `app/src/mock/**` is off-limits and `MockGallery` imports it. The
  production `App` has no import or render of it. If the mock must also stop
  rendering the overlay, update `MockGallery`/`FocusMode` in a follow-up.
- Subagent STOP shows the in-flight `stopping…` label and an error banner, but no
  persistent success toast. A successful stop is confirmed by the CLI’s
  `task_updated`/`task_notification` events changing the task status.
- The main minimap remains conditional on the main transcript having entries
  (existing behaviour). The branch minimap is always rendered, including for an
  empty branch.
- The main pane is hidden rather than unmounted; this is deliberate to preserve
  composer, attachment, queue and scroll state. Its minimap is also kept
  mounted and remeasures on return.
