# UI v08/v09 + project MCP consent — implementation notes

Status: landed 2026-12-05/06. This is the implementation and verification note
for the live session shell after the v08 header, v09 composer, tool groups,
user-row gutter, floating shell, family-10/10g/10d controls and project MCP
consent gate. Read it with [`app/README.md`](../app/README.md); the README describes
the product surface, this file records the file map, the measured result and the
open gaps.

No application code was changed by the documentation slice that wrote this file.

## Commits

| Commit | Scope |
|---|---|
| `0307f0d` | `app/server: gate project MCP servers behind consent` — server inspection, create/attach gate, renderer sheet, stored approvals. |
| `9d7528a` | `app: group tool calls and restyle user rows` — render-time tool groups, user gutter, minimap group mapping and turns-only preview suppression. |
| `b2b18e6` | `app: add family-10 buttons and queue-first composer dock` — global `.btn` restyle, `SplitButton`, `ComposerDock`, send/stop split. |
| `c920301` | `app: move the session header to v08` — v08 band, `HeaderAgentSelect`, status-dot ring, header stop split, footer removal. |
| `e33e899` | `app: show effort pending state in the composer dock` — `effortPending || settings.saving`; the rail disables and reads `checking…` while saving. |
| `0d4b1b1` | `app: gate send-triggered session resume on MCP consent` — a send that would resume a stopped/on-disk session asks for consent before the POST. |
| `d6ad350` | `app: pin tool failures and fold long user turns` — collapsed tool groups with visible pinned failures, one assistant divider, left-aligned/folded user rows, TaskCard order, full command section. |
| `2b11860` | `app: float the composer and remove the session footer` — absolute composer overlay, fixed 80vh transcript reserve, zero-gap tint, `SessionFooter` deleted. |
| `7d8f533` | `server: keep attachment roots alive and retire stale transports` — root recreation, clear LiveErrors, WeakMap/once/503 transport retirement, 4 attachment tests. |
| `1aa83ea` | `app: rebuild the composer as the v09 queue card` — queue inside the glass card, 30px rows, hover/focus actions, drag/steer/edit, 10d menu. |
| `24fb7fd` | `app: share the draft composer surface` — `DraftView` renders the production `Composer` in `mode="draft"`; shared autosize/icons; 7px dock/minimap alignment. |
| `dd6185d` | `mock: remove the footer and show the split button` — `MockSessionView` footer removed; storybook footer story removed and 10g split added to Buttons. |

## Rendered measurements

Measured at 1× on 2026-12-06 from the running dev app, using typed fixtures for
the session header/transcript pass. The full JSON is in
`%TEMP%\opencode\session-header-slice\measurements.json` and
`%TEMP%\opencode\transcript-slice\measurements.json`.

### Header and footer

| Width | Header | Band rows | Document | Bottom footer | Turn footers (main) |
|---|---|---|---|---|---|
| 1440 | 41px | 1 | 1440 / 1440 | 0 | 3 |
| 1200 | 41px | 1 | 1200 / 1200 | 0 | 3 |
| 900 | 72px | 2 | 900 / 900 | 0 | 3 |
| 800 | 72px | 2 | 800 / 800 | 0 | 3 |
| 480 | 70px | 2 | 480 / 480 | 0 | 3 |

- The main header has no model/effort/cwd/project sub-line (`hasMainSubline:
  false` at every width).
- The branch header keeps a read-only sub-line. Its measured height is 62px at
  1440/1200, 93px at 900, 107px at 800 and 119px at 480; the sub-line itself is
  17px at 1440/1200/900 and wraps to 31px / 45px at 800 / 480. Bottom footer is
  0; branch turn footers are 4.
- Header geometry is unchanged before, during hover, while the stop menu is
  open and while the agent menu is open at all five widths (`same: true`).
- The ring is 24×24. The stop split is 83.3×23 at 1440 and 52×23 at 480
  (icon + chevron). The crew toggle is 37.6×22 at 1440 and 35.6×22 at 480.
- The stop menu is 300×134.2 and the agent menu is 300×102. Both stay inside
  the viewport. The stop menu flips above and clamps inside 8px margins at a
  400px-tall viewport; `HeaderAgentSelect` uses the same placement logic.
- The context tooltip is 220×63.4 at z-index 45. In the fixture it reads
  `61k / 1M — 6.1%` with `as of the last request`.
- Status ring dot measured classes/colours: active `rgb(115, 183, 255)`, working
  `rgb(229, 168, 75)` with a 1.8s pulse, idle `rgb(100, 117, 133)`, error
  `rgb(240, 113, 113)`. Reduced motion removes the pulse.

### Tool groups

- 2 groups in the fixture: 3 calls and 2 calls; 0 direct tool rows.
- Group head 38px; tool head 28px; collapsed group 40px.
- Sticky group head z 14, tool head z 7 at the top level. The full plan is task
  24–27, task-toggle 19–22, group 14–17, hand-back 10–13, tool 6–9.
- Minimap legend z 30, preview z 80, rail overlay z 50. The map measured 4
  messages / 5 bands in density mode; a collapsed group contributed 3 bands.
- Turns-only measured 0 bands, 0 previews and 0 legend elements. Click and drag
  still scrolled the transcript; wheel at the top did not.
- A branch turn footer stays after the group, never inside it (`footerAfterGroup:
  true`, `footerInsideGroup: false`).

### User rows

| Width | Row width | Grid | Rule | Document |
|---|---|---|---|---|
| 1440 | 728px | 644px + 72px | 2px, spans 278–374 | 1440 / 1440 |
| 800 | 700px | 633px + 58px | 2px, spans 594–690 | 800 / 800 |
| 480 | 390px | 323px + 58px | 2px, spans 623–742 | 480 / 480 |

Text is left-aligned; the rule spans prose and the attachment strip. Long
prompts clamp to three lines with a sticky gutter toggle. Geometry is stable on
hover.

### Composer (v09) and floating shell

- Compact card 44px. Expanded, the textarea auto-sizes from 1 to 8 lines; the
  card height follows content, not a fixed shelf. The inner cap is 760px and the
  card shrinks with the dock below it. Measured cards: 760×44 at a 1000×700 live
  app (inside a 920px dock with 80px side slack) and at the 1440/800 composer
  harness; 692×44 at an 800px production story canvas and 384×44 at a 480px one
  (64px minimap). The 480 composer harness expanded to 464×183 with two rows; at
  1440/800 it was 760×186 with two rows. The 696px figure is an inner/textarea
  measurement, not a card width.
- Queue rows are 30px. Grip, steer, edit and cancel have zero width at rest and
  appear on hover/focus; failed rows show retry.
- Transcript `padding-bottom` is a fixed 720px at a 900px viewport and 960px at
  1200px. The dock/tint bottom is flush with the pane (0 gap); the dock ends
  16px before both the minimap and the scrollbar at 1440/800/480.
  **Historical note:** 80vh is superseded by the fixed 50vh reserve in the final
  shell-parity pass; 720px/960px is the v08/v09 figure, not current.
- Measured with 2 queued items: cancel went 2 → 1; stop turn kept the remaining
  item; stop all dropped it to 0.
- The composer main sends; its chevron opens the 10d flat grey menu with stop
  turn / stop all. The header stop split carries the same two queue actions plus
  process stop on the main half. **The header stop split was removed in the
  final pass; the final main header has no stop control.**
- `e33e899` passes `effortPending || settings.saving` into the dock. While a
  change is in flight the effort rail disables and reads `checking…`, then
  restores the applied value.

## Feature map

### 1. Session header (v08)

**Files**

- `app/src/components/SessionView.tsx`
- `app/src/components/session-header.css`
- `app/src/components/HeaderAgentSelect.tsx`
- `app/src/components/ContextRing.tsx`
- `app/src/components/context-ring.css`
- `app/src/components/SplitButton.tsx`
- `app/src/components/buttons.css`
- `app/src/components/ComposerDock.tsx`

**Behaviour**

- `SessionView` renders `header.session-head.is-v08` with a single
  `.session-head-band`: `.session-head-idrow` (ring, title, selector) and
  `.session-head-stats` (cost, messages, agents, turns, crew toggle, stop split).
- The branch header adds `is-branch` and a `.crew-branch-sub` line with
  breadcrumbs, task status, read-only model/effort, tokens, calls and duration.
  It has no composer, which is why this data stays header-side.
- The main header hides the old cwd/provider/model/effort chrome. The title
  `title` attribute keeps title, status, session id, cwd and project; the rail
  already shows project/cwd.
- The live footer and `BranchFooter` were removed; `SessionFooter.tsx` was then
  deleted entirely. The mock gallery, storybook and live `SessionView` all have
  no session footer or status bar. Only turn footers remain.
- `HeaderAgentSelect` is portalled and fixed: 300px wide, lists main plus every
  crew task, marks current, returns focus to the visible trigger after a swap,
  and flips/clamps at the viewport edge.
- `ContextRing` draws a 24px arc for usage and a centre dot for status. The
  tooltip is portalled and fixed (`z-index: 45`), placed below the header at
  desktop, centred at ≤900px and clamped to 8px margins.
- `SplitButton` is the main header's 10g stop: main half is process stop; menu is
  stop turn (keep queue) and stop all (drop queue). The main half disables
  independently of the chevron. The branch header uses a plain per-subagent stop
  button instead.

**Verification**

- `npm run build` exit 0; measurements above.
- Header height unchanged across hover/open at 1440/1200/900/800/480.
- Ring status classes and reduced-motion pulse were checked directly in the
  browser.
- Tooltip focus/hover opened at z 45 with no header reflow.

### 2. Tool groups

**Files**

- `app/src/components/Transcript.tsx`
- `app/src/components/transcript-tool-groups.css`
- `app/src/sticky-block-headers.ts`
- `app/src/components/SessionMinimap.tsx`

**Behaviour**

- `stampEntries` resolves turn stamps and trailing footers first.
  `buildRenderUnits` then groups 2+ consecutive `kind === 'tool'` entries with
  the same turn stamp. A task, text, footer or different turn breaks the run.
  A single tool remains the plain production row.
- `ToolGroup` starts collapsed. It renders a full-width button head with count,
  summary, failed/denied pills and `aria-expanded`. While collapsed, every
  failed/denied tool row is rendered in `.tool-group-pinned` and stays visible;
  opening the group hides the pinned area and shows `.tool-group-body`. The
  grouping is render-time only; the event model is untouched.
- The head uses `data-block="tool-group"`, `data-block-head="tool-group"` and
  `data-block-open`, so `installStickyBlockHeaders` can pin it above an open
  tool head. The z plan is in `sticky-block-headers.ts`.
- `SessionMinimap` treats a group as a wrapper. An open group contributes one
  band per tool, measured from its body. A collapsed group maps one band per
  visible pinned failure row; with no pinned failures it maps one representative
  head band, so the call run never disappears from the map.
- Turns-only skips band measurement, preview hit-testing and the legend. No
  bands, preview, tooltip or legend are mounted.

**Verification**

- 2 groups / 5 calls / 0 direct tool rows; both groups default collapsed.
- Pinned rows: the failed Bash stayed visible in the Read/Bash/Bash group and
  the denied Write stayed visible in the Write/Read group; body hidden while
  collapsed; no duplicate visible rows.
- 38px group head, 28px tool head, 40px collapsed group.
- Sticky group z 14 and tool z 7 under legend 30 / preview 80.
- Collapsed map 8 bands (visible pinned rows); one open group 9 bands; turns-only
  0 bands / 0 legend elements / 0 previews; click and drag still scrolled.
- Branch turn footer stayed after the group, not inside it.

### 3. User-row gutter

**Files**

- `app/src/components/Transcript.tsx`
- `app/src/components/transcript-user-message.css`

**Behaviour**

- `TextEntryView` renders `.text-user-main` with a `minmax(0, 1fr)` content
  column and a fixed right gutter (72px; 58px at ≤900px).
- `text-user-body` holds the left-aligned `.text-body` and attachments and the
  2px right rule; the gutter holds the unchanged **USER** label, the queue badge
  and the fold control.
- The rule is on the content wrapper, so it spans prose plus attachment chips
  rather than stopping at the text.
- More than four rendered lines clamp to three. The `expand`/`collapse` button in
  the gutter is sticky at top 8 while clamped; the full Markdown stays mounted.

**Verification**

- 728 / 700 / 390px total row widths at 1440 / 800 / 480; grid 644+72, 633+58,
  323+58. No horizontal overflow; text left-aligned.
- Rule top/bottom matched the attachment strip bottom at all three widths.
- 12-line prompt: 70px collapsed / 374px full / 3 visible lines; 4-line prompt
  did not clamp; toggle `aria-expanded` false/true; gutter sticky at top 8.
- Hover did not change geometry.

### 3b. Assistant divider, task cards and tool commands

**Files**

- `app/src/components/Transcript.tsx`
- `app/src/components/Handback.tsx`
- `app/src/components/transcript-task-card.css`
- `app/src/components/transcript-tool-groups.css`

**Behaviour**

- `stampEntries` marks the first assistant text after a user entry with
  `showRoleLine`. One **ASSISTANT** divider is rendered per user-bounded AI turn;
  tools, tasks and later assistant text in the same run do not add another.
- `TaskCard` renders one kicker line with middot separators (agent, status,
  depth, type, id, tokens, calls, elapsed, last tool). The prompt disclosure sits
  before the branch-transcript toggle; the hand-back is last, has a right-aligned
  line count before the chevron and is collapsed by default.
- `TaskInfo.progressDescription` is the `task_progress.description` CLI heartbeat.
  When the task is active it renders inline beside the title; it is not a message
  and has no separate row.
- `ToolRow` detects shell commands (`Bash`, `PowerShell`, `shell`, etc.). If the
  header command is truncated by the formatter cap or rendered overflow, the
  expanded body renders a full `COMMAND` section before `RESULT`; a short
  command renders only `RESULT`. The command pre wraps and stays inside the row.

**Verification**

- 3 assistant text turns produced 3 role lines; fixing the user/tool boundary did
  not add a line after intervening tools.
- TaskCard kicker was one line; old meta rows 0; prompt toggle before branch;
  hand-back last child with `7 LINES` right-aligned; progress baseline matched the
  title and `separateRows` was 0.
- Long Bash: header overflowed, headings `command` then `result`, `pre-wrap`,
  `scrollWidth === clientWidth`. Short Bash: only `result`.

### 4. Family-10 buttons and split controls

**Files**

- `app/src/components/buttons.css`
- `app/src/main.tsx`
- `app/src/components/SplitButton.tsx`
- `app/src/components/Composer.tsx`
- `app/src/components/SessionView.tsx`

**Behaviour**

- `main.tsx` imports `buttons.css` after `styles.css` and `layout.css` (that order is
  superseded: `styles/index.css` now imports lane lists, see `app/README.md`); the
  family overrides the base `.btn` colours, border and 5px radius without
  changing the base geometry. Heights remain 25px (20px `.btn-small`).
- Secondary is transparent with a tinted hover; primary is solid accent with
  dark text; danger is transparent red text with a tinted hover/press.
- `.btn:disabled` is 0.36 opacity. `SplitButton` has separate `disabled` and
  `mainDisabled`: the main half dims at 0.36 while the chevron stays available.
- `SplitButton` keeps the 10g primary fill across main and chevron with a 1px
  divider. Its menu is the 10d attached panel: fixed 300px, flat grey `#1b242e`,
  no border and no shadow, light rows and a red danger row. It flips above when
  needed, clamps to 8px margins, and implements
  Arrow/Home/End/Escape/Tab, outside click, focus return and
  `aria-haspopup`/`aria-expanded`/`role="menu"`.
- The composer uses it for send plus stop turn/stop all. The v08 header also
  used it for process stop plus the same two queue actions; the final main
  header has no stop split. Disabled main titles explain why; the menu rows keep
  their own disabled states.

**Verification**

- Stop menu 300×134.2, agent menu 300×102; both inside the viewport.
  (Historical v08: the final main header has no stop menu; the agent menu is
  unchanged.)
- At 480px the v08 header stop split was 52×23 and the menu still clamped to the
  viewport. The final 480 header has no stop split.
- Main-disabled state dims the main half only; the chevron still opens the menu.
- No console or page errors in the pass.

### 5. Composer (v09)

**Files**

- `app/src/components/ComposerDock.tsx`
- `app/src/components/composer-dock.css`
- `app/src/components/Composer.tsx`
- `app/src/components/QueuePanel.tsx`
- `app/src/components/SessionView.tsx`
- `app/src/sessions.ts`

**Behaviour**

- `ComposerDock` is now the floating overlay wrapper. It is absolutely
  positioned in the main pane, `left: 0`, `right: calc(minimap + 16px)`,
  `bottom: 0`, z-index 28. Its tint sits behind the card, reaches the pane bottom
  with 0 gap and stops before the minimap/scrollbar. The inner column caps at
  760px.
- `Composer` is the v09 glass card: compact 44px bar, expanded on focus/click/
  drop, 1–8 line auto-sizing textarea. The queue is inside `.composer-full-layer`
  with a collapsible header, 30px rows and hover/focus grip/steer/edit/cancel;
  failed rows show retry. There is no separate queue shelf, no colored-dot
  legend, no “enter sends…” hint and no separate status row.
- Footer actions are attach icon, model chip, real `EffortControl`, spacer,
  dictation and the send split. `SessionView` passes `appliedModel`,
  `appliedEffort`, `effortLive`, `effortPending || settings.saving` (`e33e899`),
  `effortUnknown` and `effortError`.
- `settings.saving` still guards the change handler; the rail shows the
  pending/disabled state instead of looking stuck.
- The transcript keeps a fixed 80vh bottom padding; the overlay moves no
  transcript geometry when it folds, expands or changes queue height.
  **80vh is superseded by 50vh in the final shell-parity pass** (450px at 900,
  600px at 1200).

**Verification**

- Compact card 44px; queue rows 30px; inner cap 760px. Cards measured 760×44 at
  1000×700 live and at the 1440/800 harness, 692×44 at an 800px story canvas and
  384×44 at a 480px story canvas. Composer harness expanded 760×186 at 1440/800
  and 464×183 at 480 with two rows. The 696px figure is an inner/textarea
  measurement, not a card width.
- Transcript padding-bottom 720px at a 900px viewport / 960px at 1200px; dock and
  tint bottoms flush with the pane; 16px gap to scrollbar and minimap.
- 2 queued items; cancel 2 → 1; stop turn keeps 1; stop all drops to 0.
- Drag reordered pending rows; keyboard Arrow reorder worked; steer moved the
  row to the front; edit returned its text and focused the prompt; cancel
  removed it without scrolling the transcript.
- Effort rail showed `checking…`, all six steps disabled, then restored `HIGH`
  after the save.
- Queue notice and failed-row retry still render; no POST is made by cancel.

### 6. Project MCP consent

**Files**

- `app/server/mcp-consent.mjs`
- `app/server/session-registry.mjs`
- `app/server/sessions-http.mjs`
- `app/server/live-session.mjs`
- `app/src/sessions.ts`
- `app/src/components/McpConsent.tsx`
- `app/src/components/mcp-consent.css`
- `app/src/App.tsx`

**Behaviour**

- `inspectMcpConsent(cwd)` resolves `<cwd>/.mcp.json`, refuses a file whose real
  path leaves the project, parses UTF-8 with an optional BOM, and hashes the
  **raw bytes** (so the BOM changes the hash). It returns a sanitized server
  list plus `hash`, `projectKey`, `filePath`, `servers` and `error`; it never
  starts a server.
- Sanitization covers env keys/values, headers, command args, URL userinfo and
  secret-looking query parameters. The returned rows say `secrets hidden`; the
  raw values never leave the server.
- `resolveMcpLaunchPlan(cwd, consent)`:
  - no file / empty `mcpServers` → no flags, no sheet;
  - servers (or an inspection error), no consent → `428 mcp_consent_required`
    with the inspection;
  - hash mismatch → `409 mcp_consent_changed` with a fresh inspection;
  - unknown selected name → `400`;
  - zero selected → `--strict-mcp-config` only;
  - subset/all → re-read raw bytes, verify the hash, write the selected raw
    definitions to `%TEMP%/skein-mcp/run-<id>/config.json` with `0600` and
    `--strict-mcp-config --mcp-config <file>`.
- The temp config is cleaned on process exit, on registry dispose and after a
  failed spawn; a process-exit hook covers an abrupt shutdown. Windows `chmod`
  is best-effort.
- `SessionRegistry.create` and `.attach` resolve the plan before a record or
  process exists, so a 428/409 leaves no half-created session. `LiveSession`
  appends `mcpArgs` to the normal spawn flags. `sessions-http.mjs` exposes
  `GET /api/sessions/mcp-consent?cwd=...` and accepts `mcpConsent` on create
  and send. (Until W0.7 there was also an attach route; it was removed with
  attach-on-open, and `.attach` is now reached only through send.)
- `sessions.ts` stores approvals in `localStorage` under `skein.mcpConsent.v1`,
  keyed by `projectKey`, value `{hash, servers}`. "Start without" is stored as
  nothing, so it re-prompts. `ensureMcpConsent` inspects, returns a stored
  approval whose hash and names still match, or opens the sheet. A stale 428/409
  on create or on a process-starting send reopens the sheet from the server's
  fresh inspection and retries once (send gained the retry in W0.7).
- `McpConsent.tsx` is rendered once in `App.tsx`. It is a labelled modal sheet
  with checkbox rows, select all/clear, cancel, start/resume without project
  servers and start/resume with the checked count. Default selection is none.
  Escape/cancel return `cancelled`; no POST is made and the draft, or the
  selected transcript and its typed prompt, stays in place.
- `0d4b1b1` adds the same gate to `send`: if the session is not live, `send`
  calls `ensureMcpConsent(cwd, 'attach')` before the POST and includes the
  decision in the body. A live session is never gated. Since W0.7 opening or
  selecting a session makes no attach and opens no sheet; the sheet appears at
  the first message, and queue actions that run a row use the same gated send.
  The "attach cancel" and "loaded attach cancel" checks below predate W0.7.

**Verification**

`node mcp-consent.test.mjs` (isolated temp project, fake CLI) passed **14/14**
on 2026-12-06:

1. hash stable and SHA-256 of raw bytes
2. UTF-8 BOM ignored for parsing but included in the hash
3. inspection sanitizes env, headers, secret args and URL userinfo
4. absent/empty `.mcp.json` needs no consent and adds no flags
5. missing consent is 428 with the sanitized inspection, no spawn, no record
6. stale hash is 409 with a fresh inspection, no record
7. unknown selected names are 400
8. selected subset writes only those definitions and passes both flags
9. prepared temp config contains only the selected raw definitions and is
   removed by cleanup
10. zero selected launches with `--strict-mcp-config` only
11. attach is gated too; a selected resume gets the temp config
12. `GET /mcp-consent` returns the sanitized inspection; missing/bad cwd 400
13. HTTP create/attach return 428/409 envelopes
14. invalid JSON opens the gate but still allows start-without

The isolated browser E2E (`e2e-summary.json`, stub CLI) passed all scenarios:

- sheet 660×446.9, 2 server rows, 0 checked by default, start-with-0 disabled,
  risk lines show local command/env/secret masking and remote header counts;
- cancel: 0 create posts, 0 spawns;
- subset create: 1 create, consent `{hash, servers:["local"]}`, argv has both
  flags, temp config only `local`, project approval stored;
- stored approval: 0 sheets, second create uses the stored selection;
- changed file: sheet reopens before the next create;
- attach cancel: 0 attach posts, transcript open, URL preserved;
- loaded attach cancel: 0 attach posts;
- send-resume cancel: 0 send and 0 attach posts, no transcript block; approving
  resumes with the temp config and one send, no separate attach;
- invalid JSON: start disabled until start-without, which uses only
  `--strict-mcp-config`;
- no project file: 0 sheets, no strict/config flags;
- 12 console messages, 0 errors, 0 page errors, no secret in console, page
  errors or stub argv log;
- 0 leaked `skein-mcp` temp dirs.

### 7. Attachment root/transport recovery

**Files**

- `app/server/attachments.mjs`
- `app/server/sessions-http.mjs`
- `app/server/sessions-plugin.mjs`
- `app/server/attachments.test.mjs`

**Behaviour**

- `AttachmentStore.add` recreates its per-run root immediately before opening the
  write stream. A missing root (replaced dev transport, external temp cleanup)
  no longer produces a raw ENOENT. The open is awaited, stream errors are held
  until `finished()`, and failures become a clear `LiveError` (`500`).
- `sessions-plugin.mjs` keeps one live transport per Vite server object in a
  `WeakMap`, closes the previous transport once on re-mount and on `close`, and
  sends stale middleware layers to `next()`.
- `sessions-http.mjs` refuses a closed transport with `503`.
- `attachments.test.mjs` covers missing-root recreation, closed-store refusal,
  uncreatable root and unchanged empty/oversize errors.

**Verification**

- `node --test server/attachments.test.mjs` → **4/4** pass.
- Live `POST /api/sessions/attachments` with `README.md` → `200`, chip rendered,
  no ENOENT.
- No leaked `skein-attachments` root after the test teardown.

## Open gaps / next

- **Mock gallery header — resolved (`3702e16`).** `MockSessionView` now renders
  the production v08/v09 shell; its footer stays removed. See the final
  shell-parity appendix for the current five-stat header, toggles and composer.
- **Steer is move-to-front.** The v09 queue's steer action moves a pending row to
  the front of the local queue and it runs after the current result. It is not a
  mid-turn provider write; there is no safe provider path for that yet.
- **Real MCP server not exercised.** The gate was verified with node tests,
  fixtures and a stub CLI, deliberately without a real Claude/MCP server. The
  spawn flags, cleanup and HTTP envelope are covered; server handshakes/tools
  are not.
- **Windows permissions.** `chmod 0600/0700` is best-effort on Windows; POSIX
  mode bits are not fully enforceable. The file still lives under the user
  profile temp and is removed after use.
- **Native MCP manager / persistence.** Phase 1 is a consent gate, not a
  manager. There is no list/status/tools/edit/auth/restart UI and no durable
  config beyond the localStorage approval. That is the next MCP slice.

## Verification artifacts

- `%TEMP%\opencode\session-header-slice\measurements.json` — header, footer,
  branch, stop/agent menus, ring, selector, 1440/1200/900/800/480.
- `%TEMP%\opencode\session-header-slice\dock\measurements.json`,
  `corrections.out.txt`, `corr900.out.txt` — v09 dock/card, 80vh reserve,
  0-gap tint, 16px scrollbar/minimap gap.
- `%TEMP%\opencode\session-header-slice\checks2.json`, `checks3.json`,
  `final-verify.out.txt` — interactions, stop actions, flip, focus.
- `%TEMP%\opencode\transcript-slice\followup-summary.json` — collapsed/pinned
  groups, turns-only, assistant dividers, left user/fold, command section and
  TaskCard order.
- `%TEMP%\opencode\mcp-consent-slice\e2e-summary.json` and
  `mcp-consent.test.mjs` — MCP tests and browser E2E.
- `%TEMP%\opencode\composer-slice\`, `%TEMP%\opencode\composer-v09\` — dock,
  queue and 10d/10g menu probes; `%TEMP%\opencode\storybook-shots\`.
- `app/server/attachments.test.mjs` — 4/4 store tests; the live upload check is
  the `README.md` chip evidence in the attachment pass.

Build used for the final check: `cd app && npm run build` → exit 0;
`tsc --noEmit` plus Vite 6.4.6, 117 modules, built in 3.84s.
`node --test server/attachments.test.mjs` → 4/4 pass.

## v09 composer + final fixes (appended)

**Historical slice.** The final shell-parity appendix below supersedes this
section's fixed 80vh reserve, copied mock header, header stop split and
30-story/composite counts. Keep those statements as the v09 record, not current
documentation.

The five final commits are `d6ad350` (tool failures/long user turns), `2b11860`
(floating composer/footer removal), `7d8f533` (attachment roots/stale
transports), `1aa83ea` (v09 queue card) and `dd6185d` (mock/storybook footer
removal and split-button story). They sit after the earlier `0307f0d`,
`9d7528a`, `b2b18e6`, `c920301`, `e33e899` and `0d4b1b1`.

### What changed

- **v09 composer.** Queue lives inside the 44px compact / expanded glass card;
  rows are 30px with hover/focus grip/steer/edit/cancel (retry when failed);
  drag and keyboard reorder; steer is move-to-front; edit returns text. Footer
  actions are attach, model chip, real effort, spacer, dictation, send split.
  No queue shelf, legend, hint or separate status row. The inner column caps at
  760px.
- **10d menu.** The send/header chevron opens a fixed 300px flat grey `#1b242e`
  panel with no border/shadow; the main+chevron stays 10g.
- **Floating shell.** The composer is absolute over the transcript; the
  transcript reserves a fixed 80vh (720px at 900, 960px at 1200); the tint is
  flush at the bottom and 16px before the minimap/scrollbar; no session footer.
- **Transcript.** Tool groups start collapsed; failed/denied rows stay pinned
  while collapsed; turns-only hides bands, preview, tooltip and legend; one
  ASSISTANT divider per user-bounded AI turn; user text is left-aligned in the
  05 right gutter/rule and >4 lines fold to 3 with a sticky toggle; ToolRow adds
  a full COMMAND section before RESULT when needed; TaskCard uses a middot
  kicker, prompt disclosure before branch, hand-back last with right-aligned
  count and the live `task_progress.description` inline as a CLI heartbeat.
- **Attachments.** `AttachmentStore.add` recreates its root before every write
  and maps failures to clear LiveErrors; stale Vite transports are retired via a
  WeakMap/once close and a closed transport returns 503. A live POST of
  `README.md` returned 200 and rendered its chip; `attachments.test.mjs` is 4/4.
- **Storybook/mock.** `SessionFooter` is deleted; the mock `MockSessionView`
  loses its footer but keeps its copied header; storybook is 30 stories / 8
  composites with a production SessionView story and a 10g split in Buttons.

### Measurements

- Composer: compact 44px; queue rows 30px; 760px cap. Cards 760×44 at 1000×700
  live and at the 1440/800 harness, 692×44 at an 800px story canvas and 384×44
  at a 480px story canvas; harness expanded 760×186 at 1440/800 and 464×183 at
  480 with two rows; 696px is not a card width. 80vh transcript padding 720px /
  960px at 900 / 1200; dock/tint bottom gap 0; 16px to minimap and scrollbar;
  cancel 2 → 1, stop turn keeps 1, stop all drops 0.
- Tool groups: 2 groups / 5 calls / 0 direct rows; 38px head, 28px tool, 40px
  collapsed; pinned failed Bash and denied Write visible; collapsed map 8 bands,
  one open group 9; turns-only 0 bands / 0 legend / 0 previews.
- User: 728 / 700 / 390px rows (644+72, 633+58, 323+58); left-aligned; 12-line
  prompt 70px / 374px / 3 lines; 4-line prompt not clamped; sticky toggle top 8.
- Attachment: live `README.md` POST 200 + chip; 4/4 store tests; no leaked temp
  roots in the test run.
- Storybook: 30 stories (7 foundations / 9 controls / 8 composites / 6 views).

### Open gaps

- Steer is a local move-to-front, not a mid-turn provider write.
- Real Claude/MCP server was not exercised; Windows `chmod` is best-effort.
- Native MCP manager/persistence remains the next MCP slice.

## Final shell parity pass (2026-12-06)

Implementation: `3702e16` — `app: finish the session header and composer parity
pass`. The storybook/mock parity rule landed in `7cbd3c1`; the bash-mode study is
`c87d2f0`.

This appendix supersedes the v08/v09 statements above where they differ: the
main header no longer has a context ring, status dot or stop split; the composer
context indicator is `ContextStatus` (18px); the transcript reserve is 50vh; and
the mock gallery uses the production shell. The historical 80vh measurements are
kept only with the superseded note. Counts and measurements in this section are
the `3702e16` pass; the **Shell follow-up (2026-12-06)** and the **One-interface
draft composer (2026-12-06)** appendices at the end record the current state
(38 stories / 33 `COVERAGE` files, 32 component files; 99 mock checks; 128 build
modules).

### What changed

- **Main header.** Metrics are exactly `cost`, `tokens`, `turns`, `msgs`,
  `agents`, with label/value right-aligned. `tokens` sums result-event usage when
  present and otherwise falls back to `model.context.used`; unknown is an em
  dash. The first control is the fixed 22×22 `SidebarToggle` for the rail; the
  right 22×22 `SidebarToggle` replaces the crew text button and sits last in the
  desktop stats row (identity-row right slot at 480). The main header has no
  context ring/status and no stop split. On the responsive row at 800 and 480
  the five stats are right-flushed.
- **Branch header.** Keeps its 24px `ContextRing`, portalled tooltip and plain
  per-task stop; it has no composer. Branch tokens use
  `getTaskUsage(task)?.total_tokens`, then the task context meter.
- **Titlebar.** `AppTitlebar` is extracted. The loaded session titlebar omits the
  rail toggle because `SessionView` owns it; draft, home and opening states keep
  a rail toggle in the titlebar.
- **Composer.** The 44px compact bar now shows the beginning-truncated tail of a
  long prompt (leading ellipsis plus a measured suffix). An 18×18
  `ContextStatus` ring wraps the status dot in both the compact bar and the
  expanded action row; its portalled popover carries status, used/window/percent,
  session title, model, effort and a `compact` action. Tones: accent normal,
  amber above 150k, red at ≥95%, muted unknown. `compact` inserts `/compact` and
  never sends.
- **Input and persistence.** `AppSettings.sendShortcut` is `ctrl-enter` (default)
  or `enter`, with Cmd on macOS; plain Enter adds a newline by default,
  Ctrl/Cmd+Enter sends, Shift+Enter always adds a newline. The shared `Composer`
  honors it in session and draft modes. Drafts and queues persist per session under
  `skein.draft.v1.<session>` (and `__new__`) and `skein.queues.v1.<session>`;
  reload restores queues and optimistic rows, turns `sending` into `queued`,
  keeps a failed error and sends nothing. Fixture modes never read or write
  these keys.
- **Queue.** Hovering the queue reveals grip/steer/edit/cancel (and failed retry)
  for all pending rows at once; keyboard focus still reveals them. Reorder is
  live in place with no blue insertion line. Internal drags carry
  `application/x-skein-queue`; the attachment tray ignores them, so a queue drag
  no longer raises the folder error. Real folder drops still do.
- **Loading and reserve.** Session loading from disk uses the app-spool
  `SessionLoader` (32px inline SVG, 1.6s linear, reduced-motion paused). The
  transcript reserve is a fixed 50vh (450px at 900, 600px at 1200).
- **Storybook/mock.** Storybook was 37 stories / 31 `COVERAGE` files at this
  pass (now 38 stories / 33 files, 32 component files; see the follow-up
  appendix), with AppTitlebar, SidebarToggle,
  SessionLoader, HeaderAgentSelect, ContextStatus, DictationControl and McpConsent
  added. The web/app toggle drives the Electron-only dictation control with a
  local fake. `MockSessionView` now renders the production v08/v09 shell; the
  gallery scenario rail hides through the header's left toggle.
- **Bash study.** `brand/bash-mode.html` is a standalone six-variant study
  (baseline, status dot, left rail, prefix block, command strip, full-card tint);
  recommendation is 04 prefix block. It is not production.

### Files

Header and shell:

- `app/src/components/SessionView.tsx`, `session-header.css`
- `app/src/components/AppTitlebar.tsx`
- `app/src/components/SidebarToggle.tsx`, `sidebar-toggle.css`
- `app/src/App.tsx`

Composer, context and queue:

- `app/src/components/Composer.tsx`, `app/src/components/ComposerDock.tsx`
- `app/src/components/ContextStatus.tsx`, `context-status.css`
- `app/src/components/QueuePanel.tsx`, `composer-dock.css`
- `app/src/components/DraftView.tsx`
- `app/src/components/SettingsModal.tsx`, `app/src/settings.ts`
- `app/src/sessions.ts`, `app/src/useAttachmentTray.ts`
- `app/src/components/SessionLoader.tsx`, `session-loader.css`
- `app/src/components/crew-view.css`

Storybook and mock:

- `app/src/storybook/Storybook.tsx`, `stories.tsx`, `fixtures.ts`,
  `storybook.css`
- `app/src/mock/MockGallery.tsx`, `MockSessionView.tsx`, `mock.css`, `data.ts`

Study:

- `brand/bash-mode.html` (standalone; no app import)

### Measured results

- **Header:** 22×22 left rail toggle first and 22×22 crew toggle last in the
  desktop stats row (identity-row right slot at 480); label and value
  right-aligned; stats order cost/tokens/turns/msgs/agents; the stats group
  right-flushed on its responsive row at 800 and 480; no main ring/status and no
  stop split; branch ring and per-task stop present.
- **Composer:** 760px inner cap; 44px compact bar; long prompts show a leading
  ellipsis plus a suffix measured to fit; short prompts unchanged.
- **Queue:** 30px rows; queue-level hover reveal for all pending rows; live
  in-place reorder; list max-height 104px (more than 3 rows scroll).
- **Context popover:** 272×183 at desktop, 252×183 at 480; portalled and fixed;
  no layout shift.
- **Floating shell:** fixed 50vh transcript reserve (450px at 900, 600px at
  1200); dock/tint bottom flush; 16px before the minimap and scrollbar.
- **Storybook:** 37 stories (8 foundations / 13 controls / 8 composites / 8
  views) at this pass; `COVERAGE` 31 files; now 38 stories / 33 files (32
  component files) after the follow-up and one-interface slice.
  SessionView main/branch/loading.
- **Mock gallery:** 39 checks at this pass; 0 console/page errors, 0 `/api/`
  requests, 0 POSTs, 0 horizontal-overflow pages. The follow-up pass is 99
  checks with the same zeros.
- **Build:** `npm run build` → exit 0; `tsc --noEmit` plus Vite 6.4.6, **124
  modules**.
- **Node tests:** `node --test server/attachments.test.mjs
  server/per-task-stop.test.mjs` → **14/14** pass (4 attachment + 10 per-task
  stop/HTTP).

The checks ran against the running app, `?storybook=1` and `?mock=1`. No model
prompt, session spawn or provider call was made by the parity pass.

### Storybook and mock parity

- Storybook covers every new surface with production class names: the real
  `HeaderAgentSelect`, `SidebarToggle`, `ContextStatus`, `SessionLoader`,
  `McpConsent` and the app-only `DictationControl` fake.
- Platform-aware stories (Composer, ComposerDock, DictationControl) render the
  Electron-only control only on the **app** surface; **web** explains the gate.
  No bridge, microphone, upload or network call runs.
- The mock gallery renders the same shell as the app (five stats, both toggles,
  no main ring/stop, floating composer with context popover, 50vh reserve, no
  footer). It remains fixture-only: send/stop are inert and no `/api/` request
  is made.
- The gallery's agent selector opens the existing `FocusMode` overlay; choosing
  main closes it because the mock has no branch view.

### Open gaps

- The main-header stop split was removed by request. No header or composer
  control kills the process now; the composer offers stop turn/stop all, and
  process stop remains in the command palette and store.
- `compact` inserts `/compact`; it never auto-sends.
- Steer is still move-to-front, not a mid-turn provider write.
- Real project MCP server execution remains unexercised.
- The queue list caps at 104px; more than three rows scroll.
- Restored attachment ids are valid only for the current server run; a restart
  leaves ids that fail at send.
- Windows `chmod` for MCP temp configs remains best-effort.

No application code, brand file or `AGENTS.md` was changed by this documentation
slice.

## Shell follow-up (2026-12-06)

Implementation: `a2df48d` — `app: finish shell type and form parity`. The mic
and metric-icon studies are `67d9ddf` — `proto: study mic states and metric
icons`. This pass covers the icon-only mic and flat controls, the 9px type
floor, the Settings width sliders, full-text queue rows, the tool spinner, and
the storybook/mock/brand follow-through.

### Files

- Mic and dictation: `app/src/components/MicButton.tsx`, `mic-button.css`,
  `DictationControl.tsx`, `DraftView.tsx`
- Flat controls: `app/src/components/SidebarToggle.tsx`, `sidebar-toggle.css`,
  `HeaderAgentSelect.tsx`, `session-header.css`
- Composer and queue: `app/src/components/Composer.tsx`, `ComposerDock.tsx`,
  `QueuePanel.tsx`, `composer-dock.css`
- Widths and type floor: `app/src/components/SettingsModal.tsx`,
  `app/src/settings.ts`, `app/src/App.tsx`, `app/src/styles.css`,
  `app/src/components/settings.css`
- Tool loader: `app/src/components/Transcript.tsx`, `app/src/styles.css`
- Storybook: `app/src/storybook/stories.tsx`, `storybook.css`, `fixtures.ts`
- Mock: `app/src/mock/MockDraft.tsx`, `mock.css`
- Studies: `brand/button-styles.html`, `brand/metric-icons.html`,
  `brand/prototypes.js`

### Mic and flat controls

- `MicButton` is a **24×24** icon-only hold-to-talk button with a **14px**
  glyph and no text. Geometry is fixed in every phase. Idle is flat; recording
  is a red fill/border/glyph with a **4px** corner dot and glow; loading and
  finalizing are amber with an amber dot (the finalizing state also uses the
  amber corner dot in the study); error is red with a static dot; reduced motion
  stops the dot pulse. `DictationControl` uses it; the draft gets the same control
  through the shared `Composer`. The button draws `MicIcon` (`components/ui/icons.tsx`,
  used by `MicButton.tsx`); `MicGlyph` no longer exists. At idle
  the status row is omitted, so the composer shows the icon alone; listening,
  loading, finalizing and error add the live row. The hold/release copy remains
  in the title and accessible name.
- The composer action row is separated from the prompt by spacing only; its
  computed border is **0px** and the rule carries an explicit `border-top: 0`.
- `SidebarToggle` is flat: transparent border and background at rest and with
  `aria-pressed=true`; only the two-state accent icon/bar changes. Hover and
  press add the family-10 tint. It stays 22×22 in both states.
- `HeaderAgentSelect` has a flat trigger (transparent at rest, tint only on
  hover/open) and the flat **10d** menu: fixed 300px, `#1b242e`, no border, no
  shadow, light rows.
- Storybook `DictationControl` variants are now **idle, recording, loading,
  error and first-use**. `MicButton` is a `parent` `COVERAGE` row covered by
  DictationControl and Composer/ComposerDock.

### Type floor

Production app CSS/components and the mock gallery use a **9px minimum**. The
scan found **0** production declarations under 9 and **0** rendered text nodes
under 9 at runtime. Mock-specific CSS was raised to 9 across **67**
declarations. The storybook chrome itself remains smaller, so the floor claim
covers the production app and the mock gallery, not the storybook frame.

### Width settings

Settings → General now has **Transcript width** and **Composer width**:

- defaults **58.75rem · 940px** and **47.5rem · 760px**;
- ranges **40–90rem** and **30–70rem**, step **0.25rem**;
- the readout shows rem plus the rounded px value (`formatWidthRem`);
- `App` writes `--transcript-width` and `--composer-width`; `.transcript`
  `max-width` and the composer dock/card widths consume them with 940/760px
  fallbacks and never exceed the pane;
- values apply after **Save**, persist in `skein.settings`, and **reset**
  restores the defaults.

Verified 50rem/800px and 40rem/640px render visibly; values persist after reload;
reset restores 58.75rem/940px and 47.5rem/760px.

### Queue and tool loader

- The composer action row has **no separator line** (`border-top: 0`).
- Queue rows are 30px and render the full prompt text; CSS ellipsis/flex
  truncates it against the available width — to the row end at rest, to the
  revealed actions on hover/focus. Measured at a 760px card: row **734×30**,
  text **660** at rest / **563** with actions; at 480: row **458×30**, text
  **384 / 287**.
- A running tool shows a **10px** spinner in the fixed **12px** status slot
  before the chevron; `aria-busy` is set and reduced motion pauses the spin. The
  header stays **28px**.

### Header and composer measurements

- Header heights with the type floor: **40px at 1440, 70px at 800, 68px at
  480**. The five metrics remain one right-aligned row; no horizontal overflow.
- Composer action row: **690×32** at 1440, **666×32** at 800, **364×109** at
  480 (wrapped).

### Storybook and mock

- Storybook is **38 stories / 33 `COVERAGE` files (32 component files)**:
  **9 foundations / 13 controls / 8 composites / 8 views**.
- The new **Forms** story is under Foundations: 9 text/search/select/textarea
  inputs, 3 native ranges, the custom `HeaderAgentSelect` dropdown, checkbox,
  Send with segmented group and attachment chips. It makes no `/api` or external
  request.
- Buttons, HeaderAgentSelect and SidebarToggle notes/measurements now describe
  the flat style.
- Mock gallery: **99 scenario/view checks** after the type floor; 0 overflow,
  0 console/page errors, 0 `/api/` requests, 0 POSTs. The draft shows the shared
  card with its disabled icon-only mic; the flat controls and 19 scenarios are
  current.

### Prototypes

- `brand/button-styles.html#v10` includes the 24px icon-only mic states (idle,
  red recording dot, amber finalizing dot, disabled), a 30px family-size
  comparison and a live local mic toggle. The toggle never opens a microphone.
- `brand/metric-icons.html` is a new study with four metric-icon families — 01
  monoline technical, 02 filled geometric, 03 mono glyph, 04 tick/dot — in 12×12
  slots, at a 48px desktop header and a 76px two-row header at 480. The
  recommendation is **01 monoline technical**. It is registered in
  `brand/prototypes.js`, now 30 prototypes.
- `brand/bash-mode.html` remains the six-signal study with recommendation 04
  prefix block.

### Verification

- `npm run build` → exit 0; `tsc --noEmit` plus Vite 6.4.6, **126 modules**,
  built in 3.58s.
- `node --test server/attachments.test.mjs server/per-task-stop.test.mjs` →
  **14/14** pass.
- Settings, queue, tool, type, storybook and mock values are the rendered
  measurements above. Screenshots were taken in the session temp folder; the
  routes (`?storybook=1`, `?mock=1`, the app) are the durable reference.

### Open gaps

- Process stop remains command-palette/store only; no header or composer
  process kill.
- `compact` inserts `/compact`; it never sends.
- Steer is still a local move-to-front, not a mid-turn provider write.
- The queue list still caps at 104px; more than three 30px rows scroll.
- Restored attachment ids are valid only for the current server run.
- Real project MCP server execution remains unexercised.
- The mock's mic is an inert disabled browser slot by design.

## One-interface draft composer (2026-12-06)

Implementation: `24fb7fd` — `app: share the draft composer surface`. This is the
first slice of the one-interface rule in `AGENTS.md` (§ One interface, states
are data); the rationale and checklist are in `ONE-INTERFACE-NOTES.md`.

### What changed

- `DraftView` now renders the production `Composer` with `mode="draft"`.
  `ComposerDock`/`SessionView` render the same component in session mode. There
  is no separate draft card, prompt, attachment tray or action row.
- Shared: card root, glass/focus styling, prompt, attachments, inline error,
  action row, attach icon, spacer, dictation, send slot, hidden file input,
  attachment tray, persistence, keyboard handling, autosize and click-to-focus.
- Draft-only content stays in `DraftView`: header, working-directory bar, empty
  state, permissions, model, effort, `applies when the session starts`, bypass
  warning and discard. The cwd gate is passed as `sendBlocked`/title; the prompt
  placeholder names the cwd state.
- Draft mode starts expanded and never folds; it uses a primary `start & send`
  button instead of the session split send. Session mode keeps the compact bar,
  tail preview, queue/context/stop and split send.
- The production card is a labelled `<section>`, not a `<form>`. This prevents
  dictation-panel utility buttons from implicitly submitting; the primary button
  calls the same shared submit, and the shared textarea keydown preserves
  Enter/Ctrl+Enter.
- New shared `composer-autosize.ts` (8-line cap, 19.375px fallback) and
  `composer-icons.tsx` (`AttachIcon`; the file was removed in W4.1, `b14113a`).
- `crew-view.css` changes the session composer dock bottom padding from **4px**
  to **7px**, matching the minimap's 7px bottom padding. The card border and the
  minimap track border now land on the same line.

### Measurements

- Real `/`: card **760×79** at 1000 and 800, **464×78** at 480; action row
  **734×32 / 734×32 / 442×32**; prompt border **0**; no `composer-head`,
  `composer-foot`, hint, count or status row; action-row border **0**; start
  **95×24**; attach **24×24**; app mic **24×24**, web hidden.
- 20-line prompt: textarea **155px** (8-line cap), internal scroll and no page
  overflow. Empty prompt keeps start disabled; after text it enables. `/` made
  no create/send POST.
- Live `?session=…000000000010` at 1000×700: composer card bottom **693**, minimap track
  bottom **693**; dock padding-bottom **7px**, minimap 7px; same alignment at
  1440/800/480; no horizontal overflow.
- Session composer story app surface at 800/480: expanded card, 24px mic,
  attach/model/effort/context/split send unchanged; action row 32px; no overflow.
- Storybook `DraftView` at 1440/800/480 web+app: card **760 / 760 / 464** wide;
  action rows **734 / 734 / 442**; app mic 24×24, web none; 0 console/page
  errors and 0 `/api`/external requests. `composer-icons.tsx` (removed in W4.1, `b14113a`) was a `COVERAGE`
  parent; audited files are **33** (**32 component files**).
- Mock draft at 1440/800/480: card **760×122 / 760×122 / 464×141** with the
  seeded prompt and chips; action rows **734 / 734 / 442×32**; disabled 24×24
  mic; no overflow; 0 console errors/API; local notices only. Mock-only
  deviations: a `<form>` wrapper, a direct `.composer-body` (no mini/full
  wrappers or hidden file input) and an inline mock notice.

### Verification

- `npm run build` → exit 0; `tsc --noEmit` plus Vite 6.4.6; **128 modules**.
- `node --test server/attachments.test.mjs server/per-task-stop.test.mjs` →
  **14/14** pass.
- The 480 storybook **detail page** is only ~260px wide in a 480 browser window;
  the unchanged production effort rail (271px) produces **19px** internal
  overflow. The canonical 480 preset/embed is a true 480 viewport and has zero
  overflow. That is a storybook-chrome limitation, not a production defect.

### Open gaps

- The composer fork is closed, but the remaining **shell/header/body and
  empty-state audit** is still queued in `TODO.md`. Do not claim full
  one-interface parity beyond the composer.
- The storybook 480 detail-page squeeze above is not a production issue and is
  not scheduled as one.
