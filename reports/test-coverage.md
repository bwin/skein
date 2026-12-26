<!-- report: {"title":"Test coverage: before and after the plan","blurb":"What TEST-COVERAGE-PLAN.md changed: test results and coverage before and after, which test catches each of M1 to M4, 195 mutation recipes, the functions the Playwright suite still never calls and why, findings repaired and open, and the known limits of the tests.","tags":["tests","coverage","tooling","report"]} -->
# Test coverage: before and after the plan

Date: 2026-12-21. Branch `claude/test-coverage-review-1f7207`; figures from the run on `7798c94`. Plan:
`TEST-COVERAGE-PLAN.md`, analysed commit `f723286`. Every figure below is from the orchestrator's
runs on the committed tree; this report quotes them and ran nothing itself. Raw outputs are under
`app/.reports/` (ignored by git): `.reports/` paths name local working files that are not in the
repository.

Since 2026-12-22 the pre-push hook named below is removed and a GitHub Actions workflow runs both suites (question 153, answer b); see `app/README.md`, "GitHub workflow".

## What the plan set out to do

Every behaviour that was shown to be unprotected gets a test that fails when it breaks, and tests
that could not fail, tested a stand-in or repeated another test are repaired or merged. Coverage
can be measured again with one command, and the Playwright suite runs before a push.

## Before and after

| | Before (plan, at `f723286`) | After (run on `7798c94`) |
|---|---|---|
| Unit, `npm test` | 551 of 551 pass, 50 s | 940 of 940 pass; 76 s in the run on `ccaf196` (inside `npm run check`, which takes about 3 minutes in all) |
| Playwright, `npm run test:ui` | 275 of 275 pass, 20 min | 443 of 443 pass, 31 min 27 s, run through `.githooks/pre-push` on the clean tree (exit 0) |
| `server/` + `shared/`, unit | 86% lines, 81% branches, 86% functions | 42 of 43 files loaded; 96.6% lines (6792/7028), 89.4% branches (2157/2413), 94.4% functions (486/515); 29 functions never called, in 15 files |
| `src/`, unit | 76 of 240 files loaded; 86% lines, 92% functions | 99 of 240 files loaded; 79.4% lines (5841/7355), 94.2% functions (881/935); 54 never called, in 25 files |
| `src/`, Playwright | 1,925 of 2,103 functions called (92%); 178 never called | 235 of 240 files loaded; 97.2% lines (15609/16055); 2,082 of 2,133 functions called (97.6%); 51 never called, in 31 files |
| `electron/` | only `server-port.mjs` has a test | `guards.mjs` (`electron/guards.test.mjs`), the model manager (`electron/stt-models.test.mjs`), `server-port.mjs` (`server/desktop-port.test.mjs`) |
| `scripts/check-*.mjs`, `scripts/eslint-skein-rules.mjs` | no tests | `scripts/check-ratchets.test.mjs`, `scripts/eslint-skein-rules.test.mjs` |
| Copied lines in test files | 2.56% (limit 2.56%) | 0.15% (43 of 29,036 lines, 4 copies, measured at the TC2 checkpoint); limit lowered to 0.15% |

- The `src/` unit line share is lower than before because 23 more files are loaded, among them
  hooks that the unit tests only import.
- The `server/` + `shared/` figures move by one function from run to run. The run on `ccaf196`
  measured 96.7% lines (6794/7028), 89.6% branches (2162/2412), 94.6% functions (487/515) and 28
  never called, with no file under `server/` or `shared/` changed between the two runs. The one
  function that differs is the `catch` callback of `dropWhenStale` in
  `server/attachment-lock.mjs:29`, called only when a lock folder disappears between two calls,
  which depends on timing.
- The Playwright coverage run's self-check: all 54 test files left coverage data.
- A called function is not a checked one: coverage shows what ran, not what a test asserts.
- Outputs: `app/.reports/coverage/unit/report.txt`, `app/.reports/coverage/ui/report.txt`,
  `app/.reports/tc3r-coverage-unit.log`, `app/.reports/tc3r-coverage-ui.log`,
  `app/.reports/tc3r-ui-full.tap`.

## M1 to M4

Before the plan, the four changes below were applied together and no test failed. In the
orchestrator's run each was applied alone (`app/.reports/tc2-m.log`). They were last run on
`3a89d76`; no file they change and no test they fail was touched since.

| Id | Change | Caught in | Failing tests |
|---|---|---|---|
| M1 | `src/sessions/process-actions.ts`: the drain is not held during a stop | `npm test` (938 of 939 pass) | `src/sessions/stop-race.test.mjs`: "a result that comes before the stop is answered sends no queued prompt" |
| M2 | `redactUrl` returns the URL unchanged; the function now lives in `server/mcp-redact.mjs` | `npm test` (7 tests fail) | `server/mcp-redaction.test.mjs`, among them "user, password and secret query parameters in a server URL are hidden; host, path and other parameters stay", "a URL inside the command line or an argument is shown without its credentials", "a server whose only credentials are in its URL says it holds secrets", "GET /mcp-consent answers the redacted description of the folder it names" |
| M3 | `src/sessions/mcp-consent.ts`: a stored approval is used without comparing the hash | `npm test` (1 test fails) | `src/sessions/mcp-approval.test.mjs`: "a stored approval is not reused once the file hash changed" |
| M4 | `src/markdown.ts`: model output is not sanitised | `npm run test:ui` (2 of 3 tests of the file fail) | `tests/markdown-sanitise.test.mjs`: "hostile markup sent and echoed renders with no handler or script, and the handler does not run" and "markdownToHtml leaves no script, iframe, event handler or javascript: URL in hostile input" |

Both M4 tests are in the Playwright file `tests/markdown-sanitise.test.mjs`; the second one renders
`markdownToHtml` output in a page. M4 is therefore caught by `npm run test:ui`, not by `npm test`.

## Mutation recipes

Each slice named one-line changes of production code that one of its tests must catch. The
orchestrator applied 195 of them, each alone on the clean tree: 18 for the repairs of wave TC1R4,
61 for wave TC2, 111 from earlier waves whose production or test file changed since, and 5 for
the repair of TC3R.1 (4 on its new test file, 1 on the restored scene in
`tests/composer-queue.test.mjs`).

- 194 of 195 make a test fail. The earlier recipes on the files TC3R.1 touched were run again and
  are still caught.
- One did not: removing `unquoted.masked ||` in `server/mcp-redact.mjs`. Commit `ccaf196` adds the
  test that catches it, in `server/mcp-redact.test.mjs`: "a quoted hiding flag with nothing after
  it to hide is shown as written and counts as masked, like the same flag without quotes".
- Nine recipes needed a corrected recipe first: a wrong test file, a line that exists twice, a
  change that alters nothing because another rule gives the same result, or a subtest that needs
  its parent's title.
- Two recipes leave a timer running, so the test fails and its process then does not end.

## Appendix B: functions the Playwright suite never called

At `f723286` the Playwright suite never called 178 functions in 64 files (plan, appendix B). Now
it never calls 51 functions in 31 files (`app/.reports/coverage/ui/report.txt`). Of the 178, 129
are called now and 49 are still never called. Two functions are in today's list and not in
appendix B.

The `coverage:ui` report notes that calls made in a page that leaves its document other than
through `page.goto`, `reload`, `goBack` or `goForward` are not seen, so "never called" is an
upper bound. "Unit suite: 100%" below means the `coverage:unit` report shows every function of
that file called by the unit tests.

### Still never called (49 of the 178)

Paths are under `app/src/`.

| File | Function | Reason |
|---|---|---|
| `components/CommandPalette.tsx` | `(anon):168`, `(anon):175` | The ArrowDown and ArrowUp updates of the active row in the palette's search field. No Playwright test presses an arrow key in the palette. |
| `components/Composer.tsx` | `ignore:16` | The no-op used when a composer is given no `onCancelQueued` or `onRetryQueued`. It runs only when cancel or retry is pressed on such a composer; no test does that. |
| `components/composer/useCardHeight.ts` | `onResize:68` | The window-resize handler while the card is expanded. The tests that resize the window did not reach it; the reason was not established further. |
| `components/composer/useTailPreview.ts` | `last:17` | Runs only when a prompt is wider than the folded bar and the bar has room for more than the ellipsis. No test folds the bar on such a prompt. |
| `components/composer/useTailPreview.ts` | `(anon):59` | A callback on `document.fonts.ready` in line 59; its `catch` runs only when font loading fails. |
| `components/MicButton.tsx` | `onContextMenu:106`, `onPointerCancel:109` | Right-click and pointer cancel on the hold-to-talk mic, an Electron-only control. The dictation test drives a test bridge and does neither. |
| `components/minimap/preview.ts` | `(anon):66` | Adds up the image and document bands of a hovered block. No test hovers a block that has such bands. |
| `components/minimap/useMinimapPreview.ts` | `(anon):54` | The fold-line hit test; it runs only when the map has fold lines. No test hovers a map with folds. |
| `components/SessionSidebar.tsx` | `(anon):86` | The 30-second tick that updates relative times. No test keeps a page open that long. |
| `components/SettingsModal.tsx` | `onClick:118` | The settings "reset" button. `tests/settings-modal.test.mjs` finds it; no test clicks it. |
| `components/shell/AppStates.tsx` | `SessionOpeningState:34` | The state between selecting a session and requesting its transcript (`ShellPane.tsx:94`). No test catches the page in it. |
| `components/shell/useSessionRail.ts` | `onSelect:60` | Ctrl held with a digit picks a rail session. The tests hold Alt with digits (crew pane); none presses a digit with Ctrl held. |
| `components/ThinkingBlock.tsx` | `(anon):63` | Maps to the closing line `}, sameData)` of a `memo(…)` call; the source has no function on that line. What V8 counts there was not identified. |
| `components/Transcript.tsx` | `(anon):105` | The same: the closing line of a `memo(…)` call. |
| `components/transcript/ToolGroup.tsx` | `(anon):239` | The same: the closing line `}, sameToolGroup)` of a `memo(…)` call. |
| `components/transcript/ToolRow.tsx` | `(anon):114` | The same: the closing line `}, sameToolRow)` of a `memo(…)` call. |
| `components/useModelCatalog.ts` | `retry:117` | Retry after the model catalogue failed to load. The stub CLI always answers the catalogue probe. |
| `known-files.ts` | `(anon):81` | The retry timer after a failed file lookup; lookups in the browser tests succeed. The unit suite calls it. |
| `model/tasks.ts` | `(anon):97`, `(anon):102`, `(anon):114` | Parsing of a task result that has a summary block, and of its tools-used list. The fixture sessions have no such task result. Unit suite: 100%. |
| `models.ts` | `fallbackCatalog:88`, `(anon):152`, `errorMessage:186`, `isAbort:190`, `(anon):236`, `refresh:247` | The fallback, error, abort, `probeErrors` and refresh paths of the client catalogue. They run only when the catalogue request fails, is aborted, reports probe errors or is retried; in the browser tests it never does. Unit suite: 100%. |
| `sessions/compaction.ts` | `promptTextOf:181`, `latestCompactPrompt:197`, `latestBoundary:207`, `(anon):227` | Reconciling a compaction that is under way when a session is loaded again or the stream reconnects. No browser test reloads or reconnects during a compaction. Unit suite: 100%. |
| `sessions/connection.ts` | `(anon):143` | The deadline timer for an event stream that does not open in time; in the browser tests it always opens. Unit suite: 100%. |
| `sessions/draft-values.ts` | `(anon):63` | A change to a create-time value after a failed first send left a session behind. No browser test does that. Unit suite: 100%. |
| `sessions/missed-events.ts` | `isTaskNews:55` | Made-up task records when a catch-up finds no live events. Unit suite: 100%. |
| `sessions/normalize.ts` | `(anon):94` | Filters the `stderr` lines of a session state; the stub writes none. The unit suite does not call it either. |
| `sessions/open-session.ts` | `(anon):68` | The state update after loading a session failed. No browser test makes a load fail. Unit suite: 100%. |
| `transcript-attachments.ts` | `utf8ByteLength:80`, `attachmentFromNote:89` | Reading an attachment note in a transcript inline; the fixture transcripts have none. Unit suite: 100%. |
| `ui/reader-disclosures.ts` | `(anon):84` | The arrival check for a change inside a nested entry of an opened region; no test makes that change. The file's native `<details>` branches are dead code (see "Findings still open"). |
| `useAttachmentTray.ts` | `(anon):196`, `(anon):225`, `(anon):236` | Clearing a tray error on unmount, clearing it after sent files are removed, and the error of a rejected drop. No test reaches these error states. |
| `useDictation.ts` | `worklet.onprocessorerror:231`, `(anon):282`, `onError:412`, `(anon):585` | A failing audio worklet, a failing `AudioContext.close()`, a capture error and the bridge's cancel acknowledgement. They need a real microphone or the Electron bridge, which the safety rules exclude; the test bridge does not reach them. |
| `useDictationModel.ts` | `(anon):130` | `deleteModel`: no part of the UI calls it. |

### In today's list and not in appendix B (2)

Neither is new code: both files are the same as at `f723286`.

| File | Function | Reason |
|---|---|---|
| `sessions/compaction.ts` | `(anon):156` | The 12-second timer that clears a finished compaction. No test waits 12 s after a compaction ends. At `f723286` the file showed 22 functions, now 24: its enclosing `noteCompactionBoundary` never ran then, and this function was not counted. |
| `sessions/process-settings.ts` | `(anon):96` | The error path of reading a session's settings; it is new in the list since the last gate. Why the browser tests no longer reach it was not established. Unit suite: 100%. |

## Findings repaired on this branch

Each was found by a new test that failed because the app was wrong (decision 103). Each repair
landed with its test.

| Finding | What was wrong | Commit |
|---|---|---|
| F1 | The consent sheet showed a secret flag joined to its value with `=` in clear | `13f02e6` |
| F2 | Credentials only in a server URL were hidden, but the server was not marked as holding secrets | `13f02e6` |
| F3 | A secret in the `command` string, in a form other than a URL or `Bearer`, was shown in clear | `13f02e6` |
| F4 | A second typed send before the first was answered was posted directly, not queued | `99d1e97` |
| F5 | A refused interrupt in stop-all marked a running compaction as failed | `0c83714` |
| F6 | Two `formatDuration` edges printed a value in the wrong unit | `a48807d` |
| F7 | Browser back from a session to `/` showed the home pane, not the draft | `33c8a04` |
| 123 | `--client-secret cs9` as two arguments was shown in clear | `cc93fb3` |
| 124 | `--max-tokens=` and `--env-file=` values are masked; kept, and a test pins it | `cc93fb3` |
| 125 | The redaction code moved to its own file, `server/mcp-redact.mjs`, unchanged | `84bb70b` |
| 126 | A refused stop removed the compaction strip although the turn went on | `660de7e` |
| 127 | A queue action posted a queued prompt while a typed send was unanswered | `51cc3e6`, `56d28c2` |
| 128 | After a refused first send the queue head said "runs after the current turn" although none ran | `3c6d0ef` |
| 129 | Sizes, rates and ages just below a unit step printed in the lower unit | `a7b1fd8` |
| 130 | A long path with a digit and no dot was masked as a secret | `cc93fb3` |
| 131 | A queued row stayed behind after a row the queue itself sent | `aaa1167`, `f9fdf29` |
| 132 | Words in quotes in the command string were shown in clear | `25960d1`, `b0bbc1e` |
| 136 | The queue head read `0 queued · no runnable prompts` while the last row was being sent | `e6851a1` |
| 137, 139 | A rate, an age or a "now" that is not finite printed `Infinity` or `NaN` | `78ca926` |
| 138 | The mock queue playground could not show a row being sent | `68df07a` |
| 140 | A prompt that waited between the two messages that end a turn stayed in the queue | `ede73d8` |
| 141 | A quote character inside an `args` entry let a secret through on the consent sheet | `0fb05fe`, `ccaf196` |
| 145, 148, 149 | The mock playgrounds' buttons folded the composer card, the bar counted rows as queued, and `send` changed width | `7adc752` |
| 146 | Megabytes, percent, scale and a tool input that are not finite printed `NaN` or `Infinity` | `a9d14af` |
| 147 | The queue head did not name a prompt on its way beside a paused prompt | `5be5efe` |
| 150 | The composer card folded by itself when a stop disabled the focused prompt | `60f927f` |

Answers 143a and 144a kept the behaviour as it was; nothing changed for them.

## Findings still open

None of these is repaired on this branch.

1. **Dead code.** The native `<details>` branches in `src/ui/reader-disclosures.ts`. No component
   renders `<details>`, and no test reaches them.
2. **Formatters with impossible input.** `formatCost(1e307)` prints `$Infinity` and
   `formatRelative(-1e17, now)` prints `NaN/NaN`. By the orchestrator's reading the app cannot
   produce such input.
3. **Queue (question 140).** A reconnect between a turn's result and the state message that
   follows it can still leave the waiting prompt in the queue until the next send.
4. **Consent sheet (questions 141 to 144).** A standalone `Bearer "zq1 zq2"` shows
   `Bearer *** zq2`. An `args` entry `"--token zq09"` followed by another entry shows the next
   entry. Neither shows more than before the repairs.
5. **Not from a token.** The plain crew-card edge colour is the literal `#232c37`
   (`crew-rail.css:220`). The crew rail renders 79 px wide at 800 and 480 while its stylesheet
   says 64 px.

Not a defect (checked by the orchestrator): a paused prompt is edited in place and shows its files
as a read-only strip. Those chips carry no upload status class, like the chips in the transcript.

## Known limits of the tests

- Every page opens with reduced motion. Transitions run only where a test turns motion on.
- `server/end-process.test.mjs` keeps its platform `skip` option, because the process tree is
  ended on Windows only. It was there before the plan and does not skip a test on Windows.
- Stand-in tests that remain say "stand-in" in their titles (`tests/ui-overlays-keys.test.mjs`).
- No story or mock scenario shows a stopping session, so the repair of finding 150 is shown only
  on the real route (`tests/composer-stop-focus.test.mjs`). During a stop from another window the
  focus is on the page and the card stays open until the stop ends; Tab from there goes to
  "Attach files" in the card.
- A full Playwright run takes about 30 minutes, against the 20 minutes behind decision 101.
- The pre-push hook was dormant at the time of this report (replaced on 2026-12-22 by the GitHub
  workflow). The repository had no remote, and `core.hooksPath` pointed at the main checkout, so the
  hook would have been active only once it was on `main` (decision 105, answer c).

## How to run

All from `app/`; details in `app/README.md`, section "Tests".

- Unit tests: `npm test` (also a step of `npm run check`).
- Playwright suite: `npm run test:ui`, about 30 minutes; the pre-push hook ran it (replaced on 2026-12-22 by the
  GitHub workflow).
- Unit coverage: `npm run coverage:unit`, about 1.5 minutes.
- Playwright coverage: `npm run coverage:ui`, about 33 minutes.
