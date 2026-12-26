<!-- report: {"title":"Final shell parity","blurb":"The final v08/v09 header and composer pass plus the shell follow-up: five right-aligned metrics, flat 22px toggles and agent menu, icon-only mic, 9px type floor, configurable transcript/composer widths, 38-story storybook and production mock shell.","tags":["session-shell","composer","storybook","mock","verification"]} -->
# Final shell parity

Date: 2026-12-06

Implementation: `3702e16` — `app: finish the session header and composer
parity pass`.

Follow-up: `a2df48d` — `app: finish shell type and form parity`.

Composer cleanup: `19ee525` — `app: drop the idle dictation row from the composer`.

Studies: `67d9ddf` — `proto: study mic states and metric icons`.

Related commits: `7cbd3c1` makes storybook/mock parity a project rule;
`c87d2f0` adds the standalone bash-mode composer study.

| Commit | Scope |
|---|---|
| `3702e16` | Final v08/v09 shell parity: five metrics, 22px toggles, branch ring/stop, composer tail/context popover, 50vh reserve. |
| `a2df48d` | Shell type and form parity: icon-only mic, flat toggles and agent menu, 9px floor, transcript/composer width sliders, full-text queue rows, tool spinner, 38-story storybook and 99-check mock. |
| `67d9ddf` | `button-styles.html#v10` mic states and the `metric-icons.html` study (recommendation 01 monoline technical); 30 prototypes. |

This report records the final shell state after the v08 header and v09 composer
work. The product surface is in [`app/README.md`](../app/README.md); the file
map, historical measurements and superseded 80vh notes are in
[`UI-V08-NOTES.md`](../notes/UI-V08-NOTES.md).

## What changed

- **Main header.** Metrics are exactly `cost`, `tokens`, `turns`, `msgs`,
  `agents`, with label/value right-aligned. Tokens sum result-event usage when
  available, otherwise fall back to `model.context.used`; unknown is an em dash.
  The left 22×22 `SidebarToggle` is first, the title and agent selector follow,
  and the right 22×22 `SidebarToggle` replaces the crew text button. The main
  header has no context ring/status and no stop split.
- **Branch header.** Keeps the 24px `ContextRing`, its tooltip and a plain
  per-task stop. Branch tokens use `getTaskUsage(task)?.total_tokens`, then the
  task context meter. A branch has no composer.
- **Titlebar.** `AppTitlebar` is extracted. A loaded session omits its rail
  toggle because the session header owns it; draft, home and opening keep a
  titlebar rail toggle.
- **Composer.** The compact 44px bar shows a leading ellipsis plus the measured
  tail of a long prompt. An 18×18 `ContextStatus` ring around the status dot, in
  the compact bar and expanded action row, opens a portalled popover with
  status, used/window/percent, session title, model, effort and a `compact`
  action. `compact` inserts `/compact`; it never sends.
- **Input and persistence.** `AppSettings.sendShortcut` defaults to
  `ctrl-enter` (Cmd on macOS) and can be set to `enter`; Shift+Enter always
  adds a newline. Composer and DraftView honor it. Drafts and queues persist per
  session under `skein.draft.v1.<session>` (and `__new__`) and
  `skein.queues.v1.<session>`; reload restores queues without sending, turns
  `sending` into `queued` and keeps a failed error. Fixture modes never touch
  these keys.
- **Queue.** Queue-level hover reveals all pending-row actions; keyboard focus
  still reveals them. Reorder is live in place with no insertion line. Internal
  drags use `application/x-skein-queue`, so the attachment tray ignores them and
  a queue drag no longer says folders are unsupported. Real folder drops still
  do.
- **Loading and reserve.** The app-spool `SessionLoader` is used while a session
  is read from disk: 32px inline SVG, 1.6s linear, paused under reduced motion.
  The transcript reserve is a fixed 50vh.
- **Storybook and mock.** Storybook was 37 stories / 31 `COVERAGE` files at
  `3702e16` (38 / 32 after the follow-up below) with main/branch/loading
  SessionView variants and a web/app surface toggle for Electron-only dictation.
  `MockSessionView` renders the production v08/v09 shell over fixtures, with no
  footer, no API call and inert send/stop.

## Verification (at 3702e16)

| Check | Result |
|---|---|
| `npm run build` | exit 0; `tsc --noEmit` plus Vite 6.4.6; 124 modules |
| `node --test server/attachments.test.mjs server/per-task-stop.test.mjs` | **14/14** pass |
| Header | 22×22 rail toggle first; crew toggle last in the desktop stats row and in the identity-row right slot at 480; metrics right-aligned in the exact order cost, tokens, turns, msgs, agents; stats right-flushed at 800 and 480; no main ring/stop; branch ring and per-task stop present |
| Composer | 760px cap; 44px compact bar; long-prompt tail with leading ellipsis; 30px queue rows; queue list max 104px |
| Context popover | 272×183 at desktop; 252×183 at 480; fixed and portalled, no layout shift |
| Floating shell | fixed 50vh reserve (450px at 900, 600px at 1200); 0-gap dock/tint; 16px before minimap and scrollbar |
| Storybook | 37 stories (8 foundations / 13 controls / 8 composites / 8 views) and 31 `COVERAGE` files at this pass; now 38 / 32 |
| Mock gallery | 39 checks at this pass; now 99 |

Checks were run against the running app, the storybook at
<http://localhost:5173/?storybook=1> and the mock gallery at
<http://localhost:5173/?mock=1>. The parity pass made no model prompt, session
spawn or provider call.

## Follow-up (2026-12-06)

Implementation: `a2df48d` — `app: finish shell type and form parity`. The mic and
metric-icon studies are `67d9ddf` — `proto: study mic states and metric icons`.
This section records the committed follow-up.

- **Mic and flat controls.** `MicButton` is a 24×24 icon-only hold-to-talk
  control with a 14px glyph and no text: flat idle, red recording fill/border/
  glyph + 4px corner dot/glow, amber loading/finalizing, red error, static dot
  under reduced motion. `DictationControl` and `DraftView` use it; the old text
  “mic” button is gone. `SidebarToggle` is flat in every state (transparent
  border/background, accent icon/bar when pressed, tint only on hover/press).
  `HeaderAgentSelect` has a flat trigger and the flat 300px 10d menu
  (`#1b242e`, no border, no shadow).
- **Type floor.** Production app and mock gallery use 9px; 0 production
  declarations under 9 and 0 rendered text nodes under 9 at runtime; 67 mock
  declarations were raised. Storybook chrome remains smaller.
- **Widths.** Settings → General has Transcript width (40–90rem, default
  58.75rem/940px) and Composer width (30–70rem, default 47.5rem/760px), both
  0.25rem-step sliders with a rem + px readout. `--transcript-width` and
  `--composer-width` drive the shell with 940/760 fallbacks; values apply after
  Save, persist and reset. 50rem/800px and 40rem/640px render visibly.
- **Composer and queue.** No separator above the action row. Queue rows render
  the full prompt text and truncate by CSS: at a 760px card row 734×30, text 660
  at rest / 563 with actions; at 480 row 458×30, text 384 / 287. A running tool
  gets a 10px spinner in a fixed 12px slot; `aria-busy` and reduced-motion pause;
  header stays 28px.
- **Measurements.** Header 40 / 70 / 68px at 1440 / 800 / 480 with five metrics
  on one right-aligned row and no overflow; composer action row 690×32 / 666×32
  / 364×109.
- **Storybook and mock.** 38 stories / 32 `COVERAGE` files (9 foundations / 13
  controls / 8 composites / 8 views). Forms is a new Foundations page (9
  inputs, 3 ranges, the real dropdown, checkbox, segmented group, attachment
  chips; no `/api` or external request). DictationControl is idle/recording/
  loading/error/first-use; MicButton is a parent row. Mock is 99 scenario/view
  checks with 0 overflow, 0 console/page errors, 0 `/api/`, 0 POSTs; the draft
  has the icon-only disabled mic slot.
- **Studies.** `brand/button-styles.html#v10` adds the 24px mic states, a 30px
  comparison and a local toggle. `brand/metric-icons.html` studies four icon
  families in 12×12 slots at 48px/76px headers and recommends **01 monoline
  technical**; `brand/prototypes.js` now lists 30 prototypes. The bash study
  remains 04 prefix block.

Verification at `a2df48d`:

| Check | Result |
|---|---|
| `npm run build` | exit 0; `tsc --noEmit` plus Vite 6.4.6; **126 modules**, 3.58s |
| `node --test server/attachments.test.mjs server/per-task-stop.test.mjs` | **14/14** pass |
| Storybook | 38 stories / 32 `COVERAGE`; 9 / 13 / 8 / 8 |
| Mock gallery | 99 checks; 0 overflow, 0 console/page errors, 0 `/api/`, 0 POSTs |
| Type scan | 0 production declarations under 9; 0 runtime; 67 mock declarations raised |

No model prompt, session spawn or provider call was made by the follow-up pass.
Screenshots were taken in the session temp folder; the routes are the durable
reference.

## Composer cleanup (2026-12-06)

Implementation: `19ee525` — `app: drop the idle dictation row from the composer`.

- **Idle mic.** `DictationControl` renders the status row only for live phases
  (loading, listening, finalizing, error or a model warning). At idle the
  composer and draft show the 24×24 icon alone; the hold/release instruction
  remains in the button title and accessible name. There is no visible
  “hold to dictate · Ctrl+Space” row.
- **No separator.** `.composer-actions` carries an explicit `border-top: 0`;
  the prompt body and the attach/model/effort/mic/send row share one surface
  with spacing only. Computed border is 0px.
- **Mock and storybook.** The mock draft drops its idle “browser” row and shows
  the disabled icon-only mic. Storybook fixtures and DictationControl notes now
  describe idle as the icon alone; live phases still add the aria-live row.
- **Recording.** The same 24×24 button takes the proto treatment: red fill,
  border and glyph, with the 4px corner dot at 3px/3px and the `mic-dot-pulse`
  animation; reduced motion stops the pulse.

Verification at `19ee525`:

| Check | Result |
|---|---|
| `npm run build` | exit 0; `tsc --noEmit` plus Vite 6.4.6; **126 modules** |
| `node --test server/attachments.test.mjs server/per-task-stop.test.mjs` | **14/14** pass |
| Composer, app surface, story 800 | card 748px; action row **722×32**; mic **24×24**; no idle bar; action-row border **0px**; no overflow |
| Composer, app surface, story 480 | card 428px; action row **406×32**; mic **24×24**; no idle bar; action-row border **0px**; no overflow |
| Recording specimen | mic **24×24**; fill `#1d1113`; border `#5b2b2f`; glyph `#ff9b9b`; dot **4×4** at 3px/3px; pulse animates |
| Web surface | dictation stays hidden; no `/api` request |
| Storybook / mock | 0 console/page errors; 0 `/api/` requests |

No model prompt, session spawn or provider call was made by this cleanup.

## Bash study

`brand/bash-mode.html` is a standalone study, not production. It presents six
signals for a prompt that starts with `!`: 01 baseline/no signal, 02 status dot,
03 left rail, 04 prefix block, 05 command strip and 06 full-card tint. The
recommendation is **04 prefix block**: a structural terminal slot at the start
of the prompt row plus a mode line. No app component reads the study.

## Open gaps

- The main-header stop split was removed by request, so no header or composer
  control kills the process. Stop turn/stop all remain in the composer; process
  stop remains in the command palette's stop/close commands and in the store.
- `compact` inserts `/compact`; it does not send.
- Queue steer is still move-to-front, not a mid-turn provider write.
- Real project MCP server execution remains unexercised.
- The queue list caps at 104px; more than three 30px rows scroll.
- Restored attachment ids are valid only for the current server run; a server
  restart leaves ids that fail at send.
- The session mock's agent selector opens the existing `FocusMode` overlay;
  selecting main closes it because the mock has no branch view.
- Windows `chmod` for MCP temp configs remains best-effort.
