# Project rules

## Orchestrator role

The standing instruction is in `DEV-ORCHESTRATOR.md`: delegate all implementation
work to subagents, keep file ownership disjoint, and sequence dependencies. Read
it before planning or spawning work.

## Prototype means standalone

When the user says **prototype**, build a standalone prototype in its own folder —
never implement it in the live app. This is the established meaning in this repo:
`brand/*.html` for visual prototypes, `prototypes/<name>/` for interactive ones.

- Do not change app components, Settings, the composer, storybook, mocks, stores
  or the production bridge.
- A prototype may reuse installed dependencies and model files, but it does not
  import app source.
- Only move a prototype into production when the user explicitly asks for that.

## Hover reveals never reflow

Any information revealed on hover or keyboard focus must **not change the layout**:

- No width/height changes to the revealed element or its container.
- No pushing siblings, no shifting the next block, no new scrollbar, no text reflow.
- Use a fixed reserved slot with opacity/visibility, an absolute overlay, or a popover.
- A hover affordance may add an outline/shadow/background without changing geometry.

If a design genuinely needs the layout to move on hover, **stop and ask for explicit approval first**. This applies to footers, legends, toolbars, labels, previews and every other hover/focus reveal.

This file is authoritative for UI behaviour in this project. Subagents must read it before implementing hover/focus interactions.

## Queue hover and drag handles

User decisions — do not revert them.

- **Queue order.** Sections render **runnable/queued → failed → paused**. Failed rows sit between the queued and paused groups, are stable, and cannot be reordered: no drag grip, no drag or keyboard reorder, and no reorder drop target.
- **Whole-group hover.** For repeated rows or groups, the hover/focus activation region is the **whole group area, including the spacing between rows** — not each row individually. Moving from one row to the next across the gap must keep the group state; it must not flicker or drop.
- **Groups are separate.** Queue groups are runnable rows, failed rows and paused rows. Hovering the runnable area reveals runnable row actions only; hovering failed reveals failed row actions only; hovering paused reveals paused row actions only; the queue header or outside reveals none. The failed group is its own invisible whole-group hover area, including the gaps between its rows; no paint or spacing changes.
- **Every secondary action, one reveal.** Drag grip, pause/resume, steer, edit, cancel and retry all share the same whole-group hover/focus reveal. At rest, and outside the group, all are hidden — including pause/play. No always-visible sibling, no fixed/reserved action slot.
- **They appear together.** Group hover/focus reveals every action and they take their width together. No per-control exceptions: failed-row retry and pause/play are not special. A row that is actually in edit mode may keep its active save/cancel controls visible.
- **Action order and availability by group.** On queued rows, **steer comes before pause**, and steer uses the blue accent. Paused rows have no steer; failed rows have no steer and no pause/resume. Failed rows keep the applicable retry, cancel and (where applicable) edit actions under the same whole-group hover/focus reveal.
- **Invisible hit area.** The whole-group hover region is an invisible hit area. Do not change the visual treatment of the gaps between rows.
- **No paint on the group.** Do not add backgrounds, borders, outlines, padding, margins, separators, highlights or hover paint to group wrappers or gaps.
- **Geometry is untouched.** Do not change row spacing, gap size or positions beyond the requested action show/hide. At rest and during gap hover the queue looks identical except for that action visibility.
- **Approved queue-action exception** to *Hover reveals never reflow*: queue row actions are out of flow at rest (no reserved width or gap). On group hover or keyboard focus they appear and take their width, shifting the row content as intended. They collapse out of flow when the pointer/focus leaves or the drag ends.
- Queue row height, drag behaviour and composer expansion stay stable; dragging does not collapse the composer.
- Never reintroduce a fixed/reserved action slot or per-row-only hover.

## No invented exceptions

Do not introduce one-off visibility, hover, focus or interaction behaviour for one element in a set of similar controls or rows.

- If controls or rows share a role, they share the same interaction pattern unless the user explicitly asks for a difference.
- Do not add an edge case to “fix” one element; apply the rule to the whole set.

## One instance per logical item

Render each logical row, entry or control **once**. Never duplicate a component tree to express collapsed/expanded, pinned/inline, selected/unselected, top/bottom or any other visual state.

- State belongs to the single instance. Change visibility, position or order — not identity.
- Use stable keys. The same domain object never gets two keys or two component identities.
- If the item genuinely has to move between containers, lift its state or use one portal; do not mount a second copy.
- Hidden rows are `display: none`/`visibility`, not a second render.
- Concrete rule: pinned failures in a collapsed tool group and the same calls in the expanded group are **the same `ToolRow` instances**. Collapsing hides non-pinned rows and shows the pinned header; expanding shows all; a tool result the user expanded stays expanded across the transition.
- One accessibility node, one `id`/`aria-controls` owner per item.

This is **One interface, states are data** at item scale, and extends **No invented exceptions** from interaction pattern to identity.

## No native tooltips

Never use HTML `title` attributes as tooltips, and never set `.title` or
`setAttribute('title')` for one. This covers icon buttons, truncated text, status
dots, minimap/legend items, headers and mock/storybook fixtures.

- Use the app’s shared `Tooltip` component. If it does not exist yet, create one
  shared component; never add a one-off.
- Keep the accessible name separate (`aria-label` or visible text). The tooltip is
  supplementary: describe it with `aria-describedby`, never use it to replace the label.
- Open on hover **and** keyboard focus; dismiss on Escape, blur and leave; stay inside
  the viewport; render as a fixed/absolute/portalled overlay and never change layout
  geometry.
- The **Hover reveals never reflow** rule still applies.
- The migration of existing components is done; new code must not add native tooltips.

## Preserve the session shell

Never remove the composer, minimap, header stats, footer, send/stop controls, attachments, model selector or effort rail from the app or a session mock without explicit approval.

- A **main-session mock always includes its composer**. It may be inert, but it must be present and focusable.
- Subagent panes may omit the composer only when explicitly requested.
- Splitting a session into panes never removes the parent session's own shell.

## One transcript renderer

Main and subagent session views must use the **same transcript renderer and behaviour**. Do not fork the viewer by view.

- Same blocks, typography, tool/task rows, turn footers, hover/focus reveals, minimap, empty states and scroll/follow behaviour.
- No per-view indentation, caps, scroll resets or hidden transcript controls.
- A subagent transcript has turn footers, starts at the bottom on selection and follows live output, exactly like the main transcript.
- Branch-only content (the task prompt and hand-back report) is rendered as blocks **inside** the shared transcript, not in the header or other chrome.
- Legitimate differences are limited to data availability (a branch may have no per-turn result or context window) and content scope. Missing data renders as `—` / a muted ring, never as a different layout.
- Any other deviation needs a sound technical reason, the user's explicit approval, and a note in the relevant documentation. Do not ship silent deviations.

## One interface, states are data

The draft at `/` with no session and the live session at `?session=…` are the **same interface**, not two products. A draft is the same screen in a pre-session state.

- Do not fork a view by state. Same shell, titlebar, header, body layout, typography, spacing, controls, composer, empty-state language and hover/focus behaviour.
- Differences are limited to data availability, content scope and actions: no session id, no metrics, no transcript, no queue/context/stop, create-time settings instead of applied settings. Missing data does not justify a different-looking component.
- Prefer one component with state/data props. If a state-specific composition is genuinely necessary, it reuses the same primitives and classes and is documented; a second lookalike that can drift is a defect.
- The existing **One transcript renderer** rule is this same principle for transcripts. The composer is only an example of this rule, not the rule itself.

## Locate the state first

Before changing a UI element, identify which state of the interface the user is on.

- `/` is the draft state; `?session=…` is the live state; a storybook story is not the app. Reproduce the report on the real route.
- If a request repeats or a screenshot shows a different state, you probably changed the wrong state or component. Locate the route and DOM landmark before touching code; do not blame a stale build without checking what rendered.
- Fix the shared surface, not a sibling. A fix that does not show points to the wrong state or component, not to draft and session being separate interfaces.
- A fix is verified only on the shared surface at `/` and `?session=…` at 1440, 800 and 480 where it differs, plus the affected storybook/mock. State the route(s) and viewport measured. Storybook and mocks are supporting evidence, never the only evidence.

## No silent structural decisions

If a request could mean removing, moving, splitting or simplifying a control, region or piece of information, **ask with concrete options first**. Do not infer “cleanup”, a redesign or a structural removal. State the default you would pick and wait.

## Mocks are inert but functional

Mock galleries and brand studies must not make network requests, uploads, POSTs or CLI/model calls. Controls that look interactive must work locally — tabs, toggles, hover, focus, scroll, pin — or be visibly disabled. A mock that looks operable but does nothing is a defect.

## Storybook and mocks stay current

Every UI change to a production component, style, behaviour, control, copy or layout must update the matching `app/src/storybook` story and the `app/src/mock` gallery state in the same slice and commit.

- The storybook coverage table (`COVERAGE`) and the mock galleries must reflect the rendered reality. A stale story or mock is a defect, not documentation debt.
- If a production surface is intentionally not mirrored, record it in `COVERAGE` with its `parent` or `excluded` status and the reason, and name it in the slice report.
- Verifying a UI slice includes the affected storybook route (`?storybook=1#/…`) and mock scenario at 1440, 800 and 480 wide wherever they render differently, with no console errors and no network requests.

## Report rendered reality

Describe sizes, positions and colors as they appear on screen at 1×. Do not present a CSS declaration as the visible result. If the stylesheet says 1px but the bar renders 3px, the bar is 3px. When in doubt, measure the bounding box or crop the pixels.

## Mock first, then production

Explore a visual or structural change in a standalone page under `brand/` or a prototype under
`prototypes/` first. The mock gallery shows production components in seeded scenarios; it is
not where a change is explored. Do not change production structure because of a study unless
the user approves moving it into the app.

## Replace, don’t erase

If a legend, label, control or affordance is replaced, the replacement must preserve the same information or action. No dead controls, orphaned state or missing affordances.

## Test runs use Haiku

When running a real Claude model purely for testing, always use **Haiku** to minimize cost. Do not spend Opus or Sonnet tokens on test runs unless the user explicitly asks for that model.

## Delegation and file ownership

When work is delegated to subagents:

- Keep file ownership disjoint; never run two writers on the same file.
- Start parallel slices only when their files and dependencies do not overlap.
- Land dependencies first; report the exact files and leave the tree buildable.

## Subagent names

Every subagent name starts with an ownership prefix, followed by a colon and a
space, then a short task label. Use lowercase. Keep the whole name to 3–5 words.

| Prefix | Owns |
|---|---|
| `app:` | Production React UI in `app/src` — components, state, styles, interactions. Not the mock gallery or storybook. |
| `electron:` | `app/electron/**` — desktop shell, IPC, native features, packaging. |
| `server:` | `app/server/**` — Node transport, session registry, HTTP/CLI control, permissions. |
| `proto:` | Standalone `brand/*.html` prototypes, their assets, and `brand/prototypes.js` / index. |
| `mock:` | `app/src/mock/**` gallery and `app/src/storybook/**` showcase, fixtures and harnesses. No production behaviour. |
| `spike:` | Research, discovery, probes or a PoC with no production change. May write a report. |
| `docs:` | `AGENTS.md`, `TODO.md`, notes, READMEs and the report index — documentation only. |
| `tooling:` | `app/package.json` scripts, lint and test configuration, `app/scripts/**`, test helpers and `.githooks/**`. |

Examples: `app: ctrl shift picker`, `server: per-task stop`,
`proto: minimap vertical scale`, `mock: queue states`,
`spike: slash command discovery`, `docs: reports index`, `tooling: check command`.

- A slice that genuinely crosses two owners uses both, e.g. `app/electron: draft
  parity` or `app/server: queue drain`. Prefer one owner when only one side
  changes.
- Anything that does not fit a prefix gets no prefix rather than a forced one.
- The prefix is part of the subagent name, not a replacement for disjoint file
  ownership. The same file must still have only one writer.

## Maintainability rules

Each rule names how it is checked. The checks run in `npm run check`, which the pre-commit
hook runs on every commit. A check that names `npm run test:ui` runs in the GitHub workflow and by
hand, not in `npm run check` (see "Tests" below). A "Check:" line says exactly what is
tested; everything else in the rule is the reviewer's. Existing lint, CSS and size violations are
listed per file in `app/scripts/baselines/`: a listed file may not exceed its count, any other file
may have none.

### One concept, one implementation
Before writing a component, hook, formatter, label table, icon or constant, search for an
existing one and use or extend it. Two things that are the same to the user are one
implementation with data props. A second implementation needs the user's approval and a line
under "Approved exceptions".
Check: `npm run check:duplication` fails when the share of copied lines (5 lines and 50 tokens or
more) in `src`, `server`, `shared`, `electron`, `scripts` or all test files together rises above
that folder's threshold. It does not report a single new copy that leaves the share below it. The
lint rules below find the named spellings (`npm run lint`). Reviewer: new copies, the same thing
written differently, a copy across two folders, unused exports and props.

### Single sources
| Concept | Lives in | Lint rule |
|---|---|---|
| Status words, tones, dots | `src/status.ts`, `components/ui/StatusDot` | no `Record<SessionStatus` or `Record<TaskStatus` label tables elsewhere |
| Numbers, durations, sizes, dates | `src/format.ts` | no `toFixed`, `toLocaleString` or `Intl.*Format` in components |
| Icons | `components/ui/icons.tsx` | no `<svg>` elsewhere, except the approved exceptions |
| Popovers, modals, disclosures, scroll-follow, pickers | `src/ui/`, `components/ui/` | no `document.addEventListener('pointerdown'` or `'keydown'` in components |
| Window-level keys | `src/hotkeys.ts` | no `window.addEventListener('key…'` elsewhere |
| `localStorage` | `src/storage.ts` | no `localStorage`/`sessionStorage` elsewhere |
| Effort levels, permission modes, MIME tables, limits, routes, history key | `app/shared/` | reviewer |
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
Check: `npm run lint` finds the names `mode`, `isDraft`, `isSubagent`, `isBranch`, `kind`, `variant`
and `density` outside `components/ui/`, in a type whose name ends in `Props` or a type literal
written on a destructured parameter. Reviewer: other type names, hook options, other prop names.

### No test paths in production components
Production code does not detect storybook, mock or fixture mode, takes no `*Override` prop and
carries no fallback for stories. Stories and mocks seed the real stores through the shared
harness.
Check: `npm run lint` finds `.get()` or `.has()` with `'storybook'` or `'mock'` outside `main.tsx`,
and prop names ending in `Override`. Reviewer: any other detection, and story-only props with
another name.

### Mocks mount production components
A mock or story does not re-implement production markup. A deliberate study says "study" in
its title and lives under `mock/replay/` or is listed under "Approved exceptions". The mock
gallery and the storybook make no network request and write no real preference.
Check: `npm run check:coverage` (every file under `src/components/` has a coverage row, and every row
names an existing file and story). Requests and stored preferences: `tests/fixture-harness.test.mjs`,
in `npm run test:ui`, which runs in the GitHub workflow, not in `npm run check` (see "Tests").
Reviewer: re-implemented markup.

### State changes keep the instance
A state change moves or restyles an existing instance; it never mounts a second copy and never
remounts. React keys come from the domain id, never from the state. An element is not moved by
switching a portal target. This keeps FLIP animations possible.
Check: the reviewer counts DOM nodes per logical item and compares node identity across the
transition the slice touched.

### Viewing never starts a session
Selecting, opening or reloading a session starts or resumes no Claude session process and
opens no consent sheet. Only sending a message does (decision 39).
Check: unit tests in `server/session-registry.test.mjs` (no attach route) and
`src/sessions/first-send.test.mjs` (selecting a session only reads it). Reviewer: no call to the
attach or send path from other selection or load code.

### One rule for disabled controls
Use the real `disabled` attribute. Use `aria-disabled` with a guard only when the control must
stay focusable to explain why it is unavailable, and then give it a tooltip that says why.

### Tooltips need a focusable host
A tooltip opens on hover and on keyboard focus. Attach it to a focusable element; for text
inside a button, attach to the button.

### CSS
One stylesheet per component; a selector is defined in exactly one file. Components do not
import stylesheets; the order is fixed in `styles/index.css` and its lane lists in `styles/lanes/`. Colours, spacing, radii, font
sizes, z-index, durations and focus rings come from tokens. No version names in class or
property names.
Check: `npm run lint:css` counts hex colours outside custom properties, whole-number `z-index`
values, a selector repeated in one file, and version names (`v08`, `btn10`) in class and custom
property names. `npm run check:selectors` finds a selector defined in two stylesheets, without
`src/storybook/` and `src/mock/`. Reviewer: one stylesheet per component, stylesheet imports and
their order, other colour notations, spacing, radii, font sizes, durations and focus rings.

### Size budget
A file stays under 400 lines and a function under 150. Files over the budget are listed in a
baseline and may not grow; a new file must comply.
Check: `npm run check:size`, for code and stylesheets in `src`, `server`, `electron`, `shared`,
`scripts` and `tests`.

### Delete what you replace
When code is superseded, remove the old code, its CSS, its props and its comments in the same
slice, or list what was left and why in the report.

### The check must pass
`npm run check` passes before a slice is reported done. Do not weaken a rule, threshold,
baseline or test to get there; ask.

### Know what you are changing
Before planning or delegating, run the preflight in `DEV-ORCHESTRATOR.md` (Step 0 of `MAINTAINABILITY-PLAN.md`): your branch is based on the tip of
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
- The `title` on the storybook's preview `<iframe>` (`storybook/Storybook.tsx`) is its accessible name, not a tooltip (decision 81).

## Tests

These rules hold for every unit and Playwright test. Paths are under `app/`. The shared helpers
and the coverage commands are described in `app/README.md`, "Tests".

### Where the suites run
- `npm test` runs the unit tests of `server/`, `shared/`, `src/`, `scripts/` and `electron/`. It
  is a step of `npm run check`, so the pre-commit hook runs it on every commit.
- `npm run test:ui` runs the Playwright suite, `tests/*.test.mjs`, one file at a time in
  headless Chromium. It is not part of `npm run check`, and no git hook runs it.
- The GitHub Actions workflow `.github/workflows/tests.yml` runs both suites on a push to `main`,
  on every pull request and when started by hand: `npm run check` in one job, and the Playwright
  suite in four parallel shards. Every job runs on `windows-latest`, because the tests measure
  text and boxes with the system fonts of Windows.
- Nothing runs the Playwright suite before a push. A commit that breaks it reaches GitHub and
  shows there as a red run. `app/README.md`, "GitHub workflow", says where to read the result and
  what to do on a red run.
- By hand: `npm run test:ui` in `app/`, about 30 minutes (28 to 33 minutes measured for 440-odd
  tests), or one file with `node --test tests/<name>.test.mjs`.

### How a test is written
- No `skip`, `todo` or `only`.
- No fixed waits: no `waitForTimeout`, no `setTimeout` used as a sleep. Wait for a condition. A
  negative ("nothing happened") is proven by waiting for a later event that would only come
  after it, not by sleeping.
- Do not read animated values (opacity, box-shadow, transform of a pulsing or moving element).
  Open the page with `reducedMotion: 'reduce'` (the default of `openPage`) or assert the class.
- A test's title says what its assertions check, no more.
- A UI behaviour is tested by doing what the user does: a real click, key press or drag. A
  store call may set a scene up, never perform the action the title names.
- A UI behaviour is tested on the real route (`/` for the draft, `?session=…` for a session),
  through the fixture server with the stub CLI. A storybook story or mock scenario is used only
  for a state the real route cannot reach, and only when it mounts the production component. A
  story-local stand-in is never the thing under test.
- Geometry rules are measured as bounding boxes; a computed CSS declaration is not evidence.
- Where a layout differs by width, test at 1440, 800 and 480.
- Unit tests load TypeScript with `loadTs` from `tests/helpers/load-ts.mjs`.
- Every Playwright page is opened with `openPage` from `tests/helpers/page-watch.mjs` (or
  watched with its `watchPage` when the test makes the page itself). It fails the test on any
  console error or page error. `openMock` and `openStory` (`tests/helpers/gallery.mjs`) also
  fail on any API or outside request.
- Use the shared helpers. Do not copy a launch block, a watcher, a fake request or a fixture
  builder.
Check: `openPage` and `watchPage` fail the test on a console error or a page error, in
`npm run test:ui`. Reviewer: everything else in this list; no automated check finds `skip`,
`only`, `todo` or a fixed wait.

### Safety
- Only the stub CLI (`scripts/fixture-stub/stub.mjs`, through `server/stub-cli.mjs` or the
  fixture server). No real Claude process, no network, no model download, no microphone.
- Never start Electron. Chromium runs headless only; no window takes focus.
- Tests never touch the user's real sessions, attachments or preferences: `CLAUDE_PROJECTS_DIR`
  and `SKEIN_ATTACHMENTS_DIR` name temporary folders, and every page gets a fresh browser
  context. Use the helpers that move them: `useFixtureBrowser`, `startUiHarness` and
  `holdAttachmentsDir`.
Check: `server/attachment-isolation.test.mjs`, in `npm test`, fails when a test or script can
open the default attachment folder without naming `SKEIN_ATTACHMENTS_DIR` or a helper that sets
it. Reviewer: the rest.

### Limits
- The size budget and the duplication thresholds above cover test files. A test file over the
  size budget is in the baseline and may not grow; new cases go into a new file.
- Every `.mjs` under `server/` and `shared/`, test files included, is type-checked. A new server
  test file or helper has no type error.
Check: `npm run check:size`, `npm run check:duplication`, `npm run check:server-types`.

### Removing a test
A test or an assertion is removed only when another test in the same layer asserts the same
thing. The report has one row per removal: the removed `file:line`, the surviving `file:line`,
and for each removed assertion the surviving assertion that covers it. An assertion with no
cover is moved into the surviving test, not dropped. Two tests that overlap but each add
something stay as they are.
