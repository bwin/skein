# Test coverage plan

**Analysed commit: `f723286`** (tip of `main` on 2026-12-19). Written 2026-12-19 from a measured
review of that commit: both test suites were run, coverage was measured per layer, four
behaviours were broken on purpose to see whether a test notices, and five reviewers read every
test file.

This plan is addressed to the orchestrator session described in `DEV-ORCHESTRATOR.md`: you plan,
brief, verify and commit; subagents implement every slice. Read `AGENTS.md` and
`DEV-ORCHESTRATOR.md` first; they are authoritative, and where this plan is stricter, this plan
applies.

Line numbers in this plan are positions at `f723286`. They are premises, not facts about your
tree: every brief tells its subagent to re-locate the code before it writes anything.

## Goal

1. Every behaviour that was proven or measured to be unprotected gets a test that fails when the
   behaviour breaks.
2. Tests that cannot fail, test a stand-in, or repeat another test are repaired or merged.
3. Coverage can be measured again with one command, and the Playwright suite runs before a push
   (replaced on 2026-12-22 by the GitHub workflow, question 153, answer b).

Behaviour and appearance of the app do not change. This plan adds and repairs tests; the only
production edits are the ones listed under decision 102.

## Where things stand (measured at `f723286`)

| Suite | Result | Gates a commit? |
|---|---|---|
| Unit, `npm test` | 551 of 551 pass, 50 s | Yes, through `npm run check` and the pre-commit hook |
| Playwright, `npm run test:ui` | 275 of 275 pass, 20 min | No |

| Layer | Figure |
|---|---|
| `server/` + `shared/`, unit tests, test files excluded | 86% lines, 81% branches, 86% functions |
| `src/`, unit tests | 76 of 240 production files loaded; in those 86% lines, 92% functions |
| `src/`, Playwright | 1,925 of 2,103 functions called (92%); the 178 never called are in appendix B |
| `electron/` | only `server-port.mjs` has a test |
| `scripts/check-*.mjs`, `scripts/eslint-skein-rules.mjs` | no tests |

"Called" is not "checked". These four changes were applied together in one run and **no test
failed**, so none of the four is caught (full unit suite, plus `stop-queue`, `composer-queue`,
`overlays`, `shell-draft` and `tool-group-forming` from the Playwright suite; the rest of the
Playwright suite was not run against them):

| Id | File | Change | What it breaks |
|---|---|---|---|
| M1 | `app/src/sessions/process-actions.ts` | `const release = holdDrain(id)` → `const release = () => {}` | A result racing a stop sends the next prompt into a dying process |
| M2 | `app/server/mcp-consent.mjs` | `function redactUrl(value) {` → `function redactUrl(value) { return String(value)` | Credentials in an MCP server URL show in the consent sheet |
| M3 | `app/src/sessions/mcp-consent.ts` | `if (!stored \|\| stored.hash !== info.hash) return null` → `if (!stored) return null` | A stored approval is reused after `.mcp.json` changed |
| M4 | `app/src/markdown.ts` | `return DOMPurify.sanitize(raw)` → `return raw` | Model output is rendered unsanitised |

## Step 0: before anything else

1. Run the preflight in `DEV-ORCHESTRATOR.md`, with check b read for this plan: at the first
   start `git diff f723286 main -- app` prints nothing (`main` is ahead of `f723286` by this plan
   file only; the comparison with `3d6cac2` in that file belongs to the maintainability plan).
   At every later check `main` is where the previous check recorded it, or the user has said
   what moved it. The two untracked chart files in the main checkout are accepted (answer 80).
2. A new worktree has no dependencies: run `npm ci` in `app/`. Playwright's Chromium must be
   installed (`npx playwright install chromium` if `npm run test:ui` says it is missing).
3. Run `npm run check` and `npm run test:ui` once and record the result. If either fails before
   any slice has started, stop and ask.

## Rules for every slice

These go into every brief, word for word where it matters.

**Scope**

- Tests and test helpers only. A production file is edited only where decision 102 lists it.
- **A new test that fails because the app is wrong** (decision 103): do not change the app, do
  not weaken the test, do not commit it failing and do not mark it `skip` or `todo`. Leave the
  test out, report the finding with the failing output, and go on with the rest of the slice.
- No test is removed except in a wave 2 slice, and only with the mapping described under
  "Removing a test".
- Do not weaken a rule, threshold or baseline. If a check cannot pass without that, stop and
  report.

**How tests are written**

- No `skip`, `todo` or `only`.
- No fixed waits in new tests: no `waitForTimeout`, no `setTimeout` used as a sleep. Wait for a
  condition. A negative ("nothing happened") is proven by waiting for a later event that would
  only come after it, not by sleeping.
- Do not read animated values (opacity, box-shadow, transform of a pulsing or moving element).
  Open the page with `reducedMotion: 'reduce'` or assert the class.
- A test's title says what its assertions check, no more.
- A UI behaviour is tested by doing what the user does: a real click, key press or drag. A store
  call is allowed for setting a scene up, never for the action the title names.
- A UI behaviour is tested on the real route (`/` for the draft, `?session=…` for a session,
  through the fixture server with the stub CLI). A storybook story or mock scenario is used only
  for a state the real route cannot reach, and only when it mounts the production component. A
  story-local stand-in is never the thing under test.
- Geometry rules are measured as bounding boxes; a computed CSS declaration is not evidence.
- Where a layout differs by width, test at 1440, 800 and 480.
- Unit tests load TypeScript with `loadTs` from `app/tests/helpers/load-ts.mjs`.
- Every Playwright page collects console errors and page errors through the shared watcher
  (TC0.2) and fails on any.
- Use the shared helpers from wave 0. Do not copy a launch block, a watcher, a fake request or a
  fixture builder.

**Limits that the check enforces**

- A file stays under 400 lines, a function under 150. These test files are over the limit and
  listed in the baseline; they may not grow, so new cases go into a new file:
  `tests/assistant-turn-collapse.test.mjs` (646), `tests/slash-focus.test.mjs` (501),
  `tests/shell-draft.test.mjs` (500), `tests/composer-queue.test.mjs` (450),
  `tests/overlays.test.mjs` (402).
- Duplication thresholds only go down: all test files together 2.56%; `server/`, `shared/` and
  `scripts/` 0%. A helper under `server/` or `scripts/` that is not a `*.test.mjs` file counts
  towards that folder's 0%.
- `tsconfig.server.json` type-checks every `.mjs` under `server/` and `shared/`, test files
  included, and a file that is not in the baseline may have no error. A new server test file or
  helper must be clean under `npm run check:server-types`.

**Safety**

- Only the stub CLI. No real Claude process, no network, no model download, no microphone.
- Never start Electron. Chromium runs headless only; no window may take focus.
- Tests never touch the user's real sessions, attachments or preferences
  (`CLAUDE_PROJECTS_DIR`, `SKEIN_ATTACHMENTS_DIR`, a fresh browser context per page).
  `server/attachment-isolation.test.mjs` fails when a new test or script can open the default
  attachment folder; use the helpers that move it.

## Parallel work in one worktree

All subagents edit the same worktree. These rules keep them apart.

- **One writer per file, per wave.** The ownership column of each wave table is binding. A file
  not listed for a slice is read-only for it. A slice that needs a change in someone else's
  file reports that and stops on that point.
- **Subagents run only their own test files**: `node --test <their files>` from `app/`. They do
  not run `npm run test:ui`, and they treat a failure of `npm run check` in a file they do not
  own as not theirs.
- **Subagents never change a production file to see a test fail.** Other agents' Playwright
  pages are served the live source. Each slice reports a **mutation recipe** per new test
  group: file, one line of original text, its replacement, and the test that must then fail.
  The orchestrator applies the recipes itself at the checkpoint, one at a time, with no agent
  running (see "How every slice is verified").
- **Subagents do not use git** beyond `git status` and `git diff`: no commit, stash, checkout,
  reset or branch switch. The orchestrator commits.
- **No background jobs** are left running when a subagent reports.
- **Concurrency:** at most 8 subagents at once, and at most 4 of those may be slices marked
  **UI** (they run Chromium; under heavier load three timing-sensitive tests failed during the
  review). Start the next slice of a wave as soon as one finishes.
- Before the first UI slice of a wave starts, the orchestrator runs one Playwright file once
  (`node --test tests/stop-queue.test.mjs`) so Vite's dependency cache is warm and parallel
  runs only read it.
- **Commits** happen at the checkpoint, when every subagent of the wave has reported: one
  commit per slice, staging only that slice's files. The pre-commit hook checks the whole tree,
  so a commit made while another agent is mid-edit can fail for no fault of the slice. Never
  pass `--no-verify`.

## Models

- **Every implementing subagent: Opus 5.5.** Pass `model: "opus"` explicitly on every spawn.
- Use an agent type that can run shell commands and edit files (`general-purpose`). Every slice
  runs `node --test`; an agent type without a shell cannot do the work.
- Orchestrator: Fable 5.2 at high effort is the recommendation; the user decides. The
  orchestrator is the only judge of the subagents' work, so it should not be weaker than the
  model a failed slice is escalated to.
- The session is long and its context will be summarised more than once. After every spawn,
  report, verification and commit, record the state of each slice in `TODO.md`; this plan and
  that record are what a summarised session resumes from.
- If a slice fails verification twice, send the third attempt to Fable 5.2 and tell the user.
- Subagent names carry the step id and the ownership prefix, as in the tables below, for
  example `TC1.14 app: queue interaction tests`.

## Decisions

All answered by the user on 2026-12-19.

| No. | Question | Answer |
|---|---|---|
| 100 | Act on the findings of the review? | Yes: every improvement the review suggests is made, the repairs and merges as well. |
| 101 | What runs from the Playwright suite, and when? | **c:** the full suite in a pre-push hook, about 20 minutes per push. Nothing from it joins `npm run check`. **Replaced on 2026-12-22 by question 153, answer b:** the hook is removed; GitHub Actions runs the suites. |
| 102 | May production files change so a unit test can reach the code? | **a:** yes, limited to the word `export` on three private functions (the queue keyboard reorder target `keyTarget`, `crewOrder`, the dictation resampler) and to moving the URL and sender guards unchanged from `electron/main.mjs` into `electron/guards.mjs`. No behaviour change. |
| 103 | A new test fails because the app is wrong. | **a:** the slice leaves that test out and reports it; the user decides per finding at the gate. |
| 104 | How does this plan reach the orchestrator? | **a:** committed, and `main` fast-forwarded to that commit. |
| 105 | The repository has no git remote, so the pre-push hook of 101 never fires today. What should guard `main` until a remote exists? a) a written rule: the full suite passes before anything is merged into `main`. b) a small fast group joins `npm run check` after all. c) nothing more. | **c:** nothing more guards `main`. The pre-push hook is built as decided (TC3.1) and stays dormant until a remote exists. TC3.2 writes no merge rule, and TC3.1 owns only `.githooks/pre-push`. **Replaced on 2026-12-22 by question 153, answer b:** the repository has a remote, the hook is removed, and GitHub Actions runs the suites. |

Questions the orchestrator asks continue at 106.

## Evidence tags

Every item in a slice carries one of these.

- **[proven]**: the behaviour was broken and no test failed (M1 to M4).
- **[measured]**: coverage shows that no test runs this code.
- **[reported]**: a reviewer read the tests and found no assertion, a weak test or a duplicate;
  the orchestrator of the review did not re-check it. **The subagent confirms a [reported] item
  first** (reads both sides) and lists in its report every item that turned out to be covered
  or not a duplicate. Such an item is dropped, not forced.

A tag in a slice heading covers only the functions and line ranges that heading lists. Every
other bullet of the slice is [reported] unless it carries its own tag.

## How every slice is verified

The orchestrator does this itself, at the checkpoint of each wave, with no subagent running. A
subagent's summary is not evidence.

1. **Own tests pass alone**: `node --test <the slice's files>`; a UI slice three times in a row.
2. **No fixed waits added**: the slice's diff has no new `waitForTimeout` and no new
   `setTimeout(` in a test file.
3. **Removals** (wave 2 only) have their mapping checked: see below.
4. **`npm run check` passes** with all slices of the wave in the tree. Then **commit** the
   slices, one commit each.
5. **Mutation recipes, only after the commits**, on a tree where `git status` is empty. For each
   recipe: apply the one-line change, run the named test, see it fail for the stated reason,
   then `git checkout -- <file>` and confirm `git status` is empty again. Running them before
   the commits would let the revert wipe a slice's uncommitted edit in the same file. Source
   files have CRLF line endings; replace within one line only. A test that still passes with its
   mutation applied goes back to its owner, and the fix is a new commit.
6. **`npm run test:ui` passes**, run once by the orchestrator, alone.
7. **Coverage is measured again** with the scripts from TC0.1 and compared with the numbers in
   this plan and with appendix B.

### Removing a test

A wave 2 slice may remove a test or an assertion only when another test **in the same layer**
asserts the same thing. Its report has one row per removal: the removed `file:line`, the
surviving `file:line`, and for each removed assertion the surviving assertion that covers it.
If one assertion has no cover, it is moved into the surviving test, not dropped. Where two tests
overlap but each adds something, they stay as they are; say so in the report.

### What a gate shows the user

At each gate the orchestrator reports, in one message: the slices of the wave with tests added,
changed and removed; the result of each mutation recipe; `npm run check` and `npm run test:ui`
results; coverage before and after; every finding from decision 103; every [reported] item that
was dropped and why. It then asks for approval of the wave as its own item and waits.

## Slices at a glance

All slices run on Opus 5.5. **UI** = runs Chromium (counts towards the limit of 4).

| Slice | Subagent name | UI | Depends on |
|---|---|---|---|
| TC0.1 | `tooling: coverage report scripts` | yes | none |
| TC0.2 | `tooling: ui test helpers` | yes | none |
| TC0.3 | `tooling: server test helpers` | no | none |
| TC0.4 | `tooling: store harness helpers` | no | none |
| TC0.5 | `tooling: consent fixture folder` | yes | none |
| **Gate TC0** | | | |
| TC1.1 | `server: consent redaction tests` | no | TC0.3 |
| TC1.2 | `server: upload validation tests` | no | TC0.3 |
| TC1.3 | `server: process stream tests` | no | TC0.3 |
| TC1.4 | `server: transcript index tests` | no | TC0.3 |
| TC1.5 | `server: models catalog tests` | no | TC0.3 |
| TC1.6 | `app: consent stop tests` | no | TC0.4 |
| TC1.7 | `app: draft reconnect tests` | no | TC0.4 |
| TC1.8 | `app: settings uploads tests` | no | none |
| TC1.9 | `app: pure logic tests` | no | none |
| TC1.10 | `app: component logic tests` | no | none |
| TC1.11 | `electron: guards model tests` | no | TC0.1 |
| TC1.12 | `tooling: check script tests` | no | TC0.1 |
| TC1.13 | `app: markdown sanitising test` | yes | TC0.2 |
| TC1.14 | `app: queue interaction tests` | yes | TC0.2 |
| TC1.15 | `app: minimap resizer tests` | yes | TC0.2 |
| TC1.16 | `app: settings change tests` | yes | TC0.2 |
| TC1.17 | `app: stop navigation tests` | yes | TC0.2 |
| TC1.18 | `app: consent first send` | yes | TC0.2, TC0.5 |
| TC1.19 | `app: transcript block tests` | yes | TC0.2 |
| TC1.20 | `app: dictation flow tests` | yes | TC0.2 |
| TC1.21 | `app: compaction palette tests` | yes | TC0.2 |
| **Gate TC1** | | | |
| TC2.1 | `app: composer test repairs` | yes | wave 1 |
| TC2.2 | `app: shell test repairs` | yes | wave 1 |
| TC2.3 | `app: transcript test repairs` | yes | wave 1 |
| TC2.4 | `mock: primitive test repairs` | yes | wave 1 |
| TC2.5 | `server: server test repairs` | no | wave 1 |
| TC2.6 | `app: session test repairs` | no | wave 1 |
| TC2.7 | `app: unit test repairs` | no | wave 1 |
| **Gate TC2** | | | |
| TC3.1 | `tooling: pre-push ui suite` | yes | wave 2 |
| TC3.2 | `docs: test rules report` | no | TC3.1 |
| **Gate TC3 (final)** | | | |

Why four waves: wave 0 lands the helpers that keep new tests from copying set-up code. Wave 1
only adds tests, so its gate reviews additions alone. Wave 2 changes and removes existing tests,
which is the riskier review and gets its own gate. Wave 3 wires the gate and writes the rules
down.

---

## Wave TC0: foundations (5 slices, all at once)

### TC0.1 `tooling: coverage report scripts`

**Goal.** `npm run coverage:unit` and `npm run coverage:ui` print, and write under
`app/.reports/coverage/` (already ignored by git: local working files that are not in the
repository), a per-file table of lines and functions, the
list of functions never called, and the list of production files never loaded.

**Owns.** `app/scripts/coverage/**` (new), `app/package.json`.

**What to build.** The method in appendix A worked on 2026-12-19; rebuild it cleanly.

- `coverage:unit`: `server/` and `shared/` from Node's own coverage with every `*.test.mjs`,
  `server/stub-cli.mjs`, `server/temp-root.mjs` and the helper from TC0.3 excluded; `src/*.ts`
  from raw V8 data mapped through source maps, because `loadTs` runs TypeScript through Vite and
  Node's report does not see it.
- `coverage:ui`: Chromium's JS coverage for every page the Playwright tests open, merged per
  source file. It changes no test file: it is loaded as a preload. The preload must act only in
  test processes, not in the child processes they start (stub CLI, fixture server).
- Both report **functions never called** as the headline and say in their output that a called
  line is not a checked line.
- In `package.json`: add the two scripts, and extend the `test` script's globs with
  `"scripts/**/*.test.mjs"` and `"electron/**/*.test.mjs"` (TC1.11 and TC1.12 need them;
  `scripts/check.mjs` reads that script, so the check picks them up). Add
  `@jridgewell/trace-mapping` to `devDependencies` at the version already installed
  transitively, so the script does not depend on a package nobody declared.
- `scripts/` has a 0% duplication threshold and the 400/150 size limits.

**Acceptance.** The subagent validates on a small set only, because the other wave 0 slices are
rewriting test files at the same time and the full UI run takes 24 minutes: `coverage:unit`
restricted to `shared/` and two `src` test files, `coverage:ui` on two Playwright files, and
the report shape. `npm test` still runs 551 tests. The **orchestrator** runs both commands in
full at the wave 0 checkpoint and compares: the figures in "Where things stand" within one
percentage point, and the 178 functions of appendix B give or take the few that differ by run.

### TC0.2 `tooling: ui test helpers`

**Goal.** One implementation of the set-up code that Playwright tests copy today.

**Owns.** New files under `app/tests/helpers/`; `app/tests/stop-queue.test.mjs` and
`app/tests/rails.test.mjs` (adoption, as proof).

**What to build.**

- **Fixture and browser launch.** The block `assertChromiumInstalled` + `startFixtureServer` +
  `chromium.launch` with its `after` clean-up is in 14 files (for example
  `tests/composer-queue.test.mjs:12-22`, `tests/shell.test.mjs:10-21`). One helper returns the
  fixture and the browser.
- **Page watcher.** Collecting console errors, page errors and optionally requests is written in
  11 files with three different ignore rules; most openers collect page errors only. One helper
  with one documented ignore list and a per-call allow list for single messages; it fails the
  test on any other console error or page error.
- **Mock gallery opener** (written four times: `tests/assistant-turn-collapse.test.mjs:28-58`,
  `tests/task-prompt-sticky.test.mjs:88-140`, `tests/tool-group-state.test.mjs:35-48`,
  `tests/minimap-treatments.test.mjs:21-46`) and **story opener** (today only
  `openStory` in `tests/ui-overlays-page.mjs:36`).
- Small copies: `countListeners` (`tests/overlays.test.mjs:12-35`,
  `tests/ui-overlays-page.mjs:11-34`), `frames`, `duplicateIds`, `settle`, the stub-log reader.
  The stub-log reader exists with two different filters (`--resume` at
  `tests/slash-focus.test.mjs:44`, `--input-format` at `tests/unsent-page.mjs:147`,
  `tests/session-settings.test.mjs:32`, `tests/offline.test.mjs:341`); find out which is right
  for "a process was started" and say so in the report.
- Adopt the helpers in the two owned test files without changing what they assert. In
  `tests/rails.test.mjs:168-170` the dot comparison reads `opacity` and `box-shadow` of a
  pulsing dot at two moments and failed under load; make it independent of the animation
  phase.

**Acceptance.** The two adopted files pass three times in a row with the same test titles as
before. The helpers have a short usage comment each. Duplication of the test files does not go
up.

### TC0.3 `tooling: server test helpers`

**Goal.** One implementation of the server test scaffolding.

**Owns.** `app/server/test-http.mjs` (new; name may differ), `app/server/stub-cli.mjs`, and
these test files for adoption: `per-task-stop`, `session-registry`, `session-settings-http`,
`session-remembered`, `stop`, `end-process`, `mcp-consent`, `standalone`,
`attachments-http`, `attachment-title` (all `app/server/*.test.mjs`).

**What to build** ([reported], confirm first).

- Fake request and response: `per-task-stop:37-78`, `session-registry:149-184`,
  `session-settings-http:57-78`, `session-remembered:62-75` (about 115 lines).
- Disk-session fixture: `session-registry:27-64`, `session-settings-http:22-55`,
  `session-remembered:28-60` (about 105 lines).
- The environment block (`CLAUDE_BIN`, context-windows file, attachments folder):
  `stop:10-13`, `session-registry:21-24`, `session-settings-http:16-19`,
  `session-remembered:16-19`, `mcp-consent:14-19`, `standalone:12-18`.
- `LiveSession.prototype` mocks: `session-registry:67-80`, `attachments-http:20-39`,
  `attachment-title:47-61`. `alive`/`gone`: `stop:16-32`, `end-process:39-52`. `ended` and
  `argOf`: `session-settings-http:82-89`, `session-remembered:22, 77-82`. PNG bytes in three
  files.
- `server/stub-cli.mjs:42-51` `once` waits with no deadline, so a regression hangs. Give it a
  timeout that fails with a message.

**Acceptance.** Same test titles and count in every adopted file. `npm run check` passes,
including the server typecheck ceiling and the 0% duplication for `server/`.

### TC0.4 `tooling: store harness helpers`

**Goal.** The client store tests stop repeating their scene set-up.

**Owns.** `app/src/sessions/store-harness.mjs`, and for adoption every
`app/src/sessions/*.test.mjs`.

**What to build** ([reported], confirm first).

- A seeded-session helper for the 5 to 8 line block repeated in ten files
  (`first-send:24-28`, `file-only-send:11-19`, `file-removal:28-32`, `first-title:14-18`,
  `queue-actions:13-18`, `queue-failed:19-24`, `queue-waits:23-29`, `messages:30-35`,
  `session-settings:155-159`, `queue-storage:103`).
- The `RESULT` frame (five files), the queue formatter (`queue-actions:28-29`,
  `queue-failed:26`, `queue-waits:32`), the twin `live()`/`working()` helpers
  (`queue-failed:11-37`, `queue-waits:13-41`), and the notice text copied in four files
  (`messages:115`, `queue-actions:26`, `queue-failed:161`, `queue-waits:9-10`).
- A way for a test to make the fake fetch answer something that is not JSON
  (`store-harness.mjs:38-43` always answers `application/json`; TC1.7 needs this).

**Acceptance.** Same test titles and count in every adopted file; no assertion changed.

### TC0.5 `tooling: consent fixture folder`

**Goal.** The fixture server offers one project folder that has an `.mcp.json` with two
servers, so that TC1.18 can test the consent sheet on a real first send. It lands in wave 0
because every Playwright slice of wave 1 imports the fixture server, and none of them may find
it half-changed.

**Owns.** `app/scripts/serve-fixture.mjs`, `app/scripts/fixture-stub/**`, `fixtures/**`.

**What to build.** Add the folder and whatever the fixture server and the stub need for it.
Existing tests pick sessions by position (`fixture.sessions[5]` and others): add at the end,
move nothing. The returned fixture object names the new folder so a test does not guess it. The
committed fixture files stay untouched at run time, as today.

**Acceptance.** `tests/shell-draft.test.mjs`, `tests/session-settings.test.mjs` and
`tests/unsent-draft.test.mjs` pass unchanged. A draft in the new folder shows the consent sheet
on its first send when tried by hand through `npm run serve:fixture`.

### Gate TC0

Approval of wave 0 by the user.

---

## Wave TC1: new tests (21 slices)

No existing test is changed or removed in this wave, except that TC1.9 adds cases to the unit
test files it owns. Every slice reports its mutation recipes.

### Ownership in wave 1

| Slice | Owns |
|---|---|
| TC1.1 | new `server/mcp-redaction.test.mjs`, `server/consent-resume.test.mjs` |
| TC1.2 | new `server/attachment-checks.test.mjs`, `server/attachment-lock.test.mjs` |
| TC1.3 | new `server/live-process-edges.test.mjs`, `server/sessions-stream.test.mjs`, `server/http-edges.test.mjs` |
| TC1.4 | new `server/session-loader.malformed.test.mjs`, `server/session-cost.test.mjs`, `server/context-windows.test.mjs`, `server/session-index.edges.test.mjs` |
| TC1.5 | new `server/models-catalog.test.mjs`, `server/models-http.test.mjs` |
| TC1.6 | new `src/sessions/mcp-approval.test.mjs`, `src/sessions/stop-race.test.mjs`, `src/sessions/send-edges.test.mjs` |
| TC1.7 | new `src/sessions/draft-reload.test.mjs`, `src/sessions/composer-text.test.mjs`, `src/sessions/reconnect-edges.test.mjs`; `src/sessions/store-harness.mjs` (additions only) |
| TC1.8 | new `src/settings.test.mjs`, `src/tray-uploads.test.mjs`, `src/models.test.mjs`, `src/file-previews.test.mjs`, `src/transcript-attachments.test.mjs` |
| TC1.9 | `src/format.test.mjs`, `src/commands/palette.test.mjs`, `src/model/*.test.mjs`, `src/known-files.test.mjs`, `src/storage.test.mjs`, `src/components/transcript/entry-groups.test.mjs`; new `src/commands/fuzzy.test.mjs` |
| TC1.10 | new `*.test.mjs` beside the modules it tests under `src/components/minimap/`, `transcript/`, `composer/`, `shell/`; under decision 102 the `export` keyword in `useQueueDrag.ts`, `CrewRail.tsx`, `useDictation.ts` |
| TC1.11 | new `electron/*.test.mjs`; under decision 102 `electron/main.mjs` and a new `electron/guards.mjs` |
| TC1.12 | new `scripts/*.test.mjs` |
| TC1.13 | new `tests/markdown-sanitise.test.mjs` |
| TC1.14 | new `tests/queue-reorder.test.mjs`, `tests/queue-row-actions.test.mjs` |
| TC1.15 | new `tests/minimap-scroll.test.mjs`, `tests/pane-resizer.test.mjs` |
| TC1.16 | new `tests/settings-change.test.mjs`, `tests/send-with-enter.test.mjs` |
| TC1.17 | new `tests/stop-controls.test.mjs`, `tests/session-list.test.mjs`, `tests/session-history-nav.test.mjs` |
| TC1.18 | new `tests/consent-first-send.test.mjs` |
| TC1.19 | new `tests/transcript-blocks.test.mjs`, `tests/turn-footers.test.mjs`, `tests/subagent-transcript.test.mjs`; `src/fixture-kit/**`, `src/mock/**`, `src/storybook/**` (additions only, with their coverage rows) |
| TC1.20 | new `tests/dictation-flow.test.mjs` |
| TC1.21 | new `tests/compaction-flow.test.mjs`, `tests/palette-pointer.test.mjs`, `tests/tray-drop.test.mjs` |

Shared read-only for everyone: the helpers from wave 0, `app/tests/*-page.mjs`,
`app/tests/composer-host.mjs`, the fixture server, the stub and `fixtures/**`. A UI slice that
needs a state the stub cannot produce answers the request itself with `page.route` (as `tests/composer-queue.test.mjs:403`
does) and asserts the request the app sent.

### Server (TC1.1 to TC1.5)

**TC1.1 `server: consent redaction tests`**

- [proven, M2] Redaction in `server/mcp-consent.mjs:137-232`: user and password in a URL, secret
  query parameters, `KEY=value`, the command line, token-shaped values. Today only
  `--token <value>`, env values and header values are asserted (`mcp-consent.test.mjs:21-25, 62`).
- [reported] A `.mcp.json` with a BOM (`:53-63`); one that is a link to a file outside the
  project (`:119-124`); the route `server/sessions-http.mjs:193-211`.
- [reported] Consent when a session is **resumed** (`server/session-registry.mjs:289, 314-315`):
  only create is tested with a real `.mcp.json` (`mcp-consent.test.mjs:137-158`). Cases: resume
  without consent is refused before a process exists; resume with a matching approval starts;
  the earlier run's config is cleaned up.
- Recipe: M2, and one for the resume check.

**TC1.2 `server: upload validation tests`** ([reported]; lines measured as not run:
`attachment-checks.mjs:19-22, 25-26, 50-51, 80-81, 89-92`)

- A file declared as an image whose bytes are something else (`attachments.mjs:103-106`); the
  image size cap (`:138`); id and count checks (`:302-311`); the inline-image total
  (`:356-362`).
- Filename sanitising (`attachment-checks.mjs:8-28, 45-52`); JPEG, GIF and WebP detection
  (`:79-92`); the image block sent to the CLI (`live-input.mjs:27-39`).
- Locks: a stale lock is dropped and a wait times out (`attachment-lock.mjs:28-31, 50`); the
  lock sweep (`attachment-sweep.mjs:69-75`).

**TC1.3 `server: process stream tests`** ([measured] as not run in `live-session.mjs`:
`107-108, 117-121, 133-148, 201-205, 219-220, 264-273`)

- A second start (`live-session.mjs:106-108`); a bad working folder (`:113-121`); a spawn error
  (`:236-245`); pending control requests are rejected when the process exits (`:452-458, 574`);
  stdout that is not JSON (`:502-518`); the event cap (`:556-558`).
- The event stream and a closed transport (`sessions-http.mjs:54-98, 130-165`); interrupt over
  HTTP (`:305-309`); the 500 path (`:324-327`).
- `local-guard.mjs:8, 38-49` (localhost and `[::1]` accepted, same host on another port, https);
  invalid JSON (`http-json.mjs:82`); `standalone.mjs:108-114, 141-159` (missing build, unknown
  `/api`, a method other than GET, HEAD).

**TC1.4 `server: transcript index tests`** ([measured] as not run in `session-loader.mjs`:
`111-151, 213-233`)

- `loadSession` fed malformed and cut-off lines (today only `lastAnswer` and `lastModeIn` get
  them); internal-text filters (`:284-313`); sidechain and meta entries (`:331-332`); document
  blocks (`:111-151`); malformed meta (`:515-517`); the context-window stamp (`:672-692`).
- Cost: `session-registry.mjs:134-143, 310-312`, `live-history.mjs:24-34, 86-93`,
  `session-index.mjs:122-131`. No test asserts a cost today.
- The index: the same id in two projects (`session-index.mjs:244-247`), `agent-` files (`:193`),
  internal first prompts (`first-prompt.mjs:7-15`).
- `context-windows.mjs`: it runs in other tests with nothing asserted (50% of its branches).

**TC1.5 `server: models catalog tests`** ([measured]: `models-catalog.mjs` 37% and
`models-http.mjs` 30% in the unit suite)

- The catalogue, cache validation (`models-catalog.mjs:301-336`), timeouts (`:124-128`), its
  own removal of credentials from the environment (`:28-35, 68-72`), the route and its guard.
- No real CLI and no network: use the stub or a missing binary, as the other server tests do.

### Client store and logic (TC1.6 to TC1.10)

**TC1.6 `app: consent stop tests`**

- [proven, M3] A stored approval is not reused when the hash changed, when a stored server is
  gone, or when the stored record is corrupt (`src/sessions/mcp-consent.ts:24-63`). Today only
  reuse with the same hash is tested (`first-send.test.mjs:61-82`).
- [proven, M1] A result that arrives before the stop is answered does not send the next prompt
  (`process-actions.ts:103`, `drain.ts:143`). In every existing stop test a `stopping` state
  comes first, so the hold itself is never needed.
- [reported] A refused stop releases the hold, shown by a later result draining the queue
  (`process-actions.ts:108`). A typed send while stopping (`send.ts:40-46, 144-149`). A second
  send before the first is answered. A refused interrupt in `stopAll` after the queue was
  dropped (`process-actions.ts:87-92`). A retry that fails again.
- Recipes: M1, M3.

**TC1.7 `app: draft reconnect tests`** ([reported])

- Draft retry after a reload (`draft.ts:92-102`): no duplicate session and no send to a deleted
  one.
- Composer text: debounced save, `saveTexts`, `openText`, `setText`, `moveText`, and the save on
  `pagehide` (`composer-text.ts:60-116`; the harness drops the handler at
  `store-harness.mjs:110`).
- Reconnect: the probe answers something that is not JSON (`connection.ts:125-126`); the API
  error branch and the stale-read guard of `readMissed` (`:298, 311-316`); a failed settings
  read (`process-settings.ts:95-100`); `retryWhenBack` (`store.ts:82-88`).

**TC1.8 `app: settings uploads tests`** ([measured] in the unit suite: `models.ts` 30% of
lines, `tray-uploads.ts` 34%, `file-previews.ts` 19%, `transcript-attachments.ts` 67%)

- `settings.ts:147-204`: corrupt JSON, a bad enum value, numbers out of range, the clamps at
  `:48-90`.
- `tray-uploads.ts:73-133`: an item removed while it uploads deletes the server copy
  (`:86-90`), abort, files already going are left out of the limits (`:103-106`).
- `models.ts:109-156, 200-245`: catalogue validation, cache, abort, fallback.
- `file-previews.ts:21-65`: reference counting and revoking of object URLs.
- `transcript-attachments.ts`: the preview URL allow-list (`:242-246`), cap and de-duplication
  (`:196, 221`), document blocks (`:145-181`), preview eviction (`:59-65`).

**TC1.9 `app: pure logic tests`** ([reported] unless marked)

- `commands/fuzzy.ts:47-83` (the subsequence tier) and the null-score filter
  (`commands/palette.ts:124, 137`); session search with a query; `isRunningStatus`,
  `isPaletteToggle` (`palette.ts:49-61`).
- `format.ts`: `countLines` and `summaryPreview` (`:202-231`; no unit test runs them, the browser does),
  `formatToolInput` (3 of 8 branches today; truncation `:7-11`), `formatDuration` edges
  (`:78-79`: 999.6 gives `1000ms` and 59,950 gives `60.0s`; report these two as a finding under
  decision 103 and assert nothing about them until the user decides), `formatRate` (`:150`).
- Model: a backgrounded task with a completed update stays launched (`model/tasks.ts:63`);
  `message_start` (`model/context.ts:85-94`); `isSidechain`, `madeBy`, a negative delta
  (`model/footers.ts:73-81, 201`); the `promptId` join (`model/build-messages.ts:236`).
- `known-files.ts`: the retry timer (`:81`), batching (`:67`), `loadImage` (`:121`).
  `storage.ts:49, 58`: the `unsent` key is missing from the pinned list
  (`storage.test.mjs:24-34`).
- `components/transcript/entry-groups.ts:116` (a different turn stamp breaks a run; the test
  helper at `entry-groups.test.mjs:13-18` drops the stamps) and `buildRenderGroups`
  (`:147-174`, [measured] not run).

**TC1.10 `app: component logic tests`** ([reported]: logic without a DOM that no unit test
loads)

- Minimap: `geometry.ts:42-85`, `layout.ts:93-110, 143-247`, `gap-mask.ts:9-30`,
  `same-metrics.ts:64`, `preview.ts:37-43`, `classify.ts:53-106`.
- Transcript: `tool-summary.ts:11-74` (group status priority, counts, the aria label),
  `task-display.ts:5-16`.
- Composer: `send-copy.ts:55-86`, `hand-over.ts:18-32` (a refused send keeps the text).
- Shell: `task-facts.ts:12-29`.
- **Allowed by decision 102:** add the word `export` to the keyboard reorder target
  (`keyTarget`, `composer/useQueueDrag.ts:13`), to `crewOrder` (`CrewRail.tsx:62-110`) and to
  the resampler (`useDictation.ts:126-166`), and test them. Nothing else in those files
  changes, and no other function is exported; the chunking at `useDictation.ts:243-261` is left
  to the browser test in TC1.20. `tests/shell.test.mjs:90-93` uses `crewOrder` as its own
  oracle today.

### Electron and scripts (TC1.11, TC1.12)

**TC1.11 `electron: guards model tests`**

- `electron/stt-models.mjs` (1,040 lines, no test): through `createSttModelManager` with
  temporary folders and a local fake archive, test manifest validation, a hash mismatch, an
  abort, clean-up after a cut-off install. Never fetch `ARCHIVE_URL`. If the download cannot be
  replaced from outside, test what can be reached without the network and report the rest.
- **Allowed by decision 102:** move `isAllowedUrl`, `isTrustedSender` and the navigation guard
  (`electron/main.mjs:74-81, 191-196, 325-331`) unchanged into `electron/guards.mjs`, which
  imports nothing from Electron, and test them: an allowed origin, another origin, a malformed
  URL, no allowed origin set. `electron/main.mjs` is in the size baseline and may not grow.
- Never start Electron.

**TC1.12 `tooling: check script tests`**

- `scripts/eslint-skein-rules.mjs`: for each rule one sample that must be reported and one that
  must not.
- The ratchet (`scripts/lib-baseline.mjs`) and the check scripts fix their folders when they are
  loaded (`APP_DIR` comes from the script's own location) and can write the real baselines.
  **Never import them into a test process and never run one in the real tree with `--update`
  or `--seed`.** Test them as child processes on a copy: copy the script and
  `lib-baseline.mjs` into `app/.reports/check-tests/<name>/scripts/` (ignored by git: local
  working files that are not in the repository; packages
  still resolve from `app/node_modules`), put a tiny source tree and a baseline file beside
  them, run the copy, and assert its exit code, its output and, with `--update`, the copy's
  baseline. Remove the folder afterwards.
- Cases per script: a listed file may not exceed its count; an unlisted file may have none; a
  count that went down is noted and `--update` lowers it; a rule in `never` fails on one
  finding. Do this for `check-size`, `check-selectors` and `check-css`. `check-coverage` loads
  the storybook through `loadTs`; cover it only if the copy approach works for it, and report
  if not.
- The check scripts themselves are not edited in this slice.

### Playwright (TC1.13 to TC1.21, at most 4 at once)

**TC1.13 `app: markdown sanitising test`** [proven, M4]

- In the page, import `/src/markdown.ts` and run a table of hostile inputs through
  `markdownToHtml`: a script tag, an `onerror` handler, a `javascript:` link, an inline event
  handler in raw HTML, an iframe, an SVG with a script. Assert the output has none of them and
  that ordinary markdown (code block, table, link) still renders.
- End to end on the real route: the stub CLI echoes the first 80 characters of the prompt
  (`scripts/fixture-stub/stub.mjs:215`). Send a prompt that is hostile markup, and assert in
  the rendered transcript that no handler attribute exists and that the handler did not run.
- Recipe: M4.

**TC1.14 `app: queue interaction tests`** [measured]: `composer/useQueueDrag.ts` 3 of 13
functions called; `QueueRowActions.tsx` `onClick:118` (steer) and `onClick:174` (retry) never
called; `QueuePanel.tsx:54-73` and `QueueRow.tsx:74` (in-place edit) never called. No
Playwright test mentions steer.

- Reorder by drag and by keyboard on the real `?session=` route. The rules to assert are in
  `AGENTS.md` under "Queue hover and drag handles": the order queued, failed, paused; failed
  rows have no grip, cannot be moved and are no drop target; dragging does not fold the
  composer; focus after a move (`useQueueDrag.ts:49-67`); a row is the same DOM node before and
  after.
- Row actions by real clicks: steer comes before pause on queued rows and is absent on paused
  and failed rows; retry on a failed row; edit a paused row in place, save and cancel; the queue
  collapse (`QueuePanel.tsx:134`).

**TC1.15 `app: minimap resizer tests`** [measured]: `minimap/useMinimapDrag.ts` `start`, `end`,
`scrollForPress` never called; `PaneResizer.tsx` `move`, `up`, `onPointerDown`, `onKeyDown`
never called; `useMinimapViewport.ts` `handleWheel:142`.

- Minimap: a press scrolls the transcript there, a drag follows the pointer, the viewport
  window matches the scroll position, the wheel over the minimap. At 1440, 800 and 480 where
  the minimap is shown.
- Pane resizer: drag, keyboard, limits, and that the width is kept.

**TC1.16 `app: settings change tests`** [measured]: none of the six `onChange` handlers in
`SettingsGeneral.tsx` (`:54, 66, 90, 98, 126, 140`) is ever called; `SettingsDictation` and
`SettingsAbout` (`SettingsPanels.tsx:8, 75`) are never rendered; no test sets
`sendShortcut` to `enter` (`composer/PromptField.tsx:12`).

- On the real `/` route: open Settings, change each control, and assert the visible effect and
  that it survives a reload. Open the Dictation and About panels.
- Send with Enter: with the setting on, Enter sends, Shift+Enter makes a new line, Alt+Enter
  does not send, and a key press during IME composition is ignored (`PromptField.tsx:17, 25-30`).

**TC1.17 `app: stop navigation tests`** [measured]: `shell/useSessionStops.ts` `stopTurn:65`,
`stopOne:73`; `shell/HeaderActions.tsx:25`; `shell/SessionTop.tsx:99`;
`sessions/process-actions.ts` `interrupt`, `stopTask`; `SessionSidebar.tsx` `onChange:149`
(filter), `openSession:104`; `shell/useSessionUrl.ts` `onPopState:61`.

- "Stop turn" from the menu and the stop button of one subagent, by real clicks; assert the
  request the app sends and what the header shows afterwards.
- The session list filter; opening a session by clicking its row **starts no process and opens
  no consent sheet** (the stub log has no start) — today the only real row click
  (`tests/shell-draft.test.mjs:438`) asserts the rail preference only.
- Browser back and forward between sessions.

**TC1.18 `app: consent first send`** [reported]: the consent sheet is tested only on a story
(`tests/overlays.test.mjs:297`); the fixtures choose folders without servers
(`tests/shell-draft.test.mjs:47`, `tests/unsent-draft.test.mjs:43`). [measured]:
`McpConsent.tsx` `startWithout:64` never called, and in the browser none of
`sessions/mcp-consent.ts` `readMcpApprovals`, `rememberMcpApproval`, `storedMcpConsent` runs.

- A real first send in a folder that has an `.mcp.json`: the sheet opens; a press on the scrim
  does not dismiss it; "start without"; approve, and the approval is stored; a second send
  reuses it; after the file changes the sheet opens again (the UI side of M3).
- Use the folder from TC0.5. To change the file between two sends, write to the temporary copy
  the fixture server made, never to `fixtures/`.

**TC1.19 `app: transcript block tests`** ([measured] where a function is named, else [reported])

- Tool result images and the command line (`transcript/ToolResult.tsx:34, 76`, never rendered);
  the roll-up row click (`RollupRow.tsx:40`); the deny badge (`ToolRow.tsx:94-98`,
  `model/build-system.ts` `denyTool:156`); the user-message clamp and its toggle
  (`UserMessage.tsx:87-124`); attachments in the transcript; the compaction seam in each phase.
- Turn footers: the `—` fallback for missing data (`TurnFooterView.tsx:38-68`); the hover and
  focus reveal changes no geometry (`turn-reveal.ts:120`).
- Subagent transcript: it has turn footers, starts at the bottom when selected, and shows the
  prompt and report blocks; an empty branch.
- No element with a `title` attribute on `/` and `?session=…`.
- Add a scenario or story only for a block the existing ones do not show, with its coverage row.

**TC1.20 `app: dictation flow tests`** [measured]: `MicButton.tsx` `startHold:72`,
`stopHold:79`; `useDictation.ts` 16 of 38 functions called; `DictationSetup.tsx` `onClick:176,
201, 237, 262`; `useDictationModel.ts` 5 of 13.

- Hold the mic button with the pointer: start, stop, cancel. The dictated text is written into
  the prompt at the caret with the right spacing (`useDictation.ts:99-107, 461-514`). Use the
  recorder bridge the way `tests/composer-keys.test.mjs` does; no microphone.
- The dictation setup buttons in each state, with the bridge answered by the test; errors are
  shown (`describeMicError:84`, `describeError:73`).

**TC1.21 `app: compaction palette tests`** [measured]: `ContextStatus.tsx` `compact:114`;
`Composer.tsx` `insertCompact:30`; in the browser `sessions/compaction.ts` 13 of 22 functions;
`CommandPalette.tsx` `onHover:254`, `onMouseDown:285`; `commands/palette.ts` `copyText:147`;
`useAttachmentTray.ts` `onDragOver:135`.

- Compact from the context popover: the prompt it queues, the strip and the seam while it runs
  and when it is done or fails.
- The palette with the mouse: hover moves the active row, a click runs it; the copy command.
- Dropping files on the composer.

### Gate TC1

Approval of wave 1 by the user. The report states which of M1 to M4 are now caught, and by
which test.

---

## Wave TC2: repairs and merges (7 slices, all at once)

Each slice owns a group of existing files. Inside its files it does all of the following:

1. Fix the tests listed for it.
2. Replace fixed waits by conditions.
3. Adopt the wave 0 helpers (launch block, watcher, openers, server and store helpers), so that
   every page fails on console errors.
4. Merge duplicates **inside its group**, with the mapping from "Removing a test".
5. Add the missing widths named for it.

The shared watcher is stricter than what most of these files do today. If it makes an existing
test fail on a console error that was ignored before, do not hide the error and do not edit the
helper: pass that one message in the watcher's per-call allow list with a comment, and list it
in the report as a finding under decision 103.

Cross-group pairs are decided here, so no slice waits for another:

| Pair | Decision |
|---|---|
| `tests/stop-queue.test.mjs:64-83` and `tests/composer-queue.test.mjs:399-428` | Keep both: the first runs against the real server, the second adds failed and paused rows with files. |
| `tests/composer-draft-send.test.mjs:192-204` and `tests/shell-draft.test.mjs:354-370` (a folded composer stays folded at first send) | TC2.2 makes the `shell-draft` test send by a real click; TC2.1 then leaves its copy alone. |
| `tests/composer-draft-send.test.mjs:262-273` and `tests/shell-draft.test.mjs:158-167` (stop items disabled) | Keep both; they run on different surfaces. |
| `tests/composer-queue.test.mjs:146-159` and `tests/unsent-session.test.mjs:142-156` (editing a queued prompt after a reload returns its files) | TC2.2 keeps the `unsent-session` one; TC2.1 removes its copy only if the mapping is complete, reading the other file. |
| `tests/settings-modal.test.mjs:259-272` and `tests/shell.test.mjs:277-284` (Settings blocks Ctrl+K) | TC2.2 removes the `shell` copy if the mapping is complete. |
| `tests/shell.test.mjs:272-275` and `tests/slash-focus.test.mjs:229-249` (`/` focuses the prompt) | TC2.2 removes the `shell` copy if the mapping is complete. |

### Ownership in wave 2

| Slice | Owns |
|---|---|
| TC2.1 | `tests/composer*.test.mjs`, `tests/composer-page.mjs`, `tests/composer-host.mjs`, `tests/send-files-only.test.mjs`, `tests/slash-focus.test.mjs`, `tests/settings-modal.test.mjs` |
| TC2.2 | `tests/shell*.test.mjs`, `tests/unsent-*.mjs`, `tests/offline*.mjs`, `tests/session-settings.test.mjs` |
| TC2.3 | `tests/assistant-turn-collapse.test.mjs`, `tests/task-prompt-sticky.test.mjs`, `tests/tool-group-*.test.mjs`, `tests/minimap-*.test.mjs` |
| TC2.4 | `tests/ui-*.mjs`, `tests/overlays.test.mjs`, `tests/fixture-harness.test.mjs`, `tests/fixture-actions.mjs`, and the story files those tests open under `src/storybook/stories/` |
| TC2.5 | `server/*.test.mjs` and `shared/*.test.mjs` that existed at `f723286`; new `src/model/prompt-id.test.mjs` |
| TC2.6 | `src/sessions/*.test.mjs` that existed at `f723286`, `src/queue-order.test.mjs` |
| TC2.7 | every other `src/**/*.test.mjs` that existed at `f723286` |

The helpers from wave 0 and all files created in wave 1 are read-only in wave 2. `tests/stop-queue.test.mjs`
and `tests/rails.test.mjs` were done in TC0.2 and are not touched again.

### TC2.1 `app: composer test repairs`

- Cannot fail: `tests/composer-queue.test.mjs:447` waits for `() => true` and then sleeps
  300 ms; wait for the delete request instead. `tests/settings-modal.test.mjs:155` and `:232`
  assert that classes are absent which exist nowhere in the code (`.settings-range`,
  `.settings-seg`, `.model-select--draft`); remove those assertions or replace them by what the
  test title claims.
- [reported] Existence only: `settings-modal:150-168` counts `.ui-range` and `.ui-seg`;
  `:235-257` checks one class per dictation state and presses nothing; `:170-203` reads the
  story-only `.sb-closed-modal`. Where wave 1 (TC1.16, TC1.20) now covers the behaviour, keep
  only what these add.
- [reported] Synthetic events where the title names the input: `composer-keys:214-239`,
  `composer:74-89`. Sleeps before a negative: `composer-keys:145, 163, 224`.
- [reported] Timing: `composer-ring:105` (60 ms to land mid-animation), `composer-ring:212`
  (frame counts), `composer-queue:448`, `composer:63-70`.
- [reported] Duplicates inside the group: Escape closes the context popover before the card, at
  `composer:155-168`, `composer-ring:249-252`, `composer-keys:174-187` (also a unit test,
  `src/hotkeys.test.mjs:43`): keep one on the real route. Queue reveal widths:
  `composer:222-249` (story) is the weaker copy of `composer-queue:236-286`.
- [reported] `tests/slash-focus.test.mjs:144` and `:303` are tests of 150 to 200 lines: split
  them into named steps so that the first failure does not hide the rest. The file may not
  grow; move steps into a second file if needed. `slash-focus:21, 99-107` re-declare `SESSION`
  and `waitForState` from `composer-page.mjs`.
- Widths: queue group hover runs at 1440 only (`composer-queue:236`); the settings modal at
  1440 only (`settings-modal:21`).

### TC2.2 `app: shell test repairs`

- [reported] A store call where the title names a click: `unsent-session:158` (names the menu
  item, calls `act('stopAll')` at `:167`), `session-settings:286` (`act` at `:289, 296`),
  `shell-draft:354` (`submitDraft` at `:362-365`). `show` in `tests/unsent-page.mjs:68-70` is
  described as a click and is a store call: make it a click or rename it.
- [reported] `shell-draft:318-322` compares only the computed `font-size` at 480; measure the
  rendered box.
- [reported] Timing: `offline:76-80` (3 to 4 attempts in a 7.5 s window), `offline:235` (under
  2,000 ms), `shell-draft:243` (frame counts), `session-settings:353`. The fixed waits in
  `offline` add up to about 31 s.
- Duplicates inside the group: the header walk main, subagent 1, subagent 2, back at three
  widths is in `shell:96-130` (node identity) and `shell-header-line:60-73` (height), both with
  the same one-line assertion: make it one walk that asserts both. `session-settings:286-301`
  restates the unit test `src/sessions/session-settings.test.mjs:225-233` with no UI step
  ([reported]). Stop all drops queue and files: `unsent-session:158-170` uses the store while
  `composer-queue:430-450` uses the menu; make it a click or drop it with the mapping.
- Copies: `act` (`unsent-page.mjs:62`, `session-settings:63`), `readModels`
  (`unsent-draft:46`, `session-settings:71`), `frames`, `pick` (`shell:75`,
  `shell-header-line:37`), cwd seeding (`shell-draft:48-54`, `session-settings:52-58`).

### TC2.3 `app: transcript test repairs`

- `tests/assistant-turn-collapse.test.mjs` is one test of about 560 lines with 12 steps
  (`:84-646`): split it into named steps. The file is over the limit and may not grow.
- [reported] Titles that claim more: `tool-group-state:116` says "same row instance" and marks
  no node; `tool-group-forming:233, 254-255, 269` compare literal colours for "tone of its
  status" (resolve the token as `minimap-treatments:227-232` does); `minimap-treatments:50`
  says "paints" and asserts declarations and a mask string (`:124-125, 146-161`).
- [reported] Timing: `minimap-agent-bands:28, 115, 129, 135, 174` (300 to 500 ms each);
  `assistant-turn-collapse:449-460` reads a hover colour 120 ms after the move.
- [reported] `minimap-agent-bands` starts the harness four times (`:78, 159`); the legend text
  is asserted in both minimap files (`minimap-agent-bands:134-138`,
  `minimap-treatments:217-224`); a pinned failed row in a folded group is asserted in
  `tool-group-forming:119-142` and `tool-group-state:93-129`.
- Widths: `task-prompt-sticky` has no 480 (`:5-8`); `tool-group-state` and both minimap files
  run at 1440 only. Hover never reflows is not asserted for the minimap legend.

### TC2.4 `mock: primitive test repairs`

- `tests/ui-picker-disclosure.test.mjs:10` runs on rows production does not have: "tool head"
  and "turn head" are story components with their own state
  (`src/storybook/stories/ui-picker-follow-rows.tsx:78-133`) and "seam head" is a native
  `<details>` (`:141-144`); production uses `useAnchoredDisclosure` (`ToolRow.tsx:49`,
  `AssistantHalfTurn.tsx:23`, `CompactionSeam.tsx:46`). Point the test at production rows or
  remove the three stand-ins with the mapping to `tests/tool-group-forming.test.mjs:183-212`
  and `tests/shell.test.mjs:140-167`.
- `tests/ui-blocks.test.mjs:217` is titled "pixel-identical to today's markup": 19 of 26 pairs
  are in `PRIMITIVE_ONLY` (`:28-48`) and get no pixel comparison, and the ten icon pairs among
  them check only "one svg with a box" (`:174-179`). [reported] Three of the seven compared
  pairs use markup copied into the story, the other four compare production that already uses
  the primitive with a story-local copy, and `:261-268` retries a differing capture in swapped
  order. Make the title true: compare against production where a production site exists, and
  name the rest for what it checks.
- [reported] `tests/ui-overlays-keys.test.mjs:13-48, 68-85` read the story's own state (the
  handlers are story-local, `ui-overlays.tsx:58-86`); what they exercise is the registry order
  that `src/hotkeys.test.mjs:43-57, 151-173` already tests. `tests/ui-picker.test.mjs:48-75`
  runs on replica hosts (`ui-picker-hud.tsx:18-68`) and re-implements the 31px raise in the page
  (`:30-39`). `tests/ui-overlays.test.mjs:239-250` is titled "from the z tokens" and compares
  the literals 90, 100, 110.
- Overlap of two files: `tests/ui-overlays.test.mjs:52-237` (demo components) and
  `tests/overlays.test.mjs:76-374` (production components) assert the same rules: one open at a
  time, focus return on Escape, Tab and select, outside press, the 8px clamp (also
  `src/ui/overlay-placement.test.mjs:16-57`), unmount clean-up, the scrim. The production file
  is the one that guards the app. Keep in the demo file only what production cannot show, with
  the mapping.
- [reported] Timing: `ui-overlays-keys:134` waits 450 ms against a 380 ms delay;
  `ui-picker-disclosure:177-196` asserts no movement while a 40 ms interval streams;
  `ui-picker-follow:103` asserts a timing precondition. `ui-picker-keys:74-108` dispatches
  synthetic events.
- `tests/fixture-harness.test.mjs` stays: it is the check that mocks and storybook send nothing
  and store nothing. `:238-346` are module tests inside `page.evaluate` with no DOM
  ([reported]); move them to a unit test only if that loses nothing.
- If a story file is removed or renamed, its storybook coverage row follows in the same slice.

### TC2.5 `server: server test repairs`

- `server/desktop-port.test.mjs:48-59` is titled "uses the fixed port when it is free", passes
  port 0 and asserts `port > 0`. Test a real fixed free port.
- [reported] `attachment-title.test.mjs:199` echoes a constant.
  `session-loader.compact.test.mjs:123-124` cannot fail (rows are filtered at `:94-99`) and
  `:129-135` repeat `:128`. `session-settings-http.test.mjs:108` (`states.length > 0`) and
  `:141` (`notEqual` passes for `undefined`). `session-loader.prompt-id.test.mjs:78-86`
  exercises only `src/model.ts`: move it to `src/model/prompt-id.test.mjs`.
- [reported] Timing: `attachment-title:238` (150 ms sleep), `desktop-port:39-40` (20 ms, then a
  process-wide timer count), `end-process:95`, `stop:104` and `end-process:86` (6 s and 5 s
  against a 2 s grace plus a kill that may take 5 s), `attachment-store:241-243` (a wait with
  no deadline).
- [reported] Duplicates, same layer: `session-settings-http:242-267` and
  `session-remembered:104-130`; `session-settings:131-141` and `session-index:28-37, 48-55`;
  `attachments-http:245-251`, `attachment-title:174-189` and `standalone:102-107`;
  `session-registry:118-128` inside `:130-147` and `:186-210`; "viewing starts nothing" at
  `session-registry:138-141, 192-199`, `session-settings-http:230-240`,
  `session-remembered:89-92`; the mode list at `shared/contract.test.mjs:49-58` and
  `shared/permissions.test.mjs:14-22`; `attachments:43-45` and `attachment-store:49-64`.
  A higher layer restating a lower one: `live-settings:50-60, 96-114` with
  `session-settings-http:216-228, 159-171`; `merge-history:26-48` with
  `shared/history-key.test.mjs:14-34`; `attachment-store:66-89` with
  `attachments-http:179-213`.
- Do not list `server/attachments.test.mjs:27-46` as weak: it was checked and is a real test.

### TC2.6 `app: session test repairs`

- [reported] `queue-waits.test.mjs:47, 63` answer the consent route with a body that
  `normalize.ts:112-120` rejects, so both sends go through the failed-inspection fallback, not
  the "no servers" path; use `NO_SERVERS` from the harness. `queue-waits:9-10` rebuilds the
  pluralisation of `waitingNotice`. `summary.test.mjs:77-84` echoes a constant.
  `history.test.mjs:90` is a bare call with no assertion.
- [reported] Titles: `connection.test.mjs:55-60` ("is unsupported", checks only `error`);
  `queue-actions.test.mjs:87-96` ("steer and reorder change the order", asserts rejections and
  a send); `history.test.mjs:108` ("discards a draft", the code keeps it);
  `src/queue-order.test.mjs:124-128` ("a failed one is no row to start", line 126 asserts it is
  returned).
- [reported] Duplicates: `queue-failed:55-63` and `queue-actions:107-117`; `messages:191` and
  `queue-failed:39-44`; `messages:103-123`, `queue-waits:54-61` and `queue-actions:148-160`;
  `reconnect:215-230` and `queue-waits:117-131`; `file-only-send:130-137` and
  `queue-actions:66-85` (a third time at `queue-storage:164-166`); `file-only-send:51-57` and
  `first-send:197-198`; `file-only-send:110-111` and `draft:254`; `file-only-send:118` and
  `first-title:22-26`; `first-send:52-59` and `session-settings:236-243`;
  `first-send:219-233` and `session-settings:175-176`; `connection:25-33` and
  `reconnect:176-180`.
- `src/queue-order.test.mjs:10-39` loads TypeScript through `stripTypeScriptTypes` and a data
  URL. Load it with `loadTs`, so coverage sees it, and use the harness `row()`.

### TC2.7 `app: unit test repairs`

- `src/ui/hold-picker.test.mjs:22` compares two results of the test's own `old()` helper and
  cannot fail for any production change; `:7-21` uses a copy of deleted code as the oracle.
- `src/ui/overlay-placement.test.mjs:59-148` compares against three deleted implementations
  pasted into the test. They are the only coverage of `flipAlign` and `flip: 'more-room'`
  (`overlay-placement.ts:54, 70`): replace the copies by a table of inputs and expected
  positions that covers the same cases, and show that it does.
- `src/status.test.mjs:8-16, 35-38` regex-parses TypeScript source and asserts the parser's own
  output; `:19-33` with `:73-83` restate the table row by row; `:60-62` echoes a constant. Keep
  the invariants (`:40-58, 64-71`).
- `src/format.test.mjs:37` builds its expected value with production's own expression
  (`(1234).toLocaleString()`); `:58` expects `12/8` from the machine's local date and fails at
  UTC+12 and later; `:114` assumes how the locale prints the time.
- [reported] `model/build.test.mjs:190` ("results add up", nothing is summed);
  `model/tasks.test.mjs:31` is contradicted by `:42-46`, and `:48-53` echoes a table;
  `selectors/stats.test.mjs:76` overwrites `cost` before comparing and branch cost
  (`stats.ts:113`) is never asserted; `components/transcript/same-data.test.mjs` leaves out the
  function prop (`ToolRow.tsx:47`) that `sameData` treats as different (`same-data.ts:17-18`).
- [reported] `model/captures.test.mjs:16-34` pins a hash per capture: it catches any change and
  says nothing about correctness. Keep it; add for at least three captures an assertion a
  reader can check.
- [reported] `fixture-kit/fixtures.test.mjs:69-116` matches source text and its hand-kept
  `ENTRIES` (`:13-32`) leaves out `specimens/minimap-bands.ts`: read the list from the folder.
  `fixture-kit/store-actions.test.mjs:56` uses `delay(5)`; `:77-85` can fail on a slow machine
  and `:87-109` pass for a request sent after 5 ms.
- [reported] Duplicates: `tool-names.test.mjs:20-27` and `:29-36`; `model/tasks.test.mjs:32-34`
  and `:42-46`; `model/captures.test.mjs:32` and `:78-82`; `known-files.test.mjs:20-22` and
  `components/composer/composer-logic.test.mjs:124-128`.
- `src/tool-names.test.mjs:6-18` uses the second TypeScript loader: load with `loadTs`.
- [reported] Builders: event and task builders are rewritten in `model/build.test.mjs:11-22`,
  `footers.test.mjs:10-13`, `tasks.test.mjs:9-18`, `selectors/stats.test.mjs:8-34` although
  `src/fixture-kit/events.ts:22-234` exports builders; the fake key event and two-pass press in
  `src/hotkeys.test.mjs:9-32` is also in `tests/ui-picker-keyboard.mjs:60-85` (that file belongs
  to TC2.4; import from it, do not edit it).

### Gate TC2

Approval of wave 2 by the user. The report contains every removal with its mapping.

---

## Wave TC3: gate and rules

### TC3.1 `tooling: pre-push ui suite` (decision 101, answer c)

**Owns.** `.githooks/pre-push` (new).

- A hook in the style of `.githooks/pre-commit`: it runs `npm run test:ui` in `app/` of the
  tree the push is made from, and does nothing when that tree has no `app/package.json` or no
  `test:ui` script. Its exit code is the suite's.
- The suite tests the working tree, not the commit that is pushed. The hook therefore refuses,
  with a message that says why, when a pushed branch is not the checked-out commit or when
  `app/` has uncommitted changes. Deleting a remote branch and pushing only tags run nothing.
- A missing `node_modules` or a missing Chromium fails with the command that fixes it.
- Chromium stays headless; no window takes focus. The run takes about 20 minutes.
- `core.hooksPath` points at `.githooks` in the main checkout, so the hook is active for every
  worktree only once this slice is on `main`.
- **The repository has no remote today** (`git remote -v` prints nothing), so the hook cannot
  be tried with a real push. Do not add a remote and do not push. Show it by running the hook
  file by hand with the lines git would give it on standard input: once on a clean tree (the
  suite runs and passes), once with a change under `app/` (it refuses), once with a pushed
  commit that is not `HEAD` (it refuses).
- `npm run check` and the pre-commit hook stay as they are.

### TC3.2 `docs: test rules report`

**Owns.** `AGENTS.md`, `app/README.md`, a new report under `reports/` with its index entry.

- `AGENTS.md`: a short section "Tests" with the rules from "How tests are written" above, and
  the corrected "Check:" lines: `tests/fixture-harness.test.mjs` and the rest of
  `npm run test:ui` run in the pre-push hook, not in `npm run check`. Say plainly that the hook
  fires only on a push and that the repository has no remote today. If question 105 is answered
  with a, add the merge rule there and in `DEV-ORCHESTRATOR.md` (which this slice then also
  owns).
- `app/README.md`: how to run the two coverage commands and what their output means; the
  helpers and when to use which.
- The report: the figures of "Where things stand" before and after, which test catches each of
  M1 to M4, the functions of appendix B that are still never called and why, and every open
  finding from decision 103.

### Gate TC3 (final)

Approval by the user. Nothing reaches `main` except by the user's instruction.

## Done means

1. Each of M1 to M4, applied alone, makes at least one test fail; M1, M2 and M3 in `npm test`,
   M4 in `npm run test:ui`.
2. Every function named in a wave 1 slice with [measured] is called by a test that asserts its
   effect. The rest of appendix B is either called or listed in the final report with a reason.
3. `npm run check` and `npm run test:ui` pass. Test duplication is at or below 2.56%.
4. No test file has `skip`, `todo`, `only`, a new fixed wait, or an assertion on a class that
   does not exist.
5. Every Playwright page fails on a console error or a page error.
6. `npm run coverage:unit` and `npm run coverage:ui` exist and their output is in the report.

## Stop and ask

- The preflight fails, or a check fails before any slice has started.
- A check can only pass by raising a threshold or a baseline.
- A slice needs a production change that decision 102 does not list.
- More than three findings under decision 103 in one wave: report them together at once.

---

## Appendix A: how coverage was measured

**Server and shared.** `node --test --experimental-test-coverage` with
`--test-coverage-include="server/**"`, `--test-coverage-include="shared/**"` and
`--test-coverage-exclude` for `**/*.test.mjs` and the two helpers. Files that no test loads do
not appear in Node's report; list them separately.

**`src/*.ts` in unit tests.** `loadTs` evaluates modules through Vite's SSR loader, so Node's
report has no TypeScript file in it. What worked:

1. Run the unit tests with `NODE_V8_COVERAGE=<folder>`. Each raw file has
   `result[].url` and `result[].functions[].ranges[]` (`startOffset`, `endOffset`, `count`).
   A module loaded through Vite appears with its file path as `url`.
2. For each such module, get the code that was run: start a Vite server with the same options
   as `tests/helpers/load-ts.mjs` and call `transformRequest(path, { ssr: true })`. It returns
   `code` and `map`.
3. The offsets are relative to the function Vite wraps the module in. The wrapper adds a fixed
   prefix (160 characters with Vite 6.4.6). Do not hard-code it: find it per module by matching
   a named function's `startOffset` with the position of `function <name>(` in `code`.
4. A line of `code` is run when the innermost range that covers the whole trimmed line has a
   count above zero. Map each line to its source line with `map`
   (`@jridgewell/trace-mapping`); source lines with no mapping (types, comments) do not count.
5. A module is loaded many times (once per `loadTs` call and per test process). Decide "run"
   per instance, then OR the instances. Do **not** compare ranges across instances by their
   offsets: V8 only emits a range where its count differs from its parent's, so the set of
   ranges differs between instances.
6. A function is "called" when the count of its first range is above zero. Leave out the
   generated `get` functions of the export object.
7. Two test files load TypeScript through `stripTypeScriptTypes` and a data URL
   (`src/tool-names.test.mjs`, `src/queue-order.test.mjs`); their coverage is invisible until
   TC2.6 and TC2.7 convert them.

**`src` in Playwright.** A preload, passed with `NODE_OPTIONS=--import <file>`, wraps
`chromium.launch` so that every page a test opens starts Chromium's JS coverage and writes it
out when the page, its context or the browser closes. The version below worked; it has one
flaw to fix: it also loads in every child process the tests start.

```js
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
const APP = process.env.COV_APP
const OUT = process.env.COV_OUT
if (APP && OUT) {
  const require = createRequire(path.join(APP, 'package.json'))
  const { chromium } = require('playwright')
  const launch = chromium.launch.bind(chromium)
  let seq = 0
  fs.mkdirSync(path.join(OUT, 'src'), { recursive: true })
  const save = (entries) => {
    const out = []
    for (const e of entries) {
      let p
      try { p = new URL(e.url).pathname } catch { continue }
      if (!p.startsWith('/src/') || !e.source) continue
      const hash = crypto.createHash('sha1').update(e.source).digest('hex').slice(0, 16)
      const file = path.join(OUT, 'src', `${hash}.js`)
      if (!fs.existsSync(file)) fs.writeFileSync(file, e.source)
      out.push({ path: p, hash, functions: e.functions })
    }
    fs.writeFileSync(path.join(OUT, `${process.pid}-${seq++}.json`), JSON.stringify({ test: process.argv.slice(1).join(' '), entries: out }))
  }
  chromium.launch = async (...args) => {
    const browser = await launch(...args)
    const pages = new Set()
    const dump = async (page) => {
      if (!pages.delete(page)) return
      try { save(await page.coverage.stopJSCoverage()) } catch { /* page already gone */ }
    }
    const track = async (page) => {
      try { await page.coverage.startJSCoverage({ resetOnNavigation: false }); pages.add(page) } catch { /* already started */ }
      const close = page.close.bind(page)
      page.close = async (...x) => { await dump(page); return close(...x) }
      return page
    }
    const wrapContext = (ctx) => {
      if (ctx.__cov) return ctx
      ctx.__cov = true
      const newPage = ctx.newPage.bind(ctx)
      ctx.newPage = async (...x) => track(await newPage(...x))
      const close = ctx.close.bind(ctx)
      ctx.close = async (...x) => { for (const p of ctx.pages()) await dump(p); return close(...x) }
      return ctx
    }
    const newContext = browser.newContext.bind(browser)
    browser.newContext = async (...x) => wrapContext(await newContext(...x))
    const newPage = browser.newPage.bind(browser)
    browser.newPage = async (...x) => { const page = await newPage(...x); wrapContext(page.context()); return track(page) }
    const close = browser.close.bind(browser)
    browser.close = async (...x) => { for (const p of [...pages]) await dump(p); return close(...x) }
    return browser
  }
}
```

Post-processing is the same as for the unit tests, with two differences: the offsets need no
prefix, and the source map is the inline `//# sourceMappingURL=data:…;base64,…` comment at the
end of each saved source. Identify a function across page loads by its mapped source line and
column.

The coverage run is slower than a normal run (24 against 20 minutes). Three tests failed in it
and passed in three normal reruns; treat a failure in the coverage run as a measurement effect
until a normal run shows it too.

## Appendix B: functions the Playwright suite never called at `f723286`

178 functions in 64 files; `name:line`, with `(called/total)` per file. Paths are under
`app/src/`. Many of these are called by unit tests; the list shows what no browser test runs.

```
commands/palette.ts (9/10): copyText:147
components/CommandPalette.tsx (31/35): (anon):168 (anon):175 onHover:254 onMouseDown:285
components/Composer.tsx (8/10): ignore:16 insertCompact:30
components/composer/QueueRow.tsx (15/16): EditField:74
components/composer/QueueRowActions.tsx (7/9): onClick:118 onClick:174
components/composer/SendSplit.tsx (4/5): onSelect:80
components/composer/useCardHeight.ts (8/9): onResize:68
components/composer/useQueueDrag.ts (3/13): keyTarget:13 groupOf:27 endDrag:49 moveNextTo:70 claim:88 onDragOver:97 onDragLeave:103 onDrop:106 onDragStart:113 onKeyDown:121
components/composer/useTailPreview.ts (8/10): (anon):59 last:17
components/ComposerDock.tsx (11/14): (anon):36 (anon):37 (anon):43
components/ContextStatus.tsx (8/9): compact:114
components/DictationSetup.tsx (4/11): busyLabel:27 ModelCredit:48 installProgress:98 onClick:176 onClick:201 onClick:237 onClick:262
components/McpConsent.tsx (17/18): startWithout:64
components/MicButton.tsx (2/6): startHold:72 stopHold:79 onContextMenu:106 onPointerCancel:109
components/minimap/MinimapPreviewCard.tsx (2/3): plural:5
components/minimap/preview.ts (11/12): (anon):66
components/minimap/useMinimapDrag.ts (6/11): contains:24 maxScrollOf:34 scrollForPress:39 start:84 end:128
components/minimap/useMinimapPreview.ts (9/10): (anon):54
components/minimap/useMinimapViewport.ts (16/17): handleWheel:142
components/PaneResizer.tsx (2/7): move:41 up:46 (anon):51 onPointerDown:60 onKeyDown:68
components/QueuePanel.tsx (12/17): finish:54 save:58 onChange:69 start:73 onEditInPlace:164
components/SessionSidebar.tsx (26/31): (anon):86 openSession:104 onChange:149 onClick:155 onSelect:206
components/SettingsGeneral.tsx (4/10): onChange:54 onChange:66 onChange:90 onChange:98 onChange:126 onChange:140
components/SettingsModal.tsx (9/10): onClick:118
components/SettingsPanels.tsx (3/5): SettingsDictation:8 SettingsAbout:75
components/shell/AppStates.tsx (5/6): SessionOpeningState:34
components/shell/HeaderActions.tsx (2/3): onClick:25
components/shell/SessionComposer.tsx (12/13): onRetryQueued:70
components/shell/SessionTop.tsx (2/3): onStop:99
components/shell/useCompactionStatus.ts (4/5): (anon):15
components/shell/useSessionRail.ts (15/16): onSelect:60
components/shell/useSessionStops.ts (9/13): stopTurn:65 stopOne:73 (anon):50 (anon):52
components/shell/useSessionUrl.ts (15/16): onPopState:61
components/ThinkingBlock.tsx (3/4): (anon):63
components/Transcript.tsx (3/4): (anon):105
components/transcript/RollupRow.tsx (1/2): onClick:40
components/transcript/ToolGroup.tsx (16/17): (anon):239
components/transcript/ToolResult.tsx (2/5): pathBasename:12 ToolResultImages:34 ToolCommand:76
components/transcript/ToolRow.tsx (4/5): (anon):114
components/useModelCatalog.ts (12/13): retry:117
format.ts (22/23): formatRate:150
known-files.ts (23/24): (anon):81
layout.ts (14/16): (anon):44 (anon):47
model/build-system.ts (9/10): denyTool:156
model/tasks.ts (14/17): (anon):97 (anon):102 (anon):114
models.ts (11/17): fallbackCatalog:88 errorMessage:186 isAbort:190 (anon):236 refresh:247 (anon):152
sessions/compaction.ts (13/22): compactionTurnBusy:58 scheduleCompactionWorking:76 requestCompaction:86 beginCompactionRun:103 noteCompactionBoundary:139 promptTextOf:181 latestCompactPrompt:197 latestBoundary:207 (anon):227
sessions/connection.ts (29/30): (anon):143
sessions/draft-values.ts (13/14): (anon):63
sessions/mcp-consent.ts (8/15): readMcpApprovals:24 rememberMcpApproval:45 storedMcpConsent:55 presentMcpConsent:75 decideMcpConsent:114 resolveMcpConsent:170 resolveMcpConsent:208
sessions/missed-events.ts (15/16): isTaskNews:55
sessions/normalize.ts (14/16): baseName:40 (anon):94
sessions/open-session.ts (12/13): (anon):68
sessions/process-actions.ts (12/16): interrupt:49 stopTask:56 interrupt:116 stopTask:117
sessions/queue-actions.ts (20/22): retryQueued:87 steerQueued:112
sessions/queue-rows.ts (23/24): (anon):136
sessions/rail-order.ts (5/6): (anon):33
sessions/send.ts (14/15): requestQueuedCompaction:108
transcript-attachments.ts (5/7): utf8ByteLength:80 attachmentFromNote:89
tray-uploads.ts (17/20): (anon):83 (anon):130 (anon):132
ui/reader-disclosures.ts (19/20): (anon):84
useAttachmentTray.ts (34/38): onDragOver:135 (anon):196 (anon):225 (anon):236
useDictation.ts (16/38): describeMicError:84 spacerBefore:99 spacerAfter:103 placeCaret:107 LinearResampler:131 process:135 push:243 (anon):322 (anon):473 (anon):485 (anon):500 (anon):529 (anon):550 (anon):585 (anon):590 onmessage:224 onprocessorerror:231 (anon):277 (anon):282 onChunk:407 onError:412
useDictationModel.ts (5/13): describeError:73 (anon):90 (anon):100 (anon):116 (anon):130 (anon):146 (anon):186 (anon):192
```
