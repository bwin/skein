# TODO / backlog

Ordered after the current queue. One commit per feature chunk, one subagent per chunk where
it makes sense. Paths under `app/.reports/` (also written `.reports/`) and scratchpad paths name
local working files that are not in the repository.

## Current queue

- [x] v0 replay
- [x] v1 live
- [x] v2 session shell
- [x] v3 Electron
- [x] Mock gallery (`?mock=1`)
- [x] URL session state (`?session=<id>`)
- [x] Local dictation spike (Electron + Kroko, `notes/STT-SPIKE-NOTES.md`)
- [x] v08 session shell (header, tool groups, user gutter, family-10 controls, composer)
- [x] v09 composer + floating shell (queue inside card, 10d menu)
- [x] Transcript final pass (collapsed/pinned tool groups, user fold/left align, task card, command section, assistant divider)
- [x] Attachment root/transport recovery (`attachments.test.mjs`)
- [x] Storybook/mock footer removal (final counts below)
- [x] Project MCP consent gate (phase 1, `notes/UI-V08-NOTES.md`)
- [x] Session header pass: metrics now exactly `cost, tokens, turns, msgs, agents`,
  right-aligned and right-flushed at 800/480; no main-header stop or context/status;
  fixed 22×22 `SidebarToggle` at both edges; `AppTitlebar` extracted with the rail
  toggle only for draft/home/opening. Branch keeps its ring and per-task stop.
- [x] Composer pass: leading-ellipsis tail preview measured to fit; `sendShortcut`
  (`ctrl-enter` default, `enter` mode) in Settings → General; 18×18 `ContextStatus`
  ring/popover with insert-only `compact`; per-session draft and queue persistence;
  `application/x-skein-queue` drag fix; live in-place reorder; queue-level hover
  actions.
- [x] Session loading: app-spool `SessionLoader` (32px, 1.6s linear, reduced-motion
  paused), used by the real loading state and the storybook story/SessionView variant.
- [x] Storybook/mock sync: 38 stories (9 foundations / 13 controls / 8 composites /
  8 views), 32 `COVERAGE` files, web/app surface toggle, AppTitlebar/SidebarToggle/
  SessionLoader/HeaderAgentSelect/ContextStatus/DictationControl/McpConsent stories
  and the Forms foundation; mock `MockSessionView` uses the production v08/v09 shell.
- [x] Bash-mode composer indicator study: `brand/bash-mode.html`, six signals,
  recommendation 04 prefix block (standalone, not production).
- [x] Transcript bottom reserve 50vh (fixed; 450px at 900, 600px at 1200).
- [x] Shell follow-up: icon-only `MicButton` (24×24, 14px glyph, red recording,
  amber loading/finalizing, red error, reduced-motion pause) used by
  `DictationControl` and `DraftView`; flat `SidebarToggle`, flat `HeaderAgentSelect`
  trigger and flat 300px 10d menu.
- [x] Type floor: 9px across production app CSS/components and the mock gallery
  (67 mock declarations raised); storybook chrome stays smaller.
- [x] Settings → General **Transcript width** (40–90rem, default 58.75rem/940px) and
  **Composer width** (30–70rem, default 47.5rem/760px), 0.25rem step, rem+px readout,
  `--transcript-width`/`--composer-width`, apply after Save, persist and reset.
- [x] Composer follow-up: separator-free action row, 30px queue rows with the full
  prompt text and CSS truncation, and a running-tool spinner in the fixed 12px slot.
- [x] Prototype follow-up: `brand/button-styles.html#v10` 24px mic states + 30px
  comparison + local toggle; `brand/metric-icons.html` four families, recommendation
  01 monoline technical; 30 prototypes in `brand/prototypes.js`.
- [x] **Draft/session shared shell (one interface).** The draft now renders
  `SessionView` with a synthetic session and empty transcript, not a separate
  draft composition. The live `Composer` is unchanged: no `mode="draft"`, no
  `start & send` replacement, no permissions/model/effort settings row. Model
  chip, effort rail and split send stay in the Composer; the draft opens it
  expanded, the live Composer starts compact. Draft-only content is the cwd bar,
  spool empty state and discard action. Verified on `/` and
  `?session=…000000000010` at 1440/800/480, storybook and both mock draft scenarios;
  0 console errors, `/` makes no create/send POST. Notes:
  `notes/ONE-INTERFACE-NOTES.md`; report: `reports/draft-composer-parity.md`
  (superseded first slice).
- [ ] **Other one-interface states.** Audit the opening/home/error states and
  remaining shell primitives; do not fork by state or add a lookalike. Verify
  the affected routes at 1440/800/480 plus the affected stories/mock and record
  deliberate data/action differences in `COVERAGE`. The draft/session shell is
  shared; do not reintroduce a separate draft composition.
- [ ] **Compaction state.** Proto `brand/compaction.html` recommends a durable
  transcript seam, a composer strip and an ambient context ring; no fake
  percentage and no transcript veil. Parse `system/compact_boundary` and use
  `compactMetadata` (`preTokens`, `postTokens`, `durationMs`, `trigger`,
  `precomputed`). Manual `/compact` can show the requested/working state
  optimistically; automatic ongoing compaction needs a `compact_started` event
  upstream (issue #48740). No production change yet.
- [ ] **Usage limits and credits.** Report `reports/usage-limits.md`, proto
  `brand/usage-limits.html`. Parse `rate_limit_event`, `usage_report`,
  `api_retry` and assistant/result errors; aggregate account usage server-side;
  adopt account chip + popover, composer strip, durable blocked-turn block and
  retry ticker. Credits CTA depends on `canUserPurchaseCredits` and a saved
  payment method. No production change yet.
- [ ] **Running shells surface.** Backgrounded `Bash`/`PowerShell` calls
  (`run_in_background: true`) only render as an in-place transcript tool row.
  The CLI result already carries `backgroundTaskId` and an output file, but
  `model.ts` only tracks `local_agent` tasks, so shells never reach the
  CrewRail. Add a live "shells" list (CrewRail section preferred;
  header/composer fallback) with command, elapsed, output tail and stop.
  Confirm whether the CLI emits `task_started`/`task_notification` with
  `task_type: local_bash`; without it the list can go stale. No production
  change yet.
- [ ] **App system prompt.** Explore whether Skein should pass an app-level
  `--append-system-prompt` (never `--system-prompt`) for app context and
  first-party tool guidance. Account for `--system-prompt-snapshot` (default
  on): existing conversations keep their recorded prompt until compaction.
  Report: `reports/system-prompt.md`. No production change yet.

## Maintainability refactor

Planned in `MAINTAINABILITY-PLAN.md` (waves W0 to W6, decisions and open points). Waves 0 to 6 are built
and were merged into `main` on 2026-12-19 (decision 49). Wave 6 was an independent review of the whole
branch and the fixes chosen from it (decisions 87-98). Read that plan and `DEV-ORCHESTRATOR.md` (preflight) before starting
any slice.

### Open after wave 4

- [ ] **Baselined maintainability violations** (`app/scripts/baselines/lint-rules.json`, a
  baseline only goes down). The nine production entries are fixed in W4.4 (decision 81).
  Fix each or approve it as an exception: identity prop in `src/mock/MockThinking.tsx`,
  `src/storybook/stories/transcript-forming.tsx` and `src/storybook/Storybook.tsx`; inline
  svg in `src/storybook/stories/shared.tsx` and `src/storybook/stories/ui-blocks-icons.tsx`
  (2 entries). The storybook frame `title` is approved, so it is not an open item.
- [ ] **Storybook coverage rows.** Four component files have no `COVERAGE` row
  (`app/scripts/baselines/coverage.json`, `withoutRow`): `composer/hand-over.ts`,
  `composer/useQueueFocus.ts`, `composer/useTakeBack.ts`, `shell/task-facts.ts`.
- [ ] **Selectors defined in two stylesheets.** 27 selectors (`app/scripts/baselines/selectors.json`,
  decision 77). Move each to one file, or approve the pair. About 13 of them are rules that
  only the replay study, the crew study or one story use; they go with the "Stylesheets" job
  below.
- [ ] **Unused code outside `app/src`.** eslint reports `pathExists` (`app/electron/stt-models.mjs`),
  `spawn` (`app/scripts/serve-fixture.mjs`) and `samePath` (`app/server/session-index.mjs`).
  Remove them, or use them.
- [ ] **`SessionMinimap` props** `scale`, `mapMode` and `turnMode` are passed only by stories.
  Give them a production caller or remove them with the stories.
- [ ] **Known faults, found and not fixed.** The first prompt of a draft shows no attachments
  in the live transcript. `buildModel` makes new entry objects on each event, so half-turn
  heads and task cards re-render per delta. A single tool row remounts when a second call
  turns it into a group, and pausing a queue row remounts it in the other group (both against
  "State changes keep the instance"). The queue stops when a turn ends before the request that
  started it is answered: the `result` finds that request still running (`src/sessions/drain.ts`),
  and nothing starts the next prompt until the user acts or another turn ends. Seen with the stub
  CLI, which answers within milliseconds; not tried with real Claude.

### Open after wave 6

Recorded by decisions 95 and 98 after the review of wave 6. "Review A" is the maintainability
review (W6.1), "review B" the one on behaviour and tests (W6.2); the finding numbers are theirs,
and the reports are not kept in the repository. None of these changes behaviour except the
first; each is a job of its own. File names are as of the end of wave 6; look up the line.

- [ ] **No access key on the local server (decision 95).** The server only checks that a request
  is same-origin on loopback (`server/local-guard.mjs`); a request with no browser headers, for
  example from `curl`, is accepted. Any program on the PC can reach `127.0.0.1:29417`, list
  sessions, read transcripts and start a session in any folder, also with `bypassPermissions`,
  which runs commands as the user. The fixed port (decision 65) makes the address known in
  advance. This was so on `main`. Matters most on a PC with several users or with software that
  is not trusted. What would close it: a random key made at start, handed to the page by Electron
  and required on every `/api` request. Files: `server/local-guard.mjs`, `server/standalone.mjs`,
  `server/sessions-http.mjs`, `server/sessions-plugin.mjs` (the Vite dev server),
  `electron/main.mjs`, `electron/server-port.mjs`, `src/sessions/connection.ts`. Also affects
  `npm run dev`, `npm run serve` (both need a way to give the page its key) and the event
  stream, which a browser opens without custom headers (so it needs a cookie or a query value).
  Done when: a request without the key is refused on every route including uploads and the
  stream; the desktop app, `npm run dev` and `npm run serve` still open a working page; tests
  for each.
- [ ] **Stylesheets (decision 98; review A findings 4 and 5).** A component does not map to one
  stylesheet: of 112 files that use classes, 73 are styled by two or more. Leftovers:
  `src/styles/new-session-dialog.css` (one rule), `src/styles/live-composer.css` (`.btn-small`
  twice), `src/styles/session-view.css` (19 lines); `src/components/crew-view.css` holds the pane
  layout, the dock position and the stop banner. The nine primitive stylesheets under
  `components/ui/` load through an `import.meta.glob` in `src/main.tsx`, outside
  `src/styles/index.css`, and no test holds that order. Rules used only by the replay study, the
  crew study or one story still sit in production stylesheets: `src/styles/focus-mode.css`,
  most of `src/styles/topbar.css`, ten classes in `src/styles/responsive.css`,
  `.empty-state*` in `src/styles/workspace.css`, `.settings-seg*` in
  `src/components/settings.css`, `@keyframes status-pulse` in `src/styles/status.css`. Done when:
  the replay rules are in `src/mock/replay/replay.css`, the others in `src/storybook/storybook.css`
  and `src/mock/mock-crew.css`; the leftover files are folded into their component's stylesheet;
  the load order of the primitives is written in `index.css` or listed there; the selector
  baseline is lower; the replay study looks the same (compare screenshots).
- [ ] **Queue actions and story-only props (decision 98; review A finding 2).** The guard of
  each queue action (which row may be edited, paused, steered) is written four times: the real
  action (`src/sessions/queue-actions.ts`), the fixture stubs
  (`src/fixture-kit/store/queue-stubs.ts`), the dock story helpers (`src/storybook/stories/shared.tsx`,
  `composer-dock.tsx`) and the mock playground (`src/mock/MockComposerPlaygrounds.tsx`). Only the
  ordering is shared (`src/queue-order.ts`). `ComposerDock` (`src/components/ComposerDock.tsx`)
  takes six queue callbacks as props with a store fallback, and only the dock story passes them.
  Related props with no production caller: `initialExpandedTaskUseId` on `Transcript`/`EntryList`/`TaskCard`, `queueCount` beside `queue`.
  Done when: the dock story seeds the store through the harness; the dock drops the six props and
  their fallbacks; the story helpers are deleted; the guard stands in one place that the stubs
  and mocks reuse or are tested against.
- [ ] **Tool names are recognised in three modules (decision 98; finding 6).**
  `src/tool-kinds.ts` (`classifyTool`), `formatToolInput` in `src/format.ts` and `isAgentTool` in
  `src/model/build-messages.ts` each keep a list, and the lists differ (a tool called
  `Subagent` is an agent row but not a task). Done when: one list in `tool-kinds.ts`, the other two
  use it, a test pins the names, and the recorded fixtures build the same model.
- [ ] **The start-settings rule is written on both sides (finding 7a).** Which model, effort and
  permission mode the next start uses: `src/sessions/start-settings.ts` on the client,
  `resolveStartSettings` in `server/session-settings.mjs` on the server; the comments point at
  each other. Done when: the pure part lives in `shared/` and both call it; both existing test
  files stay green.
- [ ] **The request helper and the import rules in the client (finding 8).** `fetchJson` and
  `postJson` live in `src/sessions/connection.ts`; `src/known-files.ts` imports them, which closes
  an import cycle (`attachments.ts` to `known-files.ts` to `sessions/connection.ts` to
  `sessions/queue-rows.ts` and back). `src/models.ts` has its own copy of the request and
  parse; `src/attachments.ts` calls bare `fetch`. `src/sessions.ts` says "import from here" but about
  20 files import `sessions/*` directly, and `src/status.test.mjs` reads the status unions
  from the text of `sessions.ts` and `model.ts`. Done when: the helpers are in `src/http.ts` and
  used by all three; the barrel is either enforced by an eslint rule or its sentence is dropped;
  the status test uses a typed table and the unions can live in `types.ts`.
- [ ] **Counts with a noun (finding 10).** About 20 places write `=== 1 ? '' : 's'` by hand beside
  `countOf` (`src/components/transcript/count-of.ts`), and only some print the number with
  `formatCount`, so a count of 1,000 or more reads differently in two places. Done when:
  `countOf` lives in `src/format.ts`, every site uses it (with a `pluralOf(count, noun)` for the
  sites that put number and noun in separate elements), and a lint rule or test covers string
  templates.
- [ ] **Place of `SessionSettingsGroup` (finding 12).** `src/components/ui/SessionSettingsGroup.tsx`
  imports the model list, the tooltip and the session store's types, so it is not a primitive,
  and its `density` prop picks between two different trees (`CompactRow` and `Fields`), which the
  rule on identity props allows only for sizes. Done when: it moves to `src/components/`
  (the coverage table and two stories name the path), and either the two layouts are listed under
  "Approved exceptions" in `AGENTS.md` or the file is split into a row and a fields component
  that share the view object.
- [ ] **Fixed waits and class selectors in the UI tests (review A finding 14, B finding 6).**
  `tests/*.test.mjs` have 90 `waitForTimeout` calls (9 in `tests/offline.test.mjs`, with waits of
  3500 and 4000 ms and `calls.length >= 3 && calls.length <= 4`), and select by class name far more
  often than by role or label, so a renamed class is a change in the tests. A slow machine could
  fail one of them; none failed in 14 runs here. The whole UI run (269 tests) took
  19 minutes in the review, about twice what was expected. Done when: waits for something visible use `waitForFunction` or a poll,
  fixed waits stay only where nothing is expected to happen, the offline retry delay can be
  shortened by the test, and new or touched tests prefer role and label selectors.

Two limits, known and kept (decision 94):

- **A program left behind by a process that ended by itself is not found.** "Stop" and closing Skein
  end the whole process tree with `taskkill /T` (`server/end-process.mjs`), which follows
  parent ids. When the Claude process ends by itself within the two seconds of a stop, it can no
  longer be followed to what it started, and that program goes on.
- **Ending the tree is done on Windows only.** On other systems `end-process.mjs` ends the one
  process, as before. Measured with `claude.exe` on Windows on 2026-12-19; macOS and Linux were
  not measured. The tree also ends programs one might want to keep, such as a dev server.

## Test coverage plan

Planned in `TEST-COVERAGE-PLAN.md` (waves TC0 to TC3, decisions 100 to 105). This section is the
orchestrator's record; a summarised session resumes from the plan and from here.

- Branch `claude/test-coverage-review-1f7207`, worktree
  `.claude/worktrees/test-coverage-review-1f7207`, based on `main` at `0e47cdb`.
  **Recorded tip of `main`: `0e47cdb`** (2026-12-19).
- Decision 105 is answered with c and recorded in the plan. The orchestrator's own questions
  start at 106.
- Subagents: model `opus`, type `general-purpose`, at most 8 at once and 4 that run Chromium.

### Step 0 (2026-12-19)

- [x] Preflight: a) merge-base is the tip of `main` (`0e47cdb`); b) `git diff f723286 main -- app`
  is empty; c) the main checkout has only the two accepted untracked chart files.
- [x] `npm ci` in `app/`: 301 packages. Chromium for Playwright 1.65.1 is installed.
- [x] `npm run check`: passed, 551 of 551 unit tests.
- [ ] `npm run test:ui`: **273 of 275, two failed** (20 min 11 s, run alone). The plan says to stop
  and ask when Step 0 fails. Asked as **question 106**, answered **a**: start wave TC0, TC0.2
  repairs both tests (it also owns the one wait at `tests/shell-draft.test.mjs:312`), and the
  suite must pass in full at the TC0 checkpoint.
  - `tests/rails.test.mjs:134` "the palette and the session list show the same dot for the same
    session, in every state": the two dots were read at different moments of the pulse
    (`opacity` 0.9995 against 1). Failed again in 1 of 3 runs of the file alone. This is the
    comparison TC0.2 is to make independent of the animation phase.
  - `tests/shell-draft.test.mjs:288` "an empty session shows the draft's illustration and title
    at 1440": `live.count` was 0 at `:315`. The wait at `:312` is already met by the draft's own
    empty state, so the read can fall between the draft's state leaving and the session's
    arriving. Passed in 3 of 3 runs of the file alone. Not in the plan; the file belongs to
    TC2.2 in wave 2 and to nobody in wave 0.

### Wave TC0: foundations

States: not started, running, reported, verified, committed.

| Slice | Subagent | State | Notes |
|---|---|---|---|
| TC0.1 | `TC0.1 tooling: coverage report scripts` | committed `1c72b21`, follow-up `4c6290a`; own tests pass (UI files three times), diff read | also owns `app/package-lock.json`. Files: `scripts/coverage/{lib,v8-map,unit,ui,ui-preload}.mjs`, `package.json`, `package-lock.json`. Subset form: `npm run coverage:unit -- <files>`, `npm run coverage:ui -- <files>`; output in `app/.reports/coverage/{unit,ui}/`. Open points to judge at the checkpoint: `unit.mjs` restates the Vite options of `tests/helpers/load-ts.mjs`; the closing-brace line of an uncalled function counts as run (kept for parity with the plan's figures); npm rewrote `node_modules/.package-lock.json`, so run `npm ci` at the checkpoint; the new files have LF endings |
| TC0.2 | `TC0.2 tooling: ui test helpers` | committed `f65a4f3`; own tests pass (UI files three times), diff read | 106a: also the wait at `tests/shell-draft.test.mjs:312`. New `tests/helpers/`: `fixture-browser.mjs` (`useFixtureBrowser`), `page-watch.mjs` (`openPage`, `watchPage`, `IGNORED` empty), `api-calls.mjs` (`recordApiCalls`), `gallery.mjs` (`openMock`, `openStory`), `page-probes.mjs` (`frames`, `settle`, `duplicateIds`, `countListeners`, `liveListeners`, `sessionStarts`). Stub-log filter for a started process: `--input-format` (the `--resume` filter in `slash-focus:44` misses a new session; for TC2.1). Recipes: dot test `src/components/CommandPalette.tsx:310`; shell-draft wait `src/components/shell/empty-content.tsx:28`; watcher `src/components/SessionSidebar.tsx:162` (details in its report, repeated in the gate report). Throwaway files in `app/.reports/tc02/` to remove |
| TC0.3 | `TC0.3 tooling: server test helpers` | committed `bbe0e58`; own tests pass (UI files three times), diff read | `server/test-http.mjs` (179 lines; `PNG`, `serverEnv`, `tempProject`, `writeTranscript`, `helloTranscript`, `fakeRequest`, `fakeResponse`, `call`, `argOf`, `stopped`, `replaceProcess`, `alive`, `exited`), `stub-cli.mjs` (`once` fails after 15 s), ten test files, 81 tests. To check: `replaceProcess` now emits `state` in all three adopting files; fixture data changed slightly (uuids, folder `p`, one timestamp); `per-task-stop` type errors 6 to 2 (baseline to lower); adopting files keep the literal `SKEIN_ATTACHMENTS_DIR`. Recipe for the `once` deadline: in `server/live-session.mjs` rename the emitted `'exit'` to `'exit-muted'`, then `server/mcp-consent.test.mjs` must fail after 15 s. Throwaway files in `app/.reports/tc03/` to remove |
| TC0.4 | `TC0.4 tooling: store harness helpers` | committed `c3ad750`; own tests pass (UI files three times), diff read | `store-harness.mjs` 217 to 283 lines (`reply` with a content type, `onlySession`, `RESULT`, `queueOf`, `sentTexts`, `liveQueue`, `endedNotice`), ten test files changed, 179 tests. Dropped as not copies: seeded block in `queue-actions` and `messages`, `RESULT` in `queue-actions` and `messages`. Notes for TC2.6 are in its report (hard-coded consent route in `queue-waits:47, 63`; clones `draft:157/187`, `first-send:61/84`). Throwaway files in `app/.reports/tc04/` to remove |
| TC0.5 | `TC0.5 tooling: consent fixture folder` | committed `6c722d6`; own tests pass (UI files three times), diff read | folder `harbor` (`fixtures/projects/workspaces/harbor/`), new field `fixture.mcpProject` (`name`, `cwd`, `mcpFile`, `servers`); only `serve-fixture.mjs` changed, stub untouched. Its note for TC1.18: `lantern` already has an `.mcp.json` with one server and session `fixture.sessions[6]`, usable for the resume case |

Checkpoint, in this order, with no subagent running: own tests (UI slices three times); no new
fixed waits; titles and counts of adopted files unchanged; `npm run check`; one commit per slice;
mutation recipes (wave 0 has none); `npm run test:ui`; both coverage commands in full; preflight
a to c; gate report.

Checkpoint log (2026-12-19):

- [x] No leftover process; `npm ci` again after the lockfile change.
- [x] Own tests: server 81 of 81, store 179 of 179, `rails`, `stop-queue`, `shell-draft`,
  `session-settings`, `unsent-draft` three times each, all passed. Consent sheet seen on a
  draft's first send in `harbor` (throwaway headless run through the new helpers).
- [x] No new fixed wait; unit titles identical to Step 0 (551); three assertion lines changed,
  same expected values.
- [x] `npm run check` passed with all five slices; one commit per slice.
- [x] Baselines lowered: test duplication 2.56 to 1.97, `server/per-task-stop.test.mjs` type
  errors 6 to 2. **Wave 1 briefs must say 1.97%, not 2.56%.**
- [x] Failure recipes, each applied alone on a clean tree and reverted: dot test, shell-draft
  wait, watcher, `once` deadline, notice wording. All five made the named test fail for the
  stated reason.
- [x] `npm run test:ui` in full, alone: 275 of 275 (20 min 24 s), titles identical to Step 0.
- [x] Coverage in full. `server/` + `shared/`: 85.7% lines, 80.1% branches, 85.5% functions (plan
  86 / 81 / 86). `src/` in unit tests: 76 of 240 files, 86.3% lines, 92.2% functions (plan 76 of
  240, 86, 92). `src/` in Playwright: 1,923 of 2,100 functions called, 177 never called in 64
  files, the same list as appendix B (plan 1,925 of 2,103). The coverage run of the suite: 275
  of 275.
- [x] TC0.1 follow-up 1, committed: `scripts/coverage/unit.mjs` restated the Vite options of
  `tests/helpers/load-ts.mjs`; `load-ts.mjs` now exports `createTsServer` and the script uses it.
  `coverage:unit` again in full: `src/` figures identical; `server/` + `shared/` vary by a few
  lines and branches from run to run (5863 to 5867 of 6847 lines in four runs).
- [x] Read in full: the diffs of all ten adopted server test files and all ten store test files
  (`git diff 0e47cdb HEAD`). Every hunk is imports or set-up; three assertion lines changed, with
  the same expected values.
- [x] The helpers no committed test uses yet, tried in a throwaway run: `openMock`, `openStory`
  (an unknown story throws), `settle`, `duplicateIds`, `frames`, `countListeners` /
  `liveListeners`, the options `stored`, `allow`, `width`, `offline`, and `sessionStarts` (sees a
  started process, filters by id). A planted console error, page error and API request from a
  mock page each failed their test. Two things a brief must say: `sessionStarts` is a snapshot,
  so a test waits for the answer of the process first; `countListeners` has to be added before
  the app loads, and `openPage` navigates itself, so add the init script and reload (or make the
  page by hand and use `watchPage`).
- [x] `npm run test:ui` ran at `c073688`; `4c6290a` after it touches only `load-ts.mjs` and
  `scripts/coverage/unit.mjs`, which no Playwright file loads.
- Questions asked at the gate: 107 (approval of wave TC0), 108 (test duplication limit 1.97% or
  2.56%), 109 (closing-brace line counting). The next question is 110.
- Open at the gate: the closing-brace line of an uncalled function counts as run in the `src/`
  line figures (kept for parity with the plan's 86%); the harness's `endedNotice` still builds
  the plural itself (TC2.6). Notes for later slices: `lantern` has an `.mcp.json` for the resume
  case (TC1.18); `slash-focus:44` filters the stub log by `--resume` and misses a new session
  (TC2.1); `ui-blocks:95-101` sleeps 60 ms after a tooltip (TC2.4); a third PNG copy is in
  `server/attachment-store.test.mjs` (TC2.5); TC0.4's list of weak store tests (TC2.6:
  hard-coded consent route in `queue-waits:47, 63`, clones `draft:157/187` and
  `first-send:61/84`, loops inside one test).
- [x] Preflight a to c again: `main` is `0e47cdb`, merge-base the same, main checkout unchanged.

- [x] **Gate TC0 approved** by the user on 2026-12-19 (107a, 108a, 109a). 108a: the test
  duplication limit stays at 1.97%. 109a: the coverage report keeps the plan's line-counting rule.

### Wave TC1: new tests

Started 2026-12-19 after the preflight (a to c hold, `main` is `0e47cdb`) and the Vite warm-up.
Every brief points to `app/.reports/briefs/TC1-common.md` (ignored by git; the orchestrator's
common part of the wave 1 briefs: rules, limits, wave 0 helpers, report format). If that file is
gone, rebuild it from the plan's rule sections and the TC0 notes above. At most 8 subagents at
once, at most 4 with UI = yes. States: not started, running, reported, verified, committed.

| Slice | Subagent | UI | State | Notes |
|---|---|---|---|---|
| TC1.1 | `TC1.1 server: consent redaction tests` | no | verified, committed `c608ad3` | 2 new files, 16 tests; 13 recipes incl. M2; **3 findings (F1 to F3, redaction gaps)**; link case uses a junction |
| TC1.2 | `TC1.2 server: upload validation tests` | no | verified, committed `f49190d` | 2 new files, 17 tests; 12 recipes; no finding; none dropped |
| TC1.3 | `TC1.3 server: process stream tests` | no | verified, committed `c595b79` | 3 new files, 24 tests; 25 recipes (none run by the agent); no finding; stdout/stderr cases push lines into the child's real streams |
| TC1.4 | `TC1.4 server: transcript index tests` | no | verified, committed `7e8e46a` | 4 new files, 35 tests; 16 recipes; no finding; four branches unreachable through the public API (named in its report) |
| TC1.5 | `TC1.5 server: models catalog tests` | no | verified, committed `2af4ed0` | 2 new files, 23 tests (11 to 18 s a run: check the time in npm test); 11 recipes, none run by the agent; no finding; dropped: a cache that is too old (the code has no age check) |
| TC1.6 | `TC1.6 app: consent stop tests` | no | verified, committed `2db4694` | 3 new files, 8 tests; 8 recipes incl. M1 and M3; **2 findings (F4 second typed send posted directly, F5 refused stop-all fails a compaction)**; dropped: second send before the first is answered (it is F4); my brief quoted a wrong M1 line, the agent used the plan's |
| TC1.7 | `TC1.7 app: draft reconnect tests` | no | verified, committed `8c47e9e` | 3 new files, 16 tests; harness gains keepHandlers and page.fire (284 lines); 12 recipes, each tried on a copy; no finding; not covered: retryPreviews (needs the usePreview hook) |
| TC1.8 | `TC1.8 app: settings uploads tests` | no | verified, committed `699990f` | 5 new files, 29 tests; 10 recipes; no finding; **review at the checkpoint: file-previews.test.mjs calls usePreview under a hand-set React internal dispatcher (React 18 only)** |
| TC1.9 | `TC1.9 app: pure logic tests` | no | verified, committed `6d747b1` | 1 new file and cases added to 8 files, 28 new tests; 20 recipes; **1 finding (F6 formatDuration edges, named by the plan)**; dropped: negative cost delta (covered already) |
| TC1.10 | `TC1.10 app: component logic tests` | no | verified, committed `2900779` | 8 new files, 58 tests; 14 recipes; no finding; only 2 export edits (crewOrder was exported already; the resampler is the class LinearResampler); check at the checkpoint: npm run lint printed FAIL but exited 0 |
| TC1.11 | `TC1.11 electron: guards model tests` | no | verified, committed `15a1a70` | guards moved to electron/guards.mjs (main.mjs 539 to 518 lines); 2 test files, 19 tests; 9 recipes tried on copies; no finding; **gate question: stt-models.test.mjs answers the import of electron with a stand-in through module.registerHooks**; not reachable: a successful install; its one full npm run check failed the unit step mid-wave, file unknown |
| TC1.12 | `TC1.12 tooling: check script tests` | no | verified, committed `43188d8` | 2 new files, 34 tests (7 to 8 s); 7 recipes, none run by the agent; no finding; **stress at the checkpoint: one unexplained run with 4 of 13 failed, not seen again in 14 runs**; saw tests/dictation-flow.test.mjs at 408 lines (TC1.20, still running) |
| TC1.13 | `TC1.13 app: markdown sanitising test` | yes | verified, committed `a1ee258` | 1 new file, 3 tests; recipes: M4 (parts 1 and 2 fail), over-strict sanitiser; no finding |
| TC1.14 | `TC1.14 app: queue interaction tests` | yes | verified, committed `37da570` | 2 new files, 8 tests; 12 recipes; no finding; drag by page.mouse (native drag events); allow: /status of 500/ for the planted refusal |
| TC1.15 | `TC1.15 app: minimap resizer tests` | yes | verified, committed `93fecc1` | 2 new files, 17 tests; 14 recipes; no finding; the handle is the crew rail's, hidden at 1100px and below; the windowed minimap path is not reached by any fixture |
| TC1.16 | `TC1.16 app: settings change tests` | yes | verified, committed `8caba21` | 2 new files, 13 tests; 6 recipes, none run by the agent; no finding; four effects measured on a session (the draft has no transcript or minimap); IME by CDP imeSetComposition, only the isComposing half reachable |
| TC1.17 | `TC1.17 app: stop navigation tests` | yes | verified, committed `738ea8f` | 3 new files, 8 tests; 7 recipes, none run by the agent; **1 finding (F7: back to / shows the home pane, not the draft)**; premise: the app adds no history entry (replaceState only), tests seed entries with pushState; one unexplained goto timeout on a loaded machine |
| TC1.18 | `TC1.18 app: consent first send` | yes | verified, committed `d559d72` | 1 new file, 5 tests (harbor and lantern); recipes: M3 (T4), scrim, startWithout, storing, start-without-not-stored; no finding |
| TC1.19 | `TC1.19 app: transcript block tests` | yes | verified, committed `61ce048` | 3 new files, 18 tests; 15 recipes; no finding; no scenario, story or fixture added; seam tested in the done phase only, the other three phases given to TC1.21 (check at the checkpoint) |
| TC1.20 | `TC1.20 app: dictation flow tests` | yes | verified, committed `0c591e0` | 1 new file (398 lines), 13 tests; test-local bridge with status objects read from the fixture kit; 9 recipes, none run by the agent (some need a whole-line match); no finding; not reached: pointercancel, context menu, worklet failure, the cancelled ack, deleteModel (no UI calls it) |
| TC1.21 | `TC1.21 app: compaction palette tests` | yes | verified, committed `004adc5` + `376d4af` | 3 new files, 12 tests; 13 recipes, none run by the agent; no finding; clipboard replaced by a recorder (real clipboard untouched); seam asserted in requested, working, failed and done; not covered: reconcileCompaction body, the 12 s done-hold timer; premise: on the real route the popover only writes /compact |

The briefs of the thirteen slices not started at first are written: `app/.reports/briefs/TC1.<n>.md`
(5 to 12, 15 to 17, 20, 21). Spawn each with model opus, type general-purpose, the name from the
table, and a prompt that says: read `TC1-common.md` and `TC1.<n>.md` in that folder, both binding.
When a slice with UI = no reports, start the next UI = no slice; the same for UI = yes. TC1.10
adds `export` to three production files (pages of running UI slices may reload once).

The mutation recipes of every reported slice are collected in
`app/.reports/briefs/TC1-recipes*.jsonl` (one JSON object per line: slice, file, old, new, test, title,
sometimes occurrence). Findings under decision 103, with test code and output:
`app/.reports/briefs/TC1-findings.md` (7 so far: F1 to F3 from TC1.1, F4 and F5 from TC1.6, F6 from TC1.9, F7 from TC1.17; the first five were reported to the user together on
2026-12-20 as the plan's stop-and-ask rule says; the wave goes on, each further finding is added to the
file and named in the next status message; all are decided at the gate).

Checkpoint as for TC0, plus: every mutation recipe applied alone after the commits; M1 to M4
applied alone; findings under decision 103 collected (more than three: report them at once).

#### TC1 checkpoint (2026-12-20, orchestrator alone, no subagent running): done, at the gate

Durable records (git-ignored): `app/.reports/tc1-recipe-results.jsonl` (one line per recipe run),
`app/.reports/tc1-recipe-table.txt` (change and failure per recipe), `app/.reports/tc1-raw/` (full output
of the reruns), `app/.reports/tc1-commit-logs/`, `app/.reports/tc1-ui-full.tap`,
`app/.reports/coverage/{unit,ui}/report.txt`, scripts `app/.reports/{recipes,recipes-summary,m-full,commit-tc1}.py`.

- [x] Preflight a to c at the start and at the end: based on `0e47cdb`, main checkout clean but for the
  two chart files, no process of this worktree left.
- [x] No `waitForTimeout`, no `setTimeout(` (only mocked timers), no skip/only/todo in the wave's files.
- [x] Every new test file and every changed file read in full by the orchestrator.
- [x] Own tests alone: `npm test` three times 858 of 858 (551 before, +307); every new Playwright
  file three times in a row, 54 of 54 runs (97 new Playwright tests).
- [x] `npm run check` passes (test duplication 1.39%, limit 1.97%; no baseline changed).
- [x] One commit per slice, `c608ad3` to `004adc5`, each through the pre-commit check.
- [x] Mutation recipes: 240 of 240 make the named test fail, each alone on a clean tree. 42 fail by a
  timeout, each at a wait for the changed behaviour itself (checked line by line), not in set-up.
  Runner checked first: four comment-only changes survive, four known changes are caught.
- [x] M1 to M3 against the whole unit suite, M4 against its Playwright file: all caught.
  M1: `stop-race.test.mjs` "a result that comes before the stop is answered sends no queued prompt".
  M2: three tests of `server/mcp-redaction.test.mjs`. M3: `mcp-approval.test.mjs` "a stored approval is
  not reused once the file hash changed" (and `tests/consent-first-send.test.mjs`). M4: two tests of
  `tests/markdown-sanitise.test.mjs`.
- [x] One follow-up, to TC1.21, committed `376d4af`: `palette-pointer.test.mjs` asserts its clipboard
  recorder is installed and records `execCommand` instead of running it. Without the recorder the
  test fails before any click. The recipe `copy-id` was held until then.
- [x] `npm run test:ui` once, alone, at `376d4af`: 372 of 372, 28 min 39 s; all 275 earlier titles present.
- [x] Coverage. Unit (at `376d4af`): `server/` + `shared/` 96.6% lines, 89.1% branches, 94.0% functions
  (29 of 483 never called); `src/` in unit tests 99 of 240 files, 79.1% lines, 94.1% functions.
  Playwright, as measured at TC0 (at `376d4af`): 60 of 2,125 never called in 33 files (177 in 64 before).
- [x] TC0.1 follow-up 2, committed `b02abef`: `coverage:ui` lost every call made before a page reload
  or a second navigation (Chromium reports only the document loaded when the coverage is read), so
  the never-called list was too long; the 177 of gate TC0 and the plan's 178 are upper bounds for
  the same reason. The preload now reads before `page.goto/reload/goBack/goForward`; the report
  names what it still cannot see (the app reloading itself). Found through `SettingsGeneral.tsx`
  `onChange:66`, listed as never called although its recipe was caught. Brief:
  `app/.reports/briefs/TC0.1-followup2.md`.
- [x] Playwright coverage again in full at `b02abef`: 372 of 372; 2,075 of 2,125 functions called,
  **50 never called in 30 files**. Ten entries of the earlier 60 were wrong (five `SettingsGeneral`
  handlers, two in `sessions/mcp-consent.ts`, three in `tray-uploads.ts`). Reports kept in
  `app/.reports/tc1-coverage-ui-report-before-fix.txt` and `app/.reports/coverage/ui/report.txt`.
- [x] Every function a wave 1 slice names with [measured] is called: none of the named files has a
  named function in the list of 50. Still listed in files of wave 1 slices, all reported by their
  owners as not reachable: `MicButton` `onContextMenu`, `onPointerCancel`; `useDictation` worklet
  error, close-error handler, `onError:412`, the `cancelled` ack; `useDictationModel` `deleteModel`;
  `compaction.ts` `reconcileCompaction` helpers and the done-hold timer.
- [x] Findings F1 to F7 each reproduced by the orchestrator with a throwaway test (not committed).
- Deviations to report at the gate: the guards moved to `electron/guards.mjs` take the window and the
  allowed origin as arguments (decision 102 says "unchanged"; no test executes `main.mjs`);
  `stt-models.test.mjs` answers the specifier `electron` with a stand-in through a module hook;
  `file-previews.test.mjs` calls a hook under React's internal dispatcher; only two `export` edits were
  needed; `settings-change.test.mjs` pins pixel values; the wrong M1 line in the TC1.6 brief.
- Questions at the gate: 110 is open (when to decide the findings); new ones from 111.

- [x] **Gate TC1 approved** by the user on 2026-12-20 (111 to 114: a; 115 to 121: b). 111a: wave TC1
  approved. 112a: the Electron guards keep their new signatures. 113a: the test duplication limit is
  lowered to 1.39% (done, `scripts/baselines/jscpd.json`). **Briefs from here on must say 1.39%.**
  114a: the two unusual tests stay. 115b to 121b: findings F1 to F7 are each repaired now, in an
  extra wave before wave TC2, with its own gate. Question 110 is closed. Next question: 122.

### Wave TC1R: repairs of the findings F1 to F7 (before wave TC2, own gate)

Production code changes here, by the user's answers 115b to 121b. Each slice changes only the
production file named for it and adds the left-out test from `app/.reports/briefs/TC1-findings.md`.
Briefs: `app/.reports/briefs/TC1R-common.md` and `TC1R.<n>.md`. Subagents: Opus, general-purpose.

| Slice | Name | Findings | Owns | Chromium | State |
|---|---|---|---|---|---|
| TC1R.1 | `TC1R.1 server: consent redaction repairs` | F1, F2, F3 | `server/mcp-consent.mjs` (551 lines, may not grow; a new `server/mcp-redact.mjs` if needed), `server/mcp-redaction.test.mjs` | no | committed `13f02e6`; verified at the checkpoint |
| TC1R.2 | `TC1R.2 app: send in flight repair` | F4 | `src/sessions/send.ts`, `src/sessions/send-edges.test.mjs` | no | committed `99d1e97`; verified at the checkpoint |
| TC1R.3 | `TC1R.3 app: stop-all compaction repair` | F5 | `src/sessions/process-actions.ts`, `src/sessions/stop-race.test.mjs` | no | committed `0c83714`; verified at the checkpoint |
| TC1R.4 | `TC1R.4 app: duration format repair` | F6 | `src/format.ts`, `src/format.test.mjs` | no | committed `a48807d`; verified at the checkpoint |
| TC1R.5 | `TC1R.5 app: draft back navigation repair` | F7 | `src/components/shell/useSessionUrl.ts`, `tests/session-history-nav.test.mjs` | yes | committed `33c8a04`; verified at the checkpoint |

Checkpoint (orchestrator alone): diffs read in full; own tests (UI file three times); each repair
reverted alone makes its new test fail; M1, M2 and every wave 1 recipe whose file was touched run
again (an `old` string that no longer matches is updated, not skipped); `npm run check`;
`npm run test:ui` once, alone; both coverage commands; preflight; one commit per slice.

Checkpoint results (2026-12-20, orchestrator alone; details in `app/.reports/briefs/TC1R-reports.md`):

- Tests added: 19 unit (858 to 877) and 2 Playwright (372 to 374); one Playwright test extended and
  retitled (the back-to-the-draft test of F7); none removed.
- `npm test` three times 877 of 877. `tests/session-history-nav.test.mjs` six times alone, 4 of 4.
- Mutation recipes: 23 of 23 caught (`app/.reports/tc1r-recipe-results.jsonl`). 18 wave 1 recipes on
  the five changed production files run again: all caught; `key-value` and `header-eq` of TC1.1 were
  updated to the new lines first. M1, M2, M3 caught against the whole unit suite.
- `npm run check` passed in the pre-commit hook of every commit.
- `npm run test:ui` once, alone, at `4df9939`: 374 of 374 in 28 min 59 s.
- `coverage:unit`: `server/` + `shared/` 96.6% lines, 89.3% branches, 94.0% functions (29 of 485
  never called); `src/` in unit tests 99 of 240 files, 79.1% lines, 94.1% functions.
- `coverage:ui` in full at `4df9939`: 374 of 374; 52 of 2,124 never called. Two of the 52 are a
  measurement loss (`tests/session-list.test.mjs` left no data in that run); without them the list
  is the same 50 as before the repairs. Corrected in the tool by `28b6ce8` (TC0.1 follow-up 3: unique
  data file names, recorded failures, a self-check in the report). No full coverage run after
  `28b6ce8`; the next is at the TC2 checkpoint.
- Preflight: based on `0e47cdb`; main checkout only the two chart files; no process left.

New faults outside F1 to F7, confirmed by the orchestrator's probes, not repaired, asked at the gate
as questions 123 to 130 (122 is the gate approval):

- 123: `--client-secret cs9` as two arguments is shown in clear (only the flags in `VALUE_FLAG_RE`
  hide the next argument).
- 124: `--max-tokens=4096` shows `--max-tokens=***` and `--env-file=./.env` shows `--env-file=***`
  (both new with the F1 repair; `MAX_TOKENS=4096` and `--env-file ./.env` were masked before).
- 130: a path of 32+ characters with a digit and no dot is masked as a secret. As an argument it was
  masked before (`node` + `***`); written into the command string it is masked since the F3 repair
  (`node ***`, before in clear). A program path as the first word stays readable.
- 125: the F3 repair is written in compressed lines to keep `server/mcp-consent.mjs` at 551 lines;
  the alternative is a new `server/mcp-redact.mjs`.
- 126: a refused `stop()` removes the compaction strip although the turn goes on (`process-actions.ts`).
- 127: a queue action (steer) posts a queued prompt while a typed send is unanswered (`drain.ts`).
- 128: after a refused first send on a live process the queue head says "runs after the current
  turn" although none runs (`Composer.tsx`); read in the code, not probed in a browser.
- 129: `formatBytes` prints `1024.0 KB` and `1023.5 B`, `formatRate` `1024 KB/s`, `formatRelative`
  `60m ago` and `24h ago` just below the next unit.
- Done in TC3.2 part 2 (`46cf3ba`): `app/README.md` lines 258 to 261 described the old back behaviour; it went
  to the docs slice TC3.2 of wave TC3. The plan cites `onPopState:61`, now line 62 (left as it is).
- `28b6ce8` self-check checked for a full run: `testFiles('test:ui', [])` gives the 50 test files.
- [x] Gate TC1R: approved by the user on 2026-12-20 (questions 122 to 130: a).
  122a wave TC1R approved. 123a, 126a, 127a, 128a, 129a: repair now. 124a: the masking of
  `--max-tokens=` and `--env-file=` stays, a test pins it. 125a: the redaction code moves to
  `server/mcp-redact.mjs`. 130a: a word that starts like a path and has two or more separators is
  shown, unless it follows a secret flag. The repairs run as wave TC1R2 with its own gate; wave TC2
  waits for that gate.

### Wave TC1R2: second repair wave (answers 123a to 130a; before wave TC2, own gate)

Briefs: `app/.reports/briefs/TC1R2-common.md`, `TC1R2-findings.md` and `TC1R2.<n>.md`. Subagents:
Opus, general-purpose. TC1R2.2 starts only after TC1R2.1 is verified and committed (same files),
TC1R2.5 only after TC1R2.4 is verified and committed.

| Slice | Name | Questions | Owns | Chromium | State |
|---|---|---|---|---|---|
| TC1R2.1 | `TC1R2.1 server: redaction own file` | 125 | `server/mcp-consent.mjs`, new `server/mcp-redact.mjs` | no | committed `84bb70b`; old and new compared on 92,482 definitions, 0 differ; verified at the checkpoint |
| TC1R2.2 | `TC1R2.2 server: redaction rule repairs` | 123, 124, 130 | `server/mcp-redact.mjs`, `server/mcp-consent.mjs`, `server/mcp-redaction.test.mjs` | no | committed `cc93fb3`; one follow-up (a word after `Bearer`, `Basic`, `Token` that follows a hiding flag is hidden too); my comparison old against new on 706,495 definitions: no value readable that was hidden before, except `/` paths; follow-up 2 `c5097c1` (test only); verified at the checkpoint |
| TC1R2.3 | `TC1R2.3 app: refused stop compaction` | 126 | `src/sessions/process-actions.ts`, `src/sessions/stop-race.test.mjs` | no | committed `660de7e`; own tests pass, diff read; verified at the checkpoint |
| TC1R2.4 | `TC1R2.4 app: queue actions wait` | 127 | `src/sessions/drain.ts`, `src/sessions/send.ts`, `src/sessions/send-edges.test.mjs`; two comments in `queue.ts`, `queue-actions.ts` | two Playwright files once | committed `51cc3e6`; own tests pass, diff read; verified at the checkpoint; follow-up 2 committed `56d28c2` (brief `app/.reports/briefs/TC1R2.4-followup2.md`): the guard of `51cc3e6` left a queued row behind when a turn ended before its typed send was answered (P1, new with this wave); the missed result now drains at the answer; one test on the real route in `tests/queue-head-turn.test.mjs`; unit suite 909 of 909 three times |
| TC1R2.5 | `TC1R2.5 app: queue head text` | 128 | `src/components/Composer.tsx` and, if needed, `src/components/composer/**`; new `tests/queue-head-turn.test.mjs`; the matching story and mock | yes | committed `3c6d0ef`; one follow-up (test for `starting`, one story note); head measured by me on `?session=` at 1440, 800, 480 (uncut, 205 px), draft has no head; verified at the checkpoint |
| TC1R2.6 | `TC1R2.6 app: formatter unit edges` | 129 | `src/format.ts`, `src/format.test.mjs` | none run | committed `a7b1fd8`; own tests pass, diff read; verified at the checkpoint |

Checkpoint (orchestrator alone): as for wave TC1R. Also: the moved redaction code is compared with
the old file text; wave 1 and TC1R recipes on `server/mcp-consent.mjs` get their new file name.

Open before the gate (asked 2026-12-20, not answered; ask again at the gate if still open):
- 131: the same row-left-behind fault after a row the queue itself sent (P2, on `main` already): repair in this wave (a) / record (b) / no defect (c).
- 132: words in quotes in the command string are shown in clear on the consent sheet (on `main` already): repair in this wave (a) / record (b) / no defect (c).
- Asked at the gate (2026-12-20), answered (see below): 133 approval of wave TC1R2; 134 lower the size and lint baselines of `server/mcp-consent.mjs`; 135 a waiting prompt goes out when a typed prompt is refused after an older turn ended (keep / wait for the next prompt); 136 the queue head reads `0 queued · no runnable prompts` while the last row is being sent; 137 `formatRate(Infinity)` and `formatRelative(ts, NaN)` print `Infinity MB/s` and `NaNd ago`, and a test pins it. 131 and 132 were asked again. The next question number is 138.
- A repair answer to 131, 132, 136 or 137 runs as a third repair wave (TC1R3) with its own checkpoint and gate before wave TC2.
- Points reported at the gate, no question: a row resumed or steered while a typed send is unanswered waits for the next prompt when that send is refused (the state of question 128); the mock queue playground reaches the new head text by resuming the paused row and "stop turn" (seen by me at 1440, 800, 480), it has no seeded state for it.
All six slices and the follow-ups are committed. A second follow-up of TC1R2.2, `c5097c1`, changes one test only: it pins again that the program word of a command is shown as written (one earlier test title got the words "a token-like program word").

Checkpoint results (2026-12-20, all at HEAD `c5097c1`, tree clean before and after):
- Mutation recipes: 45 of 45 of the wave caught; 43 of 43 earlier recipes on files the wave changed caught (five recipe texts updated because their code moved); M1 to M4 caught (M2 now in `server/mcp-redact.mjs`).
- `npm run test:ui`: 380 of 380 at the first attempt, 29 min 5 s. Six new titles, none removed (`.reports/tc1r2-ui-full.tap`).
- Unit tests: 909 of 909 (877 before the wave); 32 new titles, one renamed, none removed.
- `npm run coverage:unit`: `server/` and `shared/` 96.6% lines, 89.4% branches, 94.1% functions, 29 of 488 functions never called; `src/` 99 of 240 files loaded, 79.2% lines, 55 of 932 never called.
- `npm run coverage:ui`: 235 of 240 files loaded, 97.3% lines, 50 of 2,129 functions never called; self-check: all 51 test files left coverage data.
- Preflight: merge-base and `main` are `0e47cdb`; the main checkout has only the two chart files; no test process left.
- Not changed, to ask at the gate: the size baseline (551, file has 444 lines) and the lint baseline (1, file has 0) of `server/mcp-consent.mjs`.
Notes for the gate are in `app/.reports/briefs/TC1R2-reports.md`. Recipes: `app/.reports/briefs/TC1R2-recipes.jsonl`.

- [x] Gate TC1R2: approved 2026-12-20 (136b, all others a; the repairs start at once).

Answers at gate TC1R2: 133a wave approved; 131a and 132a repair now; 134a both baselines of `server/mcp-consent.mjs` lowered (size 551 to 444, the lint entry for one unused variable removed); 135a a waiting prompt goes out when a typed prompt is refused after an older turn ended (kept); 136b the head reads `0 queued · sending 1 now` while the last row is on its way; 137a the two formatters print `—` for impossible input. The next question number is 138.

### Wave TC1R3: third repair wave (answers 131a, 132a, 136b, 137a; before wave TC2, own gate)

Briefs: `app/.reports/briefs/TC1R3-common.md` and `TC1R3.<n>.md`. Subagents: Opus, general-purpose. Agent ids in `app/.reports/briefs/TC1R3-agents.txt`; my notes in `app/.reports/briefs/TC1R3-reports.md`.

| Slice | Name | Question | Owns | Chromium | State |
|---|---|---|---|---|---|
| TC1R3.1 | `TC1R3.1 app: drained row answer` | 131 | `src/sessions/drain.ts`, `src/sessions/send.ts`, `src/sessions/send-edges.test.mjs` or a new unit test file beside it; later one test in `tests/queue-head-turn.test.mjs`, after TC1R3.3 is committed | two Playwright files once | committed `aaa1167`; its real-route test `f9fdf29` |
| TC1R3.2 | `TC1R3.2 server: quoted words redaction` | 132 | `server/mcp-redact.mjs`, `server/mcp-redaction.test.mjs` | no | committed `25960d1` (one follow-up: quoted paths stay shown, the program word); follow-up 2 at the checkpoint, tests only, `b0bbc1e` |
| TC1R3.3 | `TC1R3.3 app: head while sending` | 136 | `src/components/composer/QueueHead.tsx` and, if needed, `src/components/Composer.tsx`, `src/components/QueuePanel.tsx`; `tests/queue-head-turn.test.mjs`; the matching story and mock | yes | committed `e6851a1` (one follow-up: the five tests in their own file) |
| TC1R3.4 | `TC1R3.4 app: formatter impossible input` | 137 | `src/format.ts`, `src/format.test.mjs` | no | committed `78ca926` (one follow-up: 139b) |
| TC1R3.5 | `TC1R3.5 mock: queue sending state` | 138 | `src/mock/MockComposerPlaygrounds.tsx`, the queue playground entry of `src/fixture-kit/scenarios/playgrounds.ts`, `tests/mock-queue-playground.test.mjs`; size entries of the mock file raised by me to 636 and 318 | yes | committed `68df07a` (one follow-up: scenario text and test) |

Checkpoint (orchestrator alone): as for wave TC1R2, with my own old-against-new comparison of the redaction (script `scratchpad/cmp2/cmp.mjs`).

Answered 2026-12-20 (138 by a rule, 139b; the work goes on without a stop): a mock may exceed its size limit where it has to in order to show every state it covers. So the mock queue playground gets the state of a row being sent and its file may grow past its size limit (slice TC1R3.5 `mock: queue sending state`, after TC1R3.3 has reported; I raise the file's size entries to the new exact numbers and report them); `formatAge` prints `—` for an impossible `now` (follow-up to TC1R3.4). The questions were: 138 the mock queue playground may not be able to show a row being sent (its file is at its size limit): record the gap (a) / rebuild the playground in a `mock:` slice (b). 139 `formatAge` with an impossible `now` prints the empty text (a) / `—` (b). The next question number is 140.

Asked 2026-12-20 during the wave (non-blocking, not answered; the work goes on with a): 140 a queued prompt can still stay behind when the answer to a send is handled between the result message and the state message that end a turn (my probe in the store harness; not seen in a browser; the same for a typed send): record it as an open defect (a) / repair now (b). 141 (asked 2026-12-20, non-blocking, not answered; nothing is changed until it is answered): a quote character written inside an argument of the `args` list lets a secret through on the consent sheet (`args: ['"--token=zq32"']` is shown in clear; on `main` too): repair now through the owner of TC1R3.2 (a) / record (b) / no defect (c). The next question number is 142.

Checkpoint run (2026-12-20, orchestrator alone, on the committed tree): the wave's 38 recipes are all caught; of the 78 earlier recipes rerun, 76 were caught, `command-words` is caught by other tests of its file than the one my list named, and `one-argv` (TC1R.1) passed every test, so its owner added one definition to an existing test (follow-up 2 of TC1R3.2, tests only, `b0bbc1e`; one test title is longer now) and both are caught again; M1 to M4 are caught. `npm run test:ui` 388 of 388 (30 min 18 s); `npm run coverage:unit` 928 of 928, run again after `b0bbc1e`; `npm run coverage:ui` 388 of 388 with all 53 test files in its self-check. The Playwright suite and `coverage:ui` ran on `cebe2e1`, before `b0bbc1e`, which changes one unit test file only. Figures: `server/` and `shared/` 96.7% lines, 29 of 510 functions never called; `src/` by unit tests 79.2% lines, 55 of 932 never called; `src/` by Playwright 97.3% lines, 50 of 2,130 never called; the never-called lists are the same as at gate TC1R2. No test title was removed (all 388 Playwright titles and all unit titles compared with gate TC1R2); unit +19, Playwright +8; one unit title is longer since `b0bbc1e`. The draft at `/` shows no queue head at 1440, 800 and 480 (my probe). Outputs: `app/.reports/tc1r3-*`; my notes and the gate points: `app/.reports/briefs/TC1R3-reports.md`.

Asked at gate TC1R3 (2026-12-20, not answered): 142 approval of wave TC1R3. 140 and 141 again (see above). 143 a quoted word that starts like a path keeps its parts with a separator readable, an exception to answer 132a that my follow-up brief made: keep it (a) / hide such parts like in any other quoted word, so `"C:/My Files/…"` shows `C:/My ***` (b). 144 a quoted program word with a secret in a later part is now shown with that part hidden and without its quotes (`"run --token zq27"` shows `run --token ***`), which changes "the program word is shown as written": keep (a) / put back, the secret is readable (b). 145 a click on a button of the mock composer playgrounds folds the composer card, so the head is hidden after `send` until the card is opened: the playgrounds' buttons keep the card open, a `mock:` slice (a) / leave (b). 146 `formatMegabytes`, `formatPercentNumber`, `formatScale` and `summaryPreview` print `NaN` or `Infinity` for impossible input: repair, they print `—` (a) / record for after the final gate (b) / leave (c). 147 while one prompt is being sent and another is paused the head reads `0 queued · 1 paused · paused waits for resume` and does not name the prompt on its way (also before the wave): record it here as an open wording point for after the final gate (a) / repair now with a text the user names (b) / intended (c). 148 the mock queue playground's own bar reads `1 / 8 queued` while the head reads `0 queued · sending 1 now`, because the bar counts the rows in the list: the bar says `1 / 8 rows` (a) / leave (b). 149 in the mock queue playground the button reads `send`, then `accept`, which is 13 px wider, so the buttons to its right move 12 px at 1440 and 800 wide: the button keeps one width (a) / leave (b). With 140: the store test helper ends a turn with the state message before the result message, the server sends the result first; that order is the moment 140 is about. Repairs chosen at this gate run as wave TC1R4 with its own gate before wave TC2. The next question number is 150.

- [x] Gate TC1R3: approved 2026-12-20 (140b, 147b, all others a). Decision: work that does not depend on an answer goes on, minor points are decided by the orchestrator, and a question is asked once.

Answers at gate TC1R3: 142a approved, the chosen repairs run first as wave TC1R4 with its own gate. 140b repair now. 141a repair now. 143a quoted paths stay readable. 144a the quoted program word keeps the new behaviour. 145a the mock playgrounds' buttons keep the card open. 146a the formatters print `—`. 147b repair now; the answer sets no text, so the head reads `0 queued · 1 paused · sending 1 now`, worded like 136b, and this is reported at the gate. 148a the mock bar reads `1 / 8 rows`. 149a the mock button keeps one width.

### Wave TC1R4: fourth repair wave (answers 140b, 141a, 145a, 146a, 147b, 148a, 149a; before wave TC2, own gate)

Briefs: `app/.reports/briefs/TC1R4-common.md` and `TC1R4.<n>.md`. Subagents: Opus, general-purpose. Agent ids in `app/.reports/briefs/TC1R4-agents.txt`; my notes in `app/.reports/briefs/TC1R4-reports.md`.

| Slice | Name | Question | Owns | Chromium | State |
|---|---|---|---|---|---|
| TC1R4.1 | `TC1R4.1 app: answer between messages` | 140 | `src/sessions/drain.ts`, `src/sessions/send.ts`, one call in `src/sessions/messages.ts`, `src/sessions/drain-answer.test.mjs`, `src/sessions/send-edges.test.mjs`, `src/sessions/store-harness.mjs` | no | verified and committed: `ede73d8` |
| TC1R4.2 | `TC1R4.2 server: quoted argument redaction` | 141 | `server/mcp-redact.mjs`, `server/mcp-redact.test.mjs`, `server/mcp-redaction.test.mjs` | no | verified (one follow-up) and committed: `0fb05fe` |
| TC1R4.3 | `TC1R4.3 app: head names sent prompt` | 147 | `src/components/composer/QueueHead.tsx`, the matching stories, `tests/queue-head-sending.test.mjs`, `tests/helpers/queue-head-page.mjs` | yes | verified and committed: `5be5efe` |
| TC1R4.4 | `TC1R4.4 app: formatters print dash` | 146 | `src/format.ts`, `src/format.test.mjs` | no | verified (one follow-up) and committed: `a9d14af` |
| TC1R4.5 | `TC1R4.5 mock: playground card and bar` | 145, 148, 149 | `src/mock/MockComposerPlaygrounds.tsx` and its stylesheet, the playground entries of `src/fixture-kit/scenarios/playgrounds.ts`, `tests/mock-queue-playground.test.mjs` | yes | verified and committed: `7adc752` (three mock size limits raised) |

Checkpoint (orchestrator alone): as for wave TC1R3, with my old-against-new comparison of the redaction (`scratchpad/cmp3/cmp.mjs`, old side = export of `9d39cca`). Smaller findings of this wave I decide myself and report at the gate; a question only where an answer changes what is built. The next question number is 150.

**Instruction of 2026-12-20, during wave TC1R4:** the remaining waves run without a stop and are reported once, at the final gate. So waves TC1R4, TC2 and TC3 run straight through. I do not stop at gates TC1R4 and TC2; I verify and commit each slice as before, decide small points myself and list them, and report once at the final gate (TC3). Nothing reaches `main`.

Because of that, wave TC2 started beside wave TC1R4 where the files do not overlap, and both get one checkpoint together (one full Playwright run and one coverage run for both).

- [x] Diffs read, every large rewrite compared assertion by assertion with its old version, own tests run, one commit per slice (all twelve committed on 2026-12-20/21).
- [x] Checkpoint TC1R4 + TC2 (no stop), 2026-12-21 on the committed tree: stale baselines lowered by a `tooling:` subagent (`ab220c4`; test duplication limit now 0.15%); 190 mutation recipes, 189 caught, the one gap (`unquoted.masked` in `server/mcp-redact.mjs`) closed by a new test (`ccaf196`); M1 to M4 each caught; full Playwright suite through `.githooks/pre-push` 439 of 439, exit 0; unit 940 of 940; `coverage:unit` and `coverage:ui` run (self-check: all 53 test files). Titles compared with the last gate: every removed or renamed test is mapped. Functions never called by Playwright: 51 of 2,133 (one new: the error path of reading a session's settings, covered by the unit suite).

### Wave TC2: repairs and merges (plan section "Wave TC2")

Briefs: `app/.reports/briefs/TC2-common.md` and `TC2.<n>.md`; agent ids in `TC2-agents.txt`; my notes in `TC2-reports.md`. Subagents: Opus, general-purpose. A slice starts when its files are free of wave TC1R4 and a slot is free (8 at once, 4 on Chromium).

| Slice | Name | Chromium | Starts after | State |
|---|---|---|---|---|
| TC2.1 | `TC2.1 app: composer test repairs` | yes | TC1R4.3 (queue head texts) | every old assertion mapped (none missing), follow-up 1 for ten weakened checks, my runs passed; committed: `a85f153` |
| TC2.2 | `TC2.2 app: shell test repairs` | yes | every old assertion mapped (none missing), follow-ups 1 and 2, my runs passed; committed: `7c52b64` |
| TC2.3 | `TC2.3 app: transcript test repairs` | yes | every old assertion mapped (none missing), follow-up 1, my runs passed three times; committed: `82449d1` |
| TC2.4 | `TC2.4 mock: primitive test repairs` | yes | TC1R4.5 (mock, `fixture-harness`) | every old assertion mapped (none missing), follow-up 1, my runs passed; committed: `a35486e` (storybook stylesheet size limit 3214 to 3222, raised by me) |
| TC2.5 | `TC2.5 server: server test repairs` | no | verified and committed: `b56b524` |
| TC2.6 | `TC2.6 app: session test repairs` | no | TC1R4.1 (`src/sessions`) | verified and committed: `ce48a38` |
| TC2.7 | `TC2.7 app: unit test repairs` | no | TC1R4.4 (`src/format.test.mjs`) | verified and committed: `13cb436` |

### Wave TC3

| Slice | State |
|---|---|
| TC3.1 `tooling: pre-push ui suite` | verified (refusal and no-run cases, and the passing run of the whole suite through the hook); committed: `cd70f78` |
| TC3.2 `docs: test rules report` | part 1 committed: `825b432`; part 2 committed: `46cf3ba` (`reports/test-coverage.md` with its index entry; `app/README.md` now says what browser back and leaving a draft do since F7) |

Final gate: one report for waves TC1R4, TC2 and TC3, then wait for the user's approval. Nothing reaches `main` unless the user says so. Points for that report are in `app/.reports/briefs/TC2-reports.md` (search FINAL LIST) and `TC1R4-reports.md`. Next question number: 150 (asked at the final gate: the fold on a stop).

### Wave TC3R (question 150, answer b on 2026-12-21: repair the fold on a stop now)

Asked at the final gate: 150 (the fold on a stop; answered b) and 151 (approval and `main`). Question 151 was answered on 2026-12-22 with the approval and the merge: waves TC1R4, TC2, TC3 and TC3R are approved, and `main` is fast-forwarded to this branch. Next question number: 152.

| Slice | State |
|---|---|
| TC3R.1 `app: stop keeps card open` | verified (diff read; own file 4 of 4 three times; my probe at 1440, 800 and 480: card stays `expanded`, focus back in the prompt) and committed: `60f927f` |

Checkpoint of wave TC3R on `7798c94` (2026-12-21): 5 mutation recipes of the repair, each caught; the earlier recipes on the touched files still caught; full Playwright suite through the pre-push hook exit 0, 443 of 443, 31 min 27 s (4 new titles, none gone); unit 940 of 940; both coverage commands exit 0 (`src/` Playwright 2,082 of 2,133 functions, 51 never called, same list; `server/` + `shared/` 96.6% lines, 29 never called: one timing-dependent callback in `server/attachment-lock.mjs:29` differs from the run before). Then the `docs:` follow-up to `reports/test-coverage.md` (TC3.2 part 3, brief `app/.reports/briefs/TC3.2-part3.md`), the report to the user, and the wait for the answer to 151.

Open findings (decision 103), not repaired on this branch:

- Dead code: the native `<details>` branches in `src/ui/reader-disclosures.ts`; no component renders `<details>`.
- `formatCost(1e307)` prints `$Infinity` and `formatRelative(-1e17, now)` prints `NaN/NaN`; the app cannot produce such input by my reading.
- Queue (140): a reconnect between a turn's result and the state message after it can still leave the waiting prompt in the queue until the next send.
- Consent sheet: a standalone `Bearer "zq1 zq2"` shows `Bearer *** zq2`; an `args` entry `"--token zq09"` followed by another entry shows that next entry. Neither shows more than before the repairs.
- The plain crew-card edge colour is a literal (`#232c37`, `crew-rail.css:220`), not a token; the crew rail renders 79 px wide at 800 and 480 while its stylesheet says 64 px.

Repaired in wave TC3R (`60f927f`): the composer card folded by itself when a stop disabled the focused prompt. Known limits of that repair: no story or mock shows a stopping session; during a stop from another window the focus is on the page with the card open until the stop ends.

Checked and not a defect: a paused prompt is edited in place and shows its files as a read-only strip without an upload status class.

## Publication (2026-12-22 to 2026-12-26)

The project is to be published in a public GitHub repository (question 152), and a GitHub Actions workflow runs the test suites; the pre-push hook is removed (question 153, answer b). Decision of 2026-12-26: sample data in fixtures, mocks, prototypes and documents is made up, and decisions are stated in the documents' own words. Answered on 2026-12-26: question 155, answer a (the repository is published as one commit on top of the licence commit that the GitHub repository already holds, and development goes on from that commit) and question 156, answer a (a small edit of the root `README.md`: no pointer leaves the repository, and the status line is current). Commit ids named in this file and in the reports are from the development history before publication and are not in the published repository. Next question number: 157.

| Slice | Files | State |
|---|---|---|
| CI.1 `tooling: github test workflow` | `.github/workflows/tests.yml`, `.githooks/pre-push` (deleted), the test sections of `AGENTS.md` and `app/README.md`, the Decisions table of `TEST-COVERAGE-PLAN.md`, one line of `reports/test-coverage.md` | written and checked by the orchestrator on 2026-12-26 |
| PUB.1 `tooling: made-up capture fixtures` | `fixtures/` (not `projects/`), root `scripts/`, `app/src/mock/replay/`, `captures.test.mjs` | written and checked by the orchestrator on 2026-12-26 |
| PUB.2 `proto: brand examples a-l` | `brand/` a to l, `design/`, `prototypes/` | written and checked by the orchestrator on 2026-12-26 |
| PUB.3 `proto: brand examples m-z` | `brand/` m to z; `brand/redesign/` (removed) | written and checked by the orchestrator on 2026-12-26 |
| PUB.4 `app/mock: made-up app examples` | `app/` except the files of PUB.1 and `app/README.md` | written and checked by the orchestrator on 2026-12-26 |
| PUB.5 `docs: reword notes` | `notes/` | written and checked by the orchestrator on 2026-12-26 |
| PUB.6 `docs: reword reports` | `reports/` except `test-coverage.md` and `index.html` | written and checked by the orchestrator on 2026-12-26 |
| PUB.7 `docs: reword root documents` | `README.md`, `AGENTS.md`, `DEV-ORCHESTRATOR.md`, `TODO.md`, `reports/test-coverage.md` | written and checked by the orchestrator on 2026-12-26 |
| PUB.8 `docs: reword plans and app readme` | `TEST-COVERAGE-PLAN.md`, `MAINTAINABILITY-PLAN.md`, `MAINTAINABILITY-PLAN-CHART.html`, `app/README.md` | written and checked by the orchestrator on 2026-12-26 |

PUBR: repairs after an independent review, on 2026-12-26, each by the owner of the file.

Briefs: `app/.reports/briefs/PUB-common.md`, `PUB.<n>.md`, `CI.1.md`, `CI.1-change1.md`, `PUBR-common.md`, `PUBR.<n>.md`.

**State on 2026-12-26, after the nine slices:**

- Removed from the tree: `brand/redesign/` (50 screenshots and its gallery page) and twelve screenshots in `reports/tooltips/` (four of the status dot, eight full frames; the crops stay); they could not be retaken with sample data. 17 report screenshots were retaken from the fixture app.
- The captures under `fixtures/` are rewritten by `scripts/scrub-capture.mjs`; a new recording goes through it before a commit (`fixtures/README.md`).
- The pre-push hook is deleted (153b); `.github/workflows/tests.yml` runs `npm run check` and the Playwright suite in four shards.
- Done on 2026-12-26: the repairs after the review (PUBR), one commit per slice, the Playwright suite in its four shards on the quiet machine (443 of 443), the report index, the report to the user.
- Published on 2026-12-26: `main` is one commit, `2b52359`, on top of the licence commit, pushed with a plain push; no other branch and no tag is pushed. The development history before publication is kept in a local branch, `history/pre-publication`, which is never pushed (so no `git push --all` in this repository).
- The first run of the workflow on GitHub (push of `2b52359`) succeeded: `check` in 2 min 39 s, and the four Playwright shards in 8 min 54 s, 5 min 7 s, 6 min 41 s and 5 min 2 s. The job results and step times were read from GitHub's public API; the job logs, and so the test counts, were not read. Neither known risk occurred (the 15 s page limit on the first load of each fixture server; a runner without the Cascadia Mono font).
- Nothing of the publication is left to do.

## Feature chunks (after the queue)

### 1. Command palette — Ctrl+K (done)

- Overlay input with a command list; arrow keys, Enter, Esc.
- `@sess <query>` switches sessions. Also accept a bare query after `@`.
- Fuzzy match: subsequence in the same order (`fbr` → `foo bar`), but rank literal
  substring and word-prefix matches above scattered subsequence matches.
- Commands: new session, close current session, stop current session, toggle session rail,
  copy current session id, open mock gallery (dev). Keep extras cheap.
- Session results show status dot, project, last-updated; Enter opens (attach if needed).

### 2. Session hotkeys — hold Ctrl (done)

- While Ctrl is held, show numeric overlays on the session rows in current sidebar order
  (`1..N`, N = row count), with the typed prefix at the start of the overlay.
- Digits are **collected**, not acted on immediately. Ctrl+1 does not switch; it starts `1`.
  The matching row highlights when the collected number is an exact session number.
- Keep collecting while the string is an exact match **or a prefix of any session number**.
  Reset to empty only when it is neither. (Otherwise 12 could never be typed when 1 exists.)
- On Ctrl release: exact match switches; empty or partial (prefix but not exact) does nothing.
- Non-digit key resets the collected number to empty; Ctrl stays held.
- No leading zero. No session 0; `0` may appear only as a later digit (10, 20, 101).
  Numbers with several digits are supported, not only 1–9.
- `Ctrl+↑/↓` still cycles previous/next; Esc cancels and clears.
- Numbers are positions in the current filtered list, so filtering changes them. Browsers
  reserve Ctrl+1–8; Electron intercepts them in the main process. Browser mode may not work.

### 3. Draft new session (replace the dialog) — done

- Clicking `+ new` creates one **draft** session immediately: selected, empty transcript,
  visible in the rail as “new session”.
- No dialog. Show cwd at the top of the fresh session; permission mode + model at the
  bottom near the composer, like Claude/Codex/OpenCode.
- First send turns the draft into a real session (spawn, then send). Navigating away
  discards an un-prompted draft. One draft at a time; only support multiple if it turns
  out simpler.
- Remove the NewSessionPanel route from the normal flow; keep its fields/styles.

### 4. Queued messages — done

**Findings: `notes/QUEUE-NOTES.md`. Implementation: `notes/QUEUE-IMPLEMENTATION.md`.** The CLI queues
a mid-turn message as its own turn; no ack, no echo, `queued_turn_count` stays 0.
Interrupt aborts the current turn but **drains** the queue (does not clear it). An aborted
result reports `$0`; the next result restates the true cost. The app-side queue is the
source of truth: further messages are held until the current `result`, cancel is
deterministic, **stop turn** is separate from **stop all**, and cost is monotonic.

- Implemented per session with states `queued → sending → failed`; a queued prompt renders
  as queued, can be cancelled before it runs, and shows in the composer's queue count.
- One prompt is written at a time, after the previous `result`. Provider-neutral: the app
  owns text/order/state; the provider only decides whether it accepts mid-turn input.
- Verified with stubs: busy send makes 0 POSTs, drain is one-per-result in order, cancel
  makes no POST, stop turn keeps the queue, stop all clears it (a process stop or an exit
  keeps it, decisions 64 and 75), a failed send blocks and retries, and an aborted `$0` result
  cannot lower the displayed cost.
- Queues and drafts now persist per session in `localStorage`
  (`skein.queues.v1.<session>`, `skein.draft.v1.<session>`; `__new__` for the draft
  composer). Reload restores optimistic rows and sends nothing. A row that was `sending`
  comes back as `failed` with a note that it may have been sent (decision 93); a failed row
  keeps its error. Fixture routes never touch these keys.
- Restored draft prompts now place the caret at the end. **Follow-up:** persist
  `selectionStart`/`selectionEnd` alongside the draft text and restore the exact
  cursor/selection on mount; define behavior when the prompt is edited, queued or
  attached to. Current behavior is end-only, not exact-position restoration.
- Real-CLI queueing behavior is the two-session evidence in `notes/QUEUE-NOTES.md`; the UI
  implementation itself made no model calls.

### 5. Settings page — done (E)

- Direction: **E**, the fixed-height modal with a section rail and an always-on content
  scrollbar.
- Implemented real defaults: default cwd, model, permission mode, effort and **send
  with** (`Ctrl/Cmd+Enter` default or `Enter`). Persisted under `skein.settings`; defaults
  apply to new drafts, while the send shortcut applies to the composer (draft and session)
  after Save. Topbar entry + `Mod+,`; General / New sessions / Dictation / About (decision 70);
  reset/cancel/save.
- The exploratory previews stay in `design/settings/preview.html`.

### 6. Attachments — file uploads + clipboard images

- App owns: picker, drag/drop, Ctrl+V image paste, previews, remove, size limits, upload/save,
  and inserting the attachment into the outgoing user message. The CLI owns whether it accepts
  image/file content and how the model sees it.
- Discovery: `notes/ATTACHMENTS-NOTES.md` (wire protocol) and `notes/ATTACHMENTS-CLIENT-NOTES.md`
  (browser/Electron clipboard + file mechanics) are both landed.
- Wire facts: images are inline base64 `image` blocks; documents use an inline `document`
  block; there is no generic `file` block, so arbitrary files use a disk path + `Read`.
  A malformed user frame is silently dropped — validate before writing.
- Client facts: picker, drop and Ctrl+V all yield `File` bytes in browser and Electron
  (no `File.path`); upload raw bytes, never base64 in the browser; object URLs for preview.
  Practical caps: 10 MB/image, 20–25 MB/file, 8 files, 40 MB/message.
- The existing 1 MB JSON send cap cannot carry attachments; add a raw upload endpoint and
  build the CLI content blocks at send time. Persistence across reload: don't in v1.
- **Open, not decided:** inlining small text files into the message, so Claude gets their
  text instead of an `[Attached file: ...]` path note it must open with `Read`. No slice
  has it.
- **Open, per-session folders (W2.19):** bypass mode skips the permission checks, so the
  read rule does not separate sessions there; macOS symlinked temp folders are not
  verified; a root with `*`, `?`, a control character, a backslash (POSIX) or a network
  path gets no read rule. See `notes/ATTACHMENTS-IMPLEMENTATION.md`, "Remaining limits".

### 7. In-app browser — safe remote content

- Goal: render remote web content inside Skein without exposing Electron, Node, the app DOM,
  the session API, or local files to the loaded site.
- Electron path: a separate `WebContentsView` (not `<webview>`/iframe) with
  `sandbox:true`, `contextIsolation:true`, `nodeIntegration:false`, no preload, its own
  non-persistent session partition. Deny permissions, popups, downloads; block `file://`,
  loopback/private-IP requests, custom protocols; clear the partition on close.
- Browser path: `notes/IFRAME-BROWSER-NOTES.md` is landed. `sandbox="allow-scripts allow-forms"`
  without `allow-same-origin` blocks host DOM, storage, top navigation, popups, downloads,
  clipboard and media, but **not** network requests. 26/32 sampled homepages refuse framing,
  and a refusal is not reliably detectable (`load` still fires). `allow-same-origin` with
  `allow-scripts` is a full escape. Default browser mode to opening URLs externally; only a
  curated, allowlisted iframe preview is defensible.
- Electron path: `notes/INAPP-BROWSER-NOTES.md` is landed. A main-owned `WebContentsView` with
  sandbox, contextIsolation, no preload, `webviewTag:false`, a non-persistent partition and
  navigation/permission/download blocks kept `require`/`process`/IPC/host DOM/cookies and
  `file://` out. DNS rebinding could still reach the loopback API — now addressed below.
- **API hardening (implemented):** the API requires `Content-Type: application/json`,
  rejects cross-site `Sec-Fetch-Site`, rejects `Origin` that does not match the request
  host, and rejects non-loopback `Host` headers (DNS rebinding). This closes the
  `text/plain` blind-write and makes the loopback control plane same-origin only. The missing
  access key is its own entry: "No access key on the local server" above.
- Remaining Electron work: integrate the view (bounds, close, partition cleanup), block
  private-IP/loopback egress from untrusted content, and decide the navigation allowlist.
  Renderer isolation alone is not the whole boundary; network policy and API auth are.

### 8. Usage windows / credits

- Discovery landed: `notes/USAGE-NOTES.md`. The passive `rate_limit_event` carries
  `seven_day` / `seven_day_overage_included` utilization (0–1), reset epoch, status and
  overage fields; no credits and no model scope.
- `/usage` is a **$0 local command** and emits a structured `usage_report`:
  `rate_limits.limits[]` with `kind` (`weekly_all`/`weekly_scoped`), integer `percent`,
  ISO `resets_at`, `scope.model.display_name`, `severity`, `is_active`; plus
  `extra_usage` (`is_enabled`, `monthly_limit`, `used_credits`, `utilization`, `currency`).
- Prefer the **`get_usage` control request** over spawning `/usage`: same $0, no
  transcript entry, and more detail (`subscription_type`, `spend`, `model_scoped`,
  `seven_day_breakdown`, `weekly_scoped_shares`). See `notes/MODEL-EFFORT-NOTES.md`.
- No polling: fetch on popover open, cache ~60 s, never block sending. Do not mix percent
  (0–100) with utilization (0–1).
- UI: small status popover in the topbar, one line per window, with “resets in …”.
- Credits/balance: use `extra_usage`; if `is_enabled` is false, show “not enabled”, not a
  balance. Do not scrape the account page inside the app.

### 9. Shared provider interface

- Refactor before adding Codex/another provider; incremental, not a rewrite.
- Canonical app types: Session, Message block, Attachment, ModelInfo, Usage, Task/branch.
- Provider adapter: list/open/create/send/interrupt/stop, index/load history, model metadata,
  usage/context, attachments, permissions.
- Capability flags per provider: accepts mid-turn input, queued survives interrupt, can cancel
  one queued message, images/files, permission prompts, context telemetry, effort levels,
  model switching.
- Claude's control channel exposes `get_settings`, `apply_flag_settings` (`effortLevel`,
  `ultracode`), `set_model`, `get_usage`, `get_context_usage`; keep these behind the adapter.
- The UI must not branch on provider; keep provider-native event logs at the edge and
  normalize into the app event stream. Claude remains the first adapter.
- Needed for the cross-provider handoff idea; do not couple sessions to Claude-only fields.

### 10. Model & context indicator

- Show model id (`init.model`) and CLI version (`init.claude_code_version`) separately; no
  semantic model version exists in the stream. “Fable 5.2” is disk-only.
- Context window comes from `result.modelUsage[model].contextWindow` (not `init`, not
  streaming); max output from the same object.
- Used tokens = last request prompt: `input_tokens + cache_read_input_tokens +
  cache_creation_input_tokens`, using the last non-advisor/compaction `usage.iterations`
  entry. Update on `message_delta`; window/percentage after the first `result`.
- Do not use top-level `result.usage` (sums API calls) or cumulative `modelUsage` (includes
  subagents). `/context` is an on-demand $0 command but appends a report; not a poll.
- Prefer the `get_context_usage` control request on demand: category tokens,
  `totalTokens`, `maxTokens`, `percentage`, no transcript entry. It is a snapshot of the
  current context composition, not the last-request prompt meter; do not mix the metrics.
- Findings: `notes/MODEL-CONTEXT-NOTES.md`, `notes/MODEL-EFFORT-NOTES.md`.

### 11. Effort selector (next to the model) — done

- Levels: `low`, `medium`, `high`, `xhigh`, `max`; blank means CLI/default. The CLI also
  has `/effort auto` and `ultracode`, but the spawn flag only accepts the five.
- Implemented in the draft and the live-session composer action row; draft sends `--effort`,
  the action row reads `get_settings.applied` and changes it with `apply_flag_settings` (no
  transcript row). Control requests are correlated, timed out and never buffered as events.
- Draft/new session: show the selector next to the model field; pass `--effort` at spawn.
- Running session: show the applied model and effort in the composer action row. Read them
  with `get_settings` (`applied.effort`, `applied.model`, `applied.ultracode`), not the
  requested value; caps/downgrades can change it. Change it with
  `apply_flag_settings {effortLevel}` over stdin; update only on a success response and
  keep the old value on refusal.
- Per-model effort tables are not exposed. Do not parse the binary; offer the five levels
  and show the effective value. `max` was accepted for haiku/sonnet/opus/fable, but that
  does not prove every model honours every level.
- Model list remains a small alias table (`sonnet`, `opus`, `haiku`, `fable`, `best`,
  `sonnet[1m]`, `opus[1m]`, `fable[1m]`, `opusplan`, `default`); `/model` is text-only.
- Findings: `notes/MODEL-EFFORT-NOTES.md`.

### 12. Slash commands & MCP management — consent done, manager next

- The composer currently sends slash commands through the normal prompt path. Some local
  commands work (`/effort`, `/model`, `/context`, `/usage`), but terminal/UI commands do not:
  `/mcp` only returns a text summary ("Use /mcp in the terminal for details").
- Needed: a command registry/interceptor with `/` autocomplete, a clear split between
  app-native commands, CLI local commands, model-prompt commands, and terminal-only commands.
- **Project MCP consent (phase 1) — done (`0307f0d`, `0d4b1b1`).** Create and attach inspect
  `<cwd>/.mcp.json` before spawning or resuming; send does the same when it would resume a
  stopped/on-disk session. No consent is `428`, a changed hash is `409`, and an unknown
  selected name is `400`. Zero selected uses `--strict-mcp-config` only; a
  subset/all writes a private temp config and uses both `--strict-mcp-config` and
  `--mcp-config`. Approvals live in `localStorage` under `skein.mcpConsent.v1`, keyed by
  project + hash; "start without" is not persisted. The renderer opens the 05 sheet before
  create, before attach and before a send that would resume a stopped/on-disk session.
  Details and verification: `notes/UI-V08-NOTES.md`.
- **Next: native MCP manager.** The gate is deliberately not a manager: list configured
  servers and status, scopes (`local`/`project`/`user`), transport, tools, add/edit/remove,
  enable/disable, authenticate/re-authenticate, restart. Decide whether to use config files,
  `claude mcp` CLI commands, or SDK control requests; never auto-run untrusted project
  servers. Secrets/env handling and a safe apply/restart path. Keep the phase-1 consent
  boundary in front of any write or spawn path.
- **Known MCP gaps.** The real Claude/MCP server was not exercised (the gate was verified with
  fixtures/stubs); Windows `chmod` on the temp config is best-effort because POSIX mode bits
  are not fully enforceable there.
- Also account for `/permissions`, `/config`, `/agents`, `/hooks`, `/plugins`, `/memory`,
  `/login`, `/logout`, `/resume`, `/rewind`, `/export`, `/help`, `/vim`, `/terminal-setup`
  and similar UI/file commands that cannot work as a plain prompt.
- Discovery: `reports/slash-commands-and-mcp-discovery.md` (full source report);
  browser-readable version at `reports/slash-commands-and-mcp.html`.
- Reports index: `reports/index.html` (newest first). Regenerate with
  `node reports/build-index.mjs`; verify with `node reports/check-index.mjs`.
- The command-registry UI still waits for the command matrix and the MCP write path.

### 13. Wrapped slash-command answers — explore

- Local slash commands currently fall through as ordinary assistant markdown. `/context` is
  the clear example: the CLI emits `context_usage` / `get_context_usage` categories and
  details, but the transcript shows only the human-readable table.
- Explore a command-answer wrapper: when a local command emits structured data, render it as
  a native card instead of raw text, with a "show raw" fallback. Unknown or legacy commands
  keep the current markdown path.
- `/context` first: a composition card from `get_context_usage` on a live/resumed session
  (categories, `messageBreakdown`, memory files, agents, skills, MCP tools/instructions).
  Use the on-disk `contextUsage` snapshot for replay only when present. Do not parse the
  human table or invent categories.
- Mock: `brand/context-card.html` (committed `cb083a5`). It is a standalone study, not the
  live component; the production wrapper still needs a transcript entry and renderer.
- Context-ring popup: once the live wrapper exists, reuse a compact version of the same card
  inside the composer's `ContextStatus` popover — same category colors and high-level rows, no
  second breakdown list. Feed it from `get_context_usage` (`summary`), not `/context`.
  Blocked on the production `/context` wrapper.
- Other candidates: `/usage` and `/cost` (`usage_report`), `/mcp` (summary plus manage),
  `/model`, `/effort`, `/config`, `/status`, `/permissions`. One shared local-command card
  renderer, not one-off markup per command.
- Decide per command: native card, wrapped text, or pass-through. Mark stale snapshots and
  live values honestly. Avoid running `/context` just to populate the card; it appends a
  report to the transcript.
- Open questions: card vs wrapper for text-only answers, live vs replay freshness, what to
  show when no composition snapshot exists, and whether `/context` should remain available
  as an explicit raw action.

### 14. v08/v09 session shell follow-ups

- **Final shell parity — done (`3702e16`).** `MockSessionView` uses the production
  v08/v09 shell; the storybook was 37 stories / 31 `COVERAGE` files at that pass, now
  38 / 32 after the follow-up. The main header has five right-aligned metrics and 22px
  rail toggles, no ring or stop; the branch keeps both. The composer has the tail
  preview, `ContextStatus` popover and persisted drafts/queues. Details and
  measurements: `notes/UI-V08-NOTES.md` and `reports/final-shell-parity.md`.
- **Shell follow-up — done (`a2df48d`, studies `67d9ddf`).** Icon-only 24×24
  `MicButton` (14px glyph, red recording, amber loading/finalizing, red error,
  reduced-motion pause) used by `DictationControl` and `DraftView`; flat
  `SidebarToggle` and `HeaderAgentSelect` trigger plus the flat 300px 10d menu;
  9px production/mock type floor; Settings → General Transcript/Composer width
  sliders; separator-free composer action row; full-text 30px queue rows;
  running-tool spinner; 38-story storybook with Forms and a `MicButton` parent
  row; 99-check mock pass. The studies commit adds the 24px mic states and the
  metric-icons recommendation. Current counts and measurements:
  `notes/UI-V08-NOTES.md` § Shell follow-up (2026-12-06) and
  `reports/final-shell-parity.md` § Follow-up.
- **Composer effort saving state — done (`e33e899`).** `SessionView` passes
  `effortPending || settings.saving`, so the effort rail disables and reads `checking…` while a
  save is in flight instead of looking stuck. The readout and disabled rail are the visible
  saving state.
- **Main-header process stop is gone.** Decision: the header has no stop split, so no header
  or composer control kills the process. Stop turn/stop all remain in the composer; process
  stop remains in the command palette's stop/close commands and in the store. Do not
  reintroduce a header kill control without asking.
- **Steer is local.** The v09 queue's steer action moves a pending row to the front; it does not
  write a mid-turn message to the provider. The row still runs after the current result. This is
  the intended behavior until the provider exposes a safe mid-turn steer path.
- **Other honest gaps.** `compact` inserts `/compact` and never sends; real project MCP
  server execution is still unexercised; the queue list shows the visible-row count from Settings (`queueVisibleRows`) and scrolls past it;
  restored attachment ids stay valid across a server restart while the server keeps the files
  (W2.19; see `notes/ATTACHMENTS-IMPLEMENTATION.md`).

## Later / ideas

- **Desktop app without a port.** The desktop app talks to its own server on a fixed
  port (29417, `app/electron/server-port.mjs`, W2.20). Possible follow-up: IPC, or an own
  scheme such as `skein://app`, so no port is needed (decision 66). Results of 2026-12-17:
  before W2.20 every desktop start had a new random port, so the browser storage (settings,
  drafts, waiting prompts) was empty after each restart. Now the port is fixed; if another
  program holds it, that run uses a free port and the saved data is missing until the next
  normal start.
- **Local speech-to-text.** Electron-first; browser optional. Requirements:
  fully offline (audio never leaves the machine), push-to-talk and VAD,
  **streaming partials** so the composer shows recognized text as it is spoken,
  punctuation/casing, CPU and GPU paths, Windows 10 + macOS with no installs
  except model files, and licence/language review. Show partials as ghost/inline
  text and commit the final transcript on endpoint; Esc cancels without
  inserting. Parakeet was the first candidate but is rejected for streaming;
  see the findings below.
- **Findings: `notes/SPEECH-TO-TEXT-NOTES.md`.** Primary: `sherpa-onnx-node` in an Electron
  `utilityProcess` with **Kroko Community 128-L EN** (68 MB, native punctuation/casing,
  streaming). Measured on a desktop CPU of 2013 without AVX2: first partial 1.5 s, partial cadence 1.3 s,
  release→final 160–250 ms, 244 MB utility-process working set, ~14× real time.
  **Parakeet is rejected as the streaming engine** (offline; chunked re-decode is O(n²)).
  Nemotron Streaming EN 0.6B is the quality tier (630 MB, 0.7 s first partial, ~0.8× real
  time here). WASM works but is ~4–5× slower than native Kroko; optional browser fallback.
  Web Speech local processing fails in Electron; cloud mode is rejected. Kroko licence
  (CC-BY-SA) and macOS are unverified.
- **Spike: `notes/STT-SPIKE-NOTES.md`.** Hold-to-talk dictation runs end-to-end in the
  existing-session `Composer`: lazy `utilityProcess` worker, narrow `window.skeinStt` preload,
  mic capture at 16 kHz through an AudioWorklet + MessagePort, live partials in the textarea,
  final on release, `Esc` cancels, `Ctrl+Space` with the session-picker HUD suppressed,
  Electron-only. The pinned Kroko model lives under `<userData>/models/stt/kroko-en-128/`;
  first use migrates an existing PoC copy or downloads the archive with Range resume, live
  progress, cancel, SHA-256 verification and extraction. `SKEIN_STT_MODEL` remains a
  development override. The draft and the session composer use the same control and first-use panel. Remaining
  model-manager work: a dedicated manage/delete screen (the bridge exposes `deleteModel`
  but no control uses it), re-download/reveal and macOS verification. No downloader
  implementation is pending.
- **Local text-to-speech.** Find a good offline TTS engine (quality, latency,
  streaming, voice choice, licence, Windows support) and read assistant replies
  aloud. Per-session voice/rate, stop/cancel, and never send text or audio to a
  cloud service. Keep it behind a small speech interface so the engine can be
  swapped; evaluate before choosing.
- **Session sidebar views.** Add alternate groupings for the session rail: **by project**
  and **by status** (working / active / idle / error). Keep the current flat recent list
  as the default. View switcher belongs in the sidebar header, not in Settings; preserve
  the hotkey order and the filter. Open question: whether status grouping earns its
  space day to day, since few sessions are working at once. Explore after the rail
  filters land; not scheduled.
- **Crew sidebar as a real sidebar with tabs.** Turn the right-hand crew rail into a
  proper multi-tab sidebar (e.g. crew / context / files / shortcuts), with the same
  resizer and collapse behavior as the left rail. Keep the transcript as the primary
  column; tabs must not steal width from the composer. Decide whether the crew tab is
  the default or remembers its last tab; not scheduled.
- **Home / dashboard page.** Explore a real home surface for every running agent:
  subagents grouped under their parent agent, parents grouped by project, so a fan-out
  reads at a glance. Open questions: whether it replaces the current empty-selection
  home or becomes a separate route; the default grouping and order; how status, counts
  and click-through to the session or branch are shown; and what it does when nothing
  is running. Reuse the shared shell, rail and composer conventions where they apply;
  not scheduled.
- **More keyboard shortcuts.** Add explicit shortcuts beyond the hold-Ctrl session
  picker, starting with **Ctrl+B** to toggle the left session sidebar. Also consider
  toggling the right sidebar, focus composer, new session, and settings. Do not shadow
  the hold-Ctrl numeric picker, Ctrl+K palette, Ctrl+Space dictation, or Ctrl+,.
  Caveat: in a plain browser Ctrl+B is reserved for the bookmarks bar and may not
  reach the page; Electron is the reliable target. Shortcut list belongs in the F1
  overlay below, not scattered in tooltips.
- **F1 shortcut overlay.** Open a keyboard-shortcut reference from **F1**, either as a
  modal or a right-sidebar tab. Group by context (session, composer, picker, global),
  show the effective chord per platform, and close on Esc. It should be discoverable
  from Settings and the palette as well; not scheduled.
- Cross-provider handoff: export a canonical session + start a new provider session with a
  summary; keep both linked. Not scheduled.
- Sleep/idle policy for attached sessions. Not scheduled.
- Packaging/signing for Electron. Not scheduled.
- **Model picker in the composer.** Built in W2.22: model, effort and permission mode are one
  shared group in the prompt field and on the Settings page "New sessions" (decision 68).
  A stopped session shows its remembered model (decision 73).
