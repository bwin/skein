<!-- report: {"title":"Draft composer parity: one interface","blurb":"Historical first slice: DraftView shared the production Composer, then still had a draft mode and a start & send button. Superseded by the shared SessionView shell; see ONE-INTERFACE-NOTES.md.","tags":["one-interface","draft","composer","storybook","mock","verification","superseded"]} -->
# Draft composer parity: one interface

> **Superseded 2026-12-06.** The draft is now the live `SessionView` shell with
> only the transcript content replaced. `mode="draft"`, the primary
> `start & send` button and the permissions/model/effort settings row described
> below were removed. The live Composer, including its model chip, effort rail
> and split send, is used unchanged. See [`ONE-INTERFACE-NOTES.md`](../notes/ONE-INTERFACE-NOTES.md).

Date: 2026-12-06

Implementation: `24fb7fd` — `app: share the draft composer surface`.

This is the first slice of the one-interface rule in
[`AGENTS.md`](../AGENTS.md) (§ One interface, states are data). The rationale and
implementor checklist are in [`ONE-INTERFACE-NOTES.md`](../notes/ONE-INTERFACE-NOTES.md);
the product surface is in [`app/README.md`](../app/README.md); the file map and
measurements are also recorded in [`UI-V08-NOTES.md`](../notes/UI-V08-NOTES.md).

## Rationale

`DraftView` at `/` and `SessionView` at `?session=…` are the same screen in
pre-session and live states. They had been modelled as separate views and built
as separate components, so their appearance had drifted apart as well as their
data. The composer was the visible symptom: the live surface had the
v09 glass card, while the draft still had `composer-head`, a boxed textarea, a
footer hint/status row and an internal separator.

This slice does not restyle one side to match the other. It removes the fork:
both states render the production `Composer`, with state supplied as data and
actions instead of a second design.

## Shared vs draft-only

| Area | Shared production `Composer` | Draft-only content in `DraftView` |
|---|---|---|
| Card | Card root, glass/focus styling, body layout | Header, working-directory bar, empty state |
| Prompt | Textarea, placeholder override, autosize, keyboard handling, click-to-focus | Draft scope `skein.draft.v1.__new__` (persistence is shared) |
| Attachments | Tray, hidden file input, drag/drop, paste, remove, upload gating | Seeded/local content only in the mock |
| Action row | Attach icon, spacer, dictation, send slot | Primary `start & send` instead of the session split send |
| Errors and persistence | Inline error, draft autosave, send shortcut | Create-time permissions, model, effort, note, bypass warning, discard |
| Lifecycle | Shared submit and `canSend` | `sendBlocked`/title for the cwd gate; `onSend` calls `submitDraft` |

Draft mode starts expanded and never folds; session mode keeps the compact 44px
bar, tail preview, queue/context/stop and split send. The draft's `start & send`
creates the session; the session's split send sends to one.

## Implementation notes

- `DraftView` renders `<Composer mode="draft" …>`; `ComposerDock`/`SessionView`
  use the same component in session mode. There is no separate draft card, body
  or action-row markup.
- The card is a labelled `<section>`, not a `<form>`. This stops dictation-panel
  utility buttons from implicitly submitting. The primary button calls the same
  shared submit, and the shared textarea keydown preserves Enter/Ctrl+Enter.
- New `composer-autosize.ts` shares the 8-line cap and 19.375px fallback.
  `composer-icons.tsx` shares `AttachIcon`.
- `crew-view.css` changes the session composer dock bottom padding from **4px**
  to **7px**, matching the minimap's 7px bottom padding. The card border and the
  minimap track border now land on the same line.
- Storybook `DraftView` is platform-aware: the app surface passes `SB_DICTATION`,
  the web surface hides dictation, and the story notes describe the shared
  Composer. `composer-icons.tsx` is a `COVERAGE` parent. Audited files are
  **33** (**32 component files**).
- The mock draft mirrors the shared card with seeded prompt and chips, a disabled
  24×24 mic and local notices. Mock-only deviations: a `<form>` wrapper, a direct
  `.composer-body` (no mini/full wrappers or hidden file input) and an inline
  mock notice.

## Measurements

### Real `/` route

| Check | 1000 | 800 | 480 |
|---|---|---|---|
| Card | **760×79** | **760×79** | **464×78** |
| Action row | **734×32** | **734×32** | **442×32** |
| Start | **95×24** | **95×24** | **95×24** |
| Attach | **24×24** | **24×24** | **24×24** |
| Mic (app) | **24×24** | **24×24** | **24×24** |

- Prompt border **0**; no `composer-head`, `composer-foot`, hint, count or status
  row; action-row border **0**.
- Web surface hides the mic entirely.
- A 20-line prompt grows to **155px** (the 8-line cap), scrolls internally and
  causes no page overflow.
- Empty prompt keeps start disabled; after text it enables. `/` made no
  create/send POST.

### Live `?session=f0e1…` at 1000×700

- Composer card bottom **693**; minimap track bottom **693**.
- Dock padding-bottom **7px**; minimap **7px**.
- Same alignment at 1440/800/480; no horizontal overflow.

### Storybook and mock

- Session composer story, app surface, 800/480: expanded card, 24px mic,
  attach/model/effort/context/split send unchanged; action row **32px**; no
  overflow.
- Storybook `DraftView`, web+app, 1440/800/480: card **760 / 760 / 464** wide;
  action rows **734 / 734 / 442**; app mic **24×24**, web none; 0 console/page
  errors and 0 `/api`/external requests.
- Mock draft, 1440/800/480: card **760×122 / 760×122 / 464×141** (seeded prompt
  and chips); action rows **734 / 734 / 442×32**; disabled 24×24 mic; no
  overflow; 0 console errors/API; local notices only.

### Build and tests

| Command | Result |
|---|---|
| `npm run build` | exit 0; `tsc --noEmit` plus Vite 6.4.6; **128 modules** |
| `node --test server/attachments.test.mjs server/per-task-stop.test.mjs` | **14/14** pass |

No create/send POST was made from `/`; the storybook and mock checks made no
`/api` or external request.

## Deliberate deviations

- **Section, not form.** The shared card is a labelled `<section>`. Dictation
  utility buttons cannot submit it; the shared send button calls the submit.
  This is required for the dictation panel, not a visual difference.
- **Mock only.** The mock draft uses a `<form>`, a direct `.composer-body` (no
  mini/full layers or hidden file input) and an inline mock notice. These are
  fixture mechanics and are recorded here so they are not mistaken for the
  production structure.
- **Draft opens expanded.** The pre-session state has no transcript tail to
  preview, so the shared Composer starts expanded for the first prompt. The live
  Composer still starts compact. This is a state difference, not a separate card.

## Open gaps

- The draft/session shell is now shared. Do not reintroduce a draft composition,
  `mode="draft"`, a `start & send` replacement or a settings row.
- The 480 storybook **detail page** is only ~260px wide in a 480 browser window;
  the unchanged production effort rail (271px) causes **19px** internal overflow.
  The canonical 480 preset/embed is a true 480 viewport and has zero overflow.
  This is storybook-chrome squeeze, not a production defect.
