# One interface — state notes

**Status:** the draft now renders the live session shell (`SessionView`) with only
the transcript content replaced by the empty state. The live `Composer` is used
unchanged: no draft mode, no `start & send` primary button, no draft settings row.
Model and effort stay in the Composer where the live session has them; the
working directory is the only draft field. The remaining data differences are no
session id, metrics, transcript, queue, context, stop or applied settings.
**Read with:** `AGENTS.md` § One interface, states are data, § Locate the state first.

## The modeling failure (2026-12-06)

The app is one interface with states. `DraftView` at `/` and `SessionView` at
`?session=…` are the same screen before and after a session exists. They were
designed and built as two separate components, so they differed in appearance as
well as in data.

The composer was the visible symptom, not the problem:

- the live `Composer`/`ComposerDock` had the v09 glass card, borderless prompt
  and one action row;
- the draft had `composer-head`, a 1px boxed textarea, a footer hint/status row,
  a standalone dictation block and an internal separator;
- the pass fixed the idle mic label, icon-only mic and action-row divider in the
  live composer and verified it in the storybook **APP** surface;
- the report came from `/`, the draft. The line it named was the **draft textarea
  border**, not the live action-row separator;
- the report described the idle row as gone and the action row as
  separator-free. That was true for the live surface only, but the claim was not
  scoped to it.

The underlying error was the model: the draft and the live session were designed as
two products. Nothing required that separation, and nothing justified the visual
differences that followed from it.

## Principle

**One interface; state is data.**

The same shell, titlebar, header, body layout, typography, spacing, controls,
composer, empty-state language and hover/focus behaviour. State supplies data,
content and actions — not a second design.

Differences are limited to:

- data availability: no session id, metrics, transcript, queue, context or stop;
- content scope: empty state vs transcript, create-time vs applied settings;
- actions: `start & send` creates a session; a live composer sends to one.

Missing data does not justify a different-looking component. If a state-specific
composition is genuinely necessary, it reuses the same primitives and classes
and is documented in `COVERAGE`; a second lookalike that can drift is a defect.

The existing **One transcript renderer** rule is this same principle for
transcripts. The composer is only an example of this rule, not the rule itself.

## State map

The intended map of the one interface; see **Current state** for what is still
forked in the rendered app.

| Region | Draft state `/` | Live state `?session=…` | Shared |
|---|---|---|---|
| Shell / titlebar | Same app shell and titlebar | Same | Yes |
| Header | Same session head, stats and rail toggle; no session id; discard in the crew-toggle slot | Session head with id, metrics and status | Same layout, type and controls; content differs |
| Body | Working-directory bar and empty state inside the same transcript pane | Transcript, queue and session content | Same pane and primitives; content differs |
| Composer card | The live `Composer` unchanged, opened expanded for the first prompt; model chip, effort rail, split send | The same `Composer`, starting compact; queue/context/stop when data exists | Yes: card, prompt, attachments, model/effort/send, persistence |
| Settings | Working directory only | Applied model/effort and context | Model/effort are read-only composer chips for now; no permissions/settings row |

## Shared shell, not a draft view (2026-12-06, after `24fb7fd`)

The previous composer slice still treated the draft as a separate composition
with a `mode="draft"` branch, a primary `start & send` button, and a create-time
settings row. That was wrong. The draft is the live session shell with no
transcript yet:

- `DraftView` is now a thin adapter: it builds a synthetic session and empty
  transcript, then renders `SessionView` with a `draft` data prop. The header,
  stats, workspace, transcript pane and Composer are the session's.
- The live `Composer` was restored. There is no `mode`, no draft-only action
  row, no `start & send` button and no draft-specific card class. The model chip,
  effort rail and split send are the live ones. The draft opens the Composer
  expanded for the first prompt; the live Composer still starts compact.
- The only draft content is the working-directory bar, the masked spool empty
  state, and a discard action in the header's crew-toggle slot. The permissions,
  model and effort settings row was removed. Model/effort are read-only in the
  Composer for now; permissions are not shown.
- The draft gate is `sendBlocked`/title only. It never changes the card's
  controls or label. `onSubmit` still calls `submitDraft`.
- The empty state sits inside the shared `.session-transcript-pane`; the cwd bar
  is its only extra row. At ≤900 with no crew pane the workspace is one grid
  row, so the Composer stays at the viewport bottom instead of leaving an empty
  second row.

Measured on the real `/` route (1440/800/480): empty art **400/320/320** wide;
Composer **760/756/448** wide with its bottom at **893/693/693** inside the
**900/700/700** viewport; model chip, effort rail and split send present; no
settings row; copy bottom **680/530/527** with the Composer starting at
**814/614/615** (no overlap). Header **40/70/68** high; cwd bar **66/66/63**.
No horizontal overflow. `/` makes no create/send POST.

Live `?session=…000000000010` at 1440/800/480 keeps the same Composer component; the
800/480 workspace is now full height with the Composer at the bottom. No console
errors. Storybook `DraftView` and both mock draft scenarios render with 0 API
requests and 0 console errors; the mock uses the real `AttachmentStrip`,
`EffortControl` and `SplitButton`.

## Target: one shell, shared primitives

- One markup and class system for the shell, header, body and Composer. The
  draft is a state of `SessionView`, not a parallel composition.
- The draft Composer is the live glass card exactly: prompt, attachments, model
  chip, effort rail, attach, icon-only mic and split send. Do not add a draft
  mode, a primary `start & send` replacement or a separate action row.
- Draft-only content is limited to the working-directory field, the empty state
  and the discard action. Do not add a permissions/model/effort settings row.
- Preserve every action when a row is removed: put discard in the header's
  crew-toggle slot, keep the cwd gate in the send title, and keep the create
  action on the same send button.
- A live-only control (queue, context, stop, applied settings) is a data/action
  difference. It does not license separate chrome around the Composer.
- The draft opens the Composer expanded because it is the first prompt. The live
  Composer keeps its compact start and fold behaviour. Same component, state
  difference only.

## Current state

`/` and `?session=…` now share `SessionView` and `Composer`. The draft supplies a
synthetic session, empty loaded events, a cwd bar and the spool empty state;
nothing else is draft-specific. The shell/header/body audit for this state is
landed. The remaining scope is data/actions, not a second design: no session id,
metrics, transcript, queue, context, stop or applied settings.

Do not reintroduce `mode="draft"`, `start & send`, a draft settings row, or a
second empty-state shell. Those were the regression this slice removed.

## Pre-flight checklist

1. Ask: **is this a state of the same interface?** If yes, fix the shared
   component and primitives, not a state-specific copy.
2. Name the state and route: `/` draft, `?session=…` live. Match screenshot
   landmarks before editing.
3. Diff the states by data, content and actions — then separately by structure,
   typography, spacing and controls. Structural/visual deltas are defects unless
   documented.
4. If a state-specific composition is truly necessary, reuse the same primitives
   and classes and record the difference in `COVERAGE`.
5. Change production, storybook and mock in the same slice.

## When a report repeats

A repeated report is a locating signal. If the same fault is reported again after a
fix, you probably changed the wrong state or component.

- Check the route/state, the DOM landmark and the rendered element. `/` is the
  draft; `?session=…` is the live state.
- Check the exact element named. A line in a report can be a textarea border, a
  divider, a row rule or a card edge.
- Do not explain it away as a stale build until the actual rendered state shows
  the change. If you cannot reproduce it, name the state and element you
  inspected and ask.

## Verification checklist

- Open the shared surface at `/` and, when a session can be opened without a
  model turn, `?session=…`, at 1440, 800 and 480 where they differ.
- Verify state parity, not just the changed pixels: same landmarks, primitives
  and classes; no second card system; missing data rendered without new chrome.
- Open the affected storybook routes and mock gallery; no console errors, no
  network requests, no `/api/` calls.
- State the state/route, viewport and measured values in the report. Storybook
  and mocks are supporting evidence, never the only evidence. The composer slice
  is verified; do not claim full one-interface parity until the remaining
  shell/header/body slice lands.
