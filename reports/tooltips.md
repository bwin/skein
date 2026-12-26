<!-- report: {"title":"Tooltip migration","blurb":"One shared Tooltip replaces every native title in the app, mock gallery and storybook: full inventory, OS-level before/after captures, no-reflow measurements, keyboard and disabled cases, and route verification at 1440/800/480.","tags":["tooltip","accessibility","hover","storybook","mock","verification"]} -->
# Tooltip migration

Date: 2026-12-07

Status: implementation complete; **no commit**.

Scope: `app/src/**` production UI, the mock gallery and the storybook. No
`app/server/**`, `app/electron/**`, `brand/**` or `reports/TODO` change.

Baseline: an exact copy of `app/src` was taken before the first edit at
`%TEMP%\skein-tooltip-baseline\src`. The before screenshots were captured by
temporarily swapping that copy into `app/src`, letting Vite reload, and then
restoring the current tree. No commit or branch was created.

## Result

- **92** source-level `title` occurrences were inventoried across 26 files.
- **85** targets now use the one shared `Tooltip` component.
- **6** redundant titles were removed because the same information is already
  visible or carried by another tooltip (list below).
- **1** `title` is kept: the storybook iframe's accessible name, which is not a
  tooltip.
- **0** native tooltip `title` attributes remain in `app/src`.
- **0** `.title =` or `setAttribute('title')` tooltip assignments remain. The
  only `.title` assignments are `document.title` (browser tab title).
- The shared component is one file pair:
  `app/src/components/Tooltip.tsx` and `app/src/components/tooltip.css`, with
  no dependency.
- A Tooltip story and a local mock scenario were added so the shared control is
  exercised outside the app.

## Capture method

Native `title` is browser/OS chrome, not page DOM, so `Page.captureScreenshot`
alone cannot show it. The evidence uses a headed **Chrome for Testing 159**
window and an OS-level capture:

1. Vite serves the app at `http://localhost:5174/` (port 5173 was already in
   use by another process; this slice did not stop it).
2. For the before pass, `app/src` was replaced with the baseline copy and
   `?mock=1` was loaded.
3. The target was found with CDP `getBoundingClientRect`, then the **real OS
   cursor** was moved to the matching screen point with
   `System.Windows.Forms.Cursor.Position`. A small jiggle move guarantees
   Chrome receives a pointer event. The native tooltip was given 1.6–1.8s.
4. The window was captured with PowerShell `System.Drawing` `CopyFromScreen`
   over the Chrome render widget rect. Nothing was drawn, overlaid or
   retouched.
5. The after pass used the restored current tree and the same OS procedure, so
   before and after captures have the same browser chrome and scale. The shared
   tooltip is real DOM in the same OS capture. A CDP page screenshot was also
   used for the keyboard-focus inset.
6. The images under `reports/tooltips/*-crop.png` are straight rectangular crops of
   the full OS frames. The crops are kept; the full frames were removed before
   publication because their edges showed parts of the desktop they were taken on.

The narrow pair uses a **516×760 OS window with a 500px page viewport** because
Chromium enforces a minimum window width of roughly 516px on this desktop. The
broader no-reflow check uses exact 1440, 800 and 480 CSS widths through CDP
device metrics.

## Before / after

### Status dot in the session rail

Route `?mock=1` → **Session shell states**, 1440×900. Native title `on disk`;
shared tooltip `on disk`.

Before, hovering the idle dot showed the native title `on disk`; after, the shared
tooltip showed the same words above the dot. The screenshots of this case were removed
before publication because they showed data of the machine they were taken on.

### Icon button

Route `?mock=1` → **Queue playground**, 1440×900. The attach button's native
title explained the file limits; the shared tooltip keeps the same sentence and
clamps to 320px.

| Before — native title | After — shared Tooltip |
|---|---|
| <img src="tooltips/before-icon-button-crop.png" width="450" alt="Native attach-files title below the attach icon"> | <img src="tooltips/after-icon-button-crop.png" width="450" alt="Shared attach-files tooltip above the attach icon"> |

### Truncated queue text

Route `?mock=1` → **Queue playground**, 500px page viewport (516×760 OS
window). The first prompt is visibly ellipsised; the native title and the shared
tooltip both expose the full sentence.

| Before — native title | After — shared Tooltip |
|---|---|
| <img src="tooltips/before-truncated-text-crop.png" width="450" alt="Native full-prompt title over a truncated queue row"> | <img src="tooltips/after-truncated-text-crop.png" width="450" alt="Shared full-prompt tooltip over a truncated queue row"> |

### Queue action (grip)

Route `?mock=1` → **Queue playground**, 1440×900. The grip's native title
`Drag to reorder · Arrow Up/Down` becomes the shared tooltip. The queue's
existing hover reveal still widens the grip/action slots; the tooltip adds no
geometry.

| Before — native title | After — shared Tooltip |
|---|---|
| <img src="tooltips/before-queue-action-crop.png" width="450" alt="Native drag-to-reorder title over the queue grip"> | <img src="tooltips/after-queue-action-crop.png" width="450" alt="Shared drag-to-reorder tooltip above the queue grip"> |

### Menu item

Route `?mock=1` → **Queue playground**, send split menu open, 1440×900. The
danger row's description is visible inside the menu; the native title repeated
it. The shared tooltip also opens on focus when the menu autofocuses the first
enabled row, and the singleton policy closes that focused bubble when the
pointer moves to a sibling.

| Before — native title | After — shared Tooltip |
|---|---|
| <img src="tooltips/before-menu-item-crop.png" width="450" alt="Native stop-all description over the split menu"> | <img src="tooltips/after-menu-item-crop.png" width="450" alt="Shared stop-all tooltip over the split menu"> |

### Supporting after-only captures

- [Keyboard focus on the attach icon](tooltips/after-keyboard-focus.png) —
  immediate open, visible focus ring, one bubble.
- [Real app draft, disabled send](tooltips/after-app-draft-disabled-send.png) —
  `aria-disabled="true"`, accessible name still “Send prompt”, tooltip
  “Set a working directory first”. Retaken on 26 December 2026 in headless Chromium
  from the fixture server with made-up sessions.
- [New mock Tooltip scenario](tooltips/after-mock-tooltip-scenario.png) — the
  local gallery at 500px with the icon tooltip open.

## Shared Tooltip

File: `app/src/components/Tooltip.tsx`; CSS: `tooltip.css`.

```tsx
<Tooltip content="Remove attachment">
  <button aria-label="Remove attachment 2">×</button>
</Tooltip>
```

API:

| Prop | Type | Default | Meaning |
|---|---|---|---|
| `content` | `ReactNode` | required | Supplementary text. `undefined`/empty renders the child untouched. |
| `children` | `ReactElement` | required | One anchor; cloned, never wrapped in extra layout DOM. |
| `placement` | `'top' \| 'bottom'` | `'top'` | Preferred side; flips when the viewport has no room. |
| `delay` | `number` | `380` | Hover delay in ms. Focus opens immediately. |
| `className` | `string` | `''` | Optional bubble class. |

Behaviour:

- Hover opens after 380ms; keyboard focus opens immediately.
- Pointer leave, blur, Escape and pointer press close. A pointer press also
  suppresses the follow-up focus-open, so clicking a button never leaves a
  bubble behind.
- Touch pointers do not schedule a hover bubble; focus-on-tap is suppressed by
  the same press guard.
- The bubble is portalled to `document.body` with `position: fixed`,
  `z-index: 200`, `pointer-events: none`. It is not inside the anchor's layout,
  scroll container or stacking context.
- Placement measures the bubble after mount, flips top/bottom when the
  preferred side overflows, clamps both axes to an 8px viewport margin, and
  re-places on resize, scroll and visual-viewport changes.
- `max-width: min(320px, 100vw - 16px)`; long content wraps at spaces and
  anywhere, with a viewport-height cap and internal overflow if unavoidable.
  `white-space: pre-line` preserves the few intentional `\n` row hints.
- Only **one** tooltip can be open at a time. A focused menu row cannot leave a
  second bubble under a hovered sibling.
- `prefers-reduced-motion: reduce` removes the 90ms opacity transition. No size,
  position or transform animation is used.

Accessibility:

- The accessible name is never changed: visible text or the existing
  `aria-label` stays on the anchor.
- While open, the anchor gets `aria-describedby` pointing at the
  `role="tooltip"` bubble; the description id is removed when the bubble closes
  so no dangling reference remains.
- An existing `aria-describedby` is preserved and merged.
- An `aria-hidden` decoration (for example a palette status dot) gets the visual
  tooltip but no dangling description, because it has no accessible name to
  describe.
- Escape closes the bubble without `preventDefault` or `stopPropagation`, so a
  parent menu/dialog still receives its own Escape behaviour.
- `aria-disabled` replaces native `disabled` where the hidden reason matters:
  the composer send main, branch stop, queue cancel, MCP start-with and the
  first-turn trigger. They stay focusable, the click path is guarded, and the
  shared `.btn[aria-disabled='true']` style keeps the disabled look.
- Native `disabled` remains where no tooltip is needed (effort bars, a mic
  disabled by a busy composer, a rail toggle without a handler); those controls
  keep their `aria-label`, as before.

## Exceptions

| Location | What | Why it stays |
|---|---|---|
| `app/src/storybook/Storybook.tsx:105` | `iframe title={`${story.title} at ${viewport}px`}` | This is the iframe's accessible name, not a native tooltip. Removing it would remove an a11y name. |
| `app/src/mock/MockGallery.tsx:148,150` | `document.title = …` | Browser tab title, not a tooltip. |
| `app/src/storybook/Storybook.tsx:959,990` | `document.title = …` | Browser tab title, not a tooltip. |
| `ContextStatus.tsx:180`, `McpConsent.tsx:147`, `Storybook.tsx:206` | local `title` variables | Plain strings used as heading/dialog content; no attribute assignment. |

Redundant titles removed instead of duplicated:

| Location | Removed title | Information still available |
|---|---|---|
| `AttachmentStrip.tsx:116,127` | `<img title={attachment.name}>` | The chip link/name tooltip and visible caption. |
| `Composer.tsx:878` | compact queue count title | The count is visible; the compact bar already has its full-prompt tooltip. |
| `ContextStatus.tsx:403` | context-ring title | The control already opens a richer context popover on hover/focus; its `aria-label` is complete. |
| `EffortControl.tsx:170` | effort radiogroup title | Each bar has its own tooltip and the readout is visible. |
| `Transcript.tsx:1278` | result image `<img title>` | `alt` and the visible image caption already carry the name. |

Moved to the interactive/truncated child rather than left on the composite:
`SessionSidebar` and `MockShell` session rows (title span), `SessionView` branch
back link (button), and the tool-group/tool-row chevrons (expand/collapse).
The parent `aria-label`/`aria-expanded` already names those actions.

## No-reflow measurements

Method: for each case, measure the target, its row and its panel before hover,
then after 260ms of hover but **before** the 380ms tooltip delay, then with the
tooltip open (another 800ms), then after leaving. The key invariant is
**hover-only vs tooltip-open**, because some existing hover reveals intentionally
widen queue actions.

Result: **9/9 tooltip-open cases identical** on target, row, panel, document
scroll size, body scroll size and scrollbar width. The bubble exists only as a
fixed portal; no layout box changes.

| Width | Target | Target hover → tooltip | Row hover → tooltip | Panel hover → tooltip | Doc scroll hover → tooltip | Scrollbar | Pre-existing hover shifts |
|---:|---|---|---|---|---|---|---:|
| 1440 | status dot | 7×7 → 7×7 | 285×79.75 → 285×79.75 | 1110×679 → 1110×679 | 1440×900 → 1440×900 | 0 → 0 | 0 |
| 800 | status dot | 7×7 → 7×7 | 235×79.75 → 235×79.75 | 762×508.81 → 762×508.81 | 800×900 → 800×900 | 0 → 0 | 0 |
| 480 | status dot | 7×7 → 7×7 | 235×79.75 → 235×79.75 | 442×491.56 → 442×491.56 | 480×900 → 480×900 | 0 → 0 | 0 |
| 1440 | icon button | 24×24 → 24×24 | 758×76.38 → 758×76.38 | 760×219 → 760×219 | 1440×900 → 1440×900 | 0 → 0 | 0 |
| 1440 | queue text | 536.83×13.3 → 536.83×13.3 | 734×30 → 734×30 | 760×219 → 760×219 | 1440×900 → 1440×900 | 0 → 0 | 1 (target width, action reveal) |
| 800 | icon button | 24×24 → 24×24 | 758×76.38 → 758×76.38 | 760×219 → 760×219 | 800×900 → 800×900 | 0 → 0 | 0 |
| 800 | queue text | 536.83×13.3 → 536.83×13.3 | 734×30 → 734×30 | 760×219 → 760×219 | 800×900 → 800×900 | 0 → 0 | 1 (target width, action reveal) |
| 480 | icon button | 24×24 → 24×24 | 428×75.38 → 428×75.38 | 430×216 → 430×216 | 480×900 → 480×900 | 0 → 0 | 0 |
| 480 | queue text | 210.83×13.3 → 210.83×13.3 | 408×30 → 408×30 | 430×216 → 430×216 | 480×900 → 480×900 | 0 → 0 | 1 (target width, action reveal) |

The queue row's 0.14s action-slot transition is the only pre-existing hover
shift. It settles before the tooltip delay and is identical with or without the
tooltip. No case added a scrollbar or changed a panel or document size.

Real app spot check at all three widths (status-dot measurements above are the
same shared component):

| Width | Settings button | Topbar | Doc | Scrollbar | Bubbles before/open/after |
|---:|---|---|---|---|---:|
| 1440 | 70.67×25 | 1440×44 | 1440×900 | 0 | 0 / 1 / 0 |
| 800 | 70.67×25 | 800×44 | 800×900 | 0 | 0 / 1 / 0 |
| 480 | 70.67×25 | 480×44 | 480×900 | 0 | 0 / 1 / 0 |

## Keyboard, disabled and truncated cases

- **Focus** on `.composer-attach` opened the bubble immediately; the anchor's
  `aria-describedby` resolved to the live `role="tooltip"` id. Blur removed the
  bubble and the description id.
- **Escape** while the bubble was open removed it (`0` tooltips) without moving
  focus; focusing another control then re-opened normally.
- **Pointer leave** removed the bubble; **pointer press** closed it and the
  following focus did not reopen it.
- **Disabled send** (real app draft): `aria-disabled="true"`, still focusable,
  accessible name `Send prompt`, tooltip `Set a working directory first`.
  Clicking remains inert.
- **Disabled branch stop / queue cancel / MCP start / first-turn trigger** use
  the same pattern and keep their reasons reachable from the keyboard.
- **Truncated text**: the queue prompt at 500px and the compact composer bar
  expose the full string on hover; at 480px the queue prompt measured
  210.83×13.3 and the tooltip opened without changing it.

## Verification

Build:

```powershell
cd app
npm run build
```

Result: `tsc --noEmit` passed and Vite built successfully (138 modules; the
pre-existing 500kB chunk warning remains). No new dependency.

Route checks with a fresh CDP session, **0 console errors, 0 page exceptions,
0 `/api/` writes, 0 external requests**:

| Route | 1440 | 800 | 480 | `[title]` in page |
|---|---|---|---|---|
| `/` (draft) | pass | pass | pass | none |
| `?mock=1` (Tooltips scenario) | pass | pass | pass | none |
| `?storybook=1#/controls/tooltip` | pass | pass | pass | none (fluid) |

The app made only four allowed session `GET`s (index + events) at each width;
the mock and storybook made no `/api/` request. Body width equalled the viewport
at every check (1440/1440, 800/800, 480/480), so no horizontal overflow.

Storybook at the **800** and **480** presets uses the real iframe embed. Inside
the iframe the real Tooltip story rendered four rows and opened the icon
tooltip at both widths with 0 errors/network. The only `[title]` in the page was
the `IFRAME` accessible name, the documented exception.

Static search:

```powershell
node $env:TEMP\scan-titles.mjs app/src
```

returned only:

- `document.title` assignments in `MockGallery.tsx` and `Storybook.tsx`;
- local `title` variables in `ContextStatus.tsx`, `McpConsent.tsx` and
  `Storybook.tsx`;
- the storybook iframe `title` accessible name.

No `title=` JSX attribute, no `.title =` on an element, no
`setAttribute('title')` remains anywhere in `app/src`.

No commit was made. The dev server and the headed browser were stopped after
verification; no background job remains.

## Files changed

New:

- `app/src/components/Tooltip.tsx`
- `app/src/components/tooltip.css`
- `app/src/mock/MockTooltip.tsx`
- `reports/tooltips.md`
- `reports/tooltips/*.png`

Production and styles:

- `app/src/components/AppTitlebar.tsx`
- `app/src/components/AttachmentStrip.tsx`
- `app/src/components/CommandPalette.tsx`
- `app/src/components/Composer.tsx`
- `app/src/components/ContextStatus.tsx`
- `app/src/components/CrewRail.tsx`
- `app/src/components/DictationControl.tsx`
- `app/src/components/EffortControl.tsx`
- `app/src/components/Handback.tsx`
- `app/src/components/HeaderAgentSelect.tsx`
- `app/src/components/McpConsent.tsx`
- `app/src/components/MicButton.tsx`
- `app/src/components/PaneResizer.tsx`
- `app/src/components/QueuePanel.tsx`
- `app/src/components/SessionSidebar.tsx`
- `app/src/components/SessionView.tsx`
- `app/src/components/SidebarToggle.tsx`
- `app/src/components/SplitButton.tsx`
- `app/src/components/Transcript.tsx`
- `app/src/components/buttons.css`
- `app/src/components/composer-dock.css`
- `app/src/styles.css`

Mock:

- `app/src/mock/MockCrewTwo.tsx`
- `app/src/mock/MockDraft.tsx`
- `app/src/mock/MockGallery.tsx`
- `app/src/mock/MockSessionView.tsx`
- `app/src/mock/MockShell.tsx`
- `app/src/mock/data.ts`
- `app/src/mock/mock.css`

Storybook:

- `app/src/storybook/Storybook.tsx`
- `app/src/storybook/stories.tsx`
- `app/src/storybook/storybook.css`

Reports:

- `reports/README.md`
- `reports/index.html` (regenerated)

## Known limits

- A real `?session=<id>` attach was **not** opened, because that route performs
  a `POST /api/sessions/:id/attach`. The live session shell, queue, menu and
  session header are verified through the real components in the mock gallery
  and storybook. The draft route `/` was verified in the real app.
- Native `disabled` controls cannot receive focus or pointer events, so a
  tooltip cannot open on them. Only disabled controls whose hidden reason matters
  were moved to `aria-disabled`; the rest keep native `disabled` plus their
  `aria-label`.
- The tooltip is supplementary by design. It is never the only place a label or
  action name is exposed.

## Appendix — full native-title inventory

The table below is generated from the baseline TypeScript AST. `Element /
prop` is the original JSX element or `.title` property. Values are the original
source expressions, whitespace-collapsed. Line numbers refer to the
**pre-change** baseline.

| # | File:line | Element / prop | Native title value | Replacement |
|---:|---|---|---|---|
| 1 | `components/AppTitlebar.tsx:56` | `<button title>` | "Workspace and session defaults" | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 2 | `components/AppTitlebar.tsx:64` | `<span title>` | {connectionLabel} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 3 | `components/AttachmentStrip.tsx:94` | `<li title>` | { attachment.status === 'error' ? (attachment.error ?? attachment.name) : attachment.name } | Moved to the chip-name tooltip (same error/name text); the list item itself gains no tab stop. |
| 4 | `components/AttachmentStrip.tsx:110` | `<a title>` | {'Open ${attachment.name}'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 5 | `components/AttachmentStrip.tsx:116` | `<img title>` | {attachment.name} | Removed — duplicate of the chip link/name tooltip. |
| 6 | `components/AttachmentStrip.tsx:127` | `<img title>` | {attachment.name} | Removed — duplicate of the linked preview/name tooltip. |
| 7 | `components/AttachmentStrip.tsx:148` | `<button title>` | "Remove attachment" | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 8 | `components/CommandPalette.tsx:460` | `<span title>` | {STATUS_LABEL[status]} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 9 | `components/Composer.tsx:849` | `<button title>` | {hasPreviewText ? text : placeholder} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 10 | `components/Composer.tsx:878` | `<span title>` | {'${activeQueueCount} queued message${activeQueueCount === 1 ? '' : 's'}'} | Removed — the queued count is already visible and the compact bar has its own prompt tooltip; a nested bubble would double up. |
| 11 | `components/Composer.tsx:912` | `<div title>` | {error} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 12 | `components/Composer.tsx:921` | `<div title>` | {effortError} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 13 | `components/Composer.tsx:988` | `<button title>` | { overrideAttachments ? undefined : 'Attach files (${MAX_FILES} max; 10 MB per image, 25 MB per file, 40 MB per message)' } | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 14 | `components/Composer.tsx:1003` | `<span title>` | {appliedModel &#124;&#124; 'CLI default'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 15 | `components/Composer.tsx:1034` | `<SplitButton title>` | {sendTitle} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 16 | `components/ContextStatus.tsx:403` | `<button title>` | { known ? 'Context ${displayPercent!.toFixed(1)}% · ${label}. Open context details.' : 'Context usage unknown · ${label}. Open context details.' } | Removed — the control already opens a richer context popover on hover/focus; a second overlay would double up. |
| 17 | `components/ContextStatus.tsx:474` | `<b title>` | {title} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 18 | `components/ContextStatus.tsx:478` | `<b title>` | {appliedModel &#124;&#124; 'CLI default'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 19 | `components/ContextStatus.tsx:484` | `<b title>` | {appliedEffort &#124;&#124; 'CLI default'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 20 | `components/ContextStatus.tsx:495` | `<button title>` | "Put /compact in the composer · summarise older context" | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 21 | `components/ContextStatus.tsx:503` | `<span title>` | {title} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 22 | `components/CrewRail.tsx:207` | `<button title>` | {session.title} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 23 | `components/CrewRail.tsx:284` | `<button title>` | {'Open ${task.description} in the branch view'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 24 | `components/DictationControl.tsx:123` | `<a title>` | {'${info.license.name} model card'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 25 | `components/DictationControl.tsx:169` | `<button title>` | "Stop installing. A partial download resumes next time." | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 26 | `components/DictationControl.tsx:197` | `<button title>` | "Download the pinned Kroko model once. It stays on this machine." | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 27 | `components/EffortControl.tsx:158` | `<button title>` | {'${label}: reset to CLI default (no explicit level)'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 28 | `components/EffortControl.tsx:170` | `<div title>` | {'${label}: ${readoutFull}${note ? '. ${note}' : ''}'} | Removed — composite radiogroup; each bar carries its own tooltip and the readout is visible. |
| 29 | `components/EffortControl.tsx:185` | `<button title>` | {step.full} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 30 | `components/EffortControl.tsx:199` | `<span title>` | {readoutFull} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 31 | `components/Handback.tsx:53` | `<button title>` | {open ? 'Collapse hand-back' : 'Expand hand-back'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 32 | `components/HeaderAgentSelect.tsx:348` | `<button title>` | {'Subagents — ${label}'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 33 | `components/HeaderAgentSelect.tsx:372` | `<span title>` | {selectedLabel} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 34 | `components/McpConsent.tsx:170` | `<p title>` | {filePath} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 35 | `components/McpConsent.tsx:225` | `<span title>` | {line} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 36 | `components/McpConsent.tsx:289` | `<button title>` | { count === 0 ? 'Select at least one project server, or ${ resume ? 'resume' : 'start' } without them' : undefined } | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 37 | `components/MicButton.tsx:105` | `<button title>` | {copy.title} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 38 | `components/PaneResizer.tsx:102` | `<div title>` | {'${label} — drag, or use arrow keys; double-click to reset'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 39 | `components/QueuePanel.tsx:245` | `<button title>` | {collapsed ? 'Show queued messages' : 'Hide queued messages'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 40 | `components/QueuePanel.tsx:333` | `<button title>` | "Drag to reorder · Arrow Up/Down" | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 41 | `components/QueuePanel.tsx:381` | `<span title>` | {item.text} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 42 | `components/QueuePanel.tsx:389` | `<span title>` | {'${fileCount} attachment${fileCount === 1 ? '' : 's'} sent with this prompt'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 43 | `components/QueuePanel.tsx:395` | `<span title>` | {item.error} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 44 | `components/QueuePanel.tsx:446` | `<button title>` | "Move to the front of the pending queue; it runs next after the current turn." | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 45 | `components/QueuePanel.tsx:470` | `<button title>` | { paused ? undefined : 'Move this prompt back into the composer.' } | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 46 | `components/QueuePanel.tsx:491` | `<button title>` | "Try sending this prompt again" | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 47 | `components/QueuePanel.tsx:506` | `<button title>` | { canCancel ? 'Remove this prompt before it runs' : 'This prompt has already been sent' } | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 48 | `components/SessionSidebar.tsx:41` | `<span title>` | {STATUS_LABEL[status]} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 49 | `components/SessionSidebar.tsx:153` | `<button title>` | {'New session\n${draft.cwd &#124;&#124; 'no working directory'}\ndraft · not started'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 50 | `components/SessionSidebar.tsx:201` | `<button title>` | {'${session.title}\n${session.cwd &#124;&#124; session.slug}'} | Shared `Tooltip` on the title span (full title + cwd), beside the status-dot tooltip. |
| 51 | `components/SessionSidebar.tsx:258` | `<a title>` | "Open the mock UI gallery (fixtures only, no API)" | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 52 | `components/SessionView.tsx:300` | `<h1 title>` | {'Back to the main session — ${sessionTitle}'} | Moved to the back button tooltip; the h1 keeps only its heading role. |
| 53 | `components/SessionView.tsx:357` | `<button title>` | { active ? 'Stop only this subagent. The parent turn keeps running.' : 'This subagent is not running.' } | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 54 | `components/SessionView.tsx:407` | `<span title>` | {task.model ?? 'model unknown'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 55 | `components/SessionView.tsx:1060` | `<h1 title>` | {sessionTitleHint} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 56 | `components/SessionView.tsx:1102` | `<button title>` | "Discard this draft" | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 57 | `components/SidebarToggle.tsx:38` | `<button title>` | {action} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 58 | `components/SplitButton.tsx:333` | `<button title>` | {title ?? label} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 59 | `components/SplitButton.tsx:360` | `<button title>` | {menuLabel ?? '${label} options'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 60 | `components/SplitButton.tsx:404` | `<button title>` | {item.description ?? item.label} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 61 | `components/Transcript.tsx:629` | `<button title>` | {expanded ? 'Collapse tool calls' : 'Expand tool calls'} | Moved to the chevron tooltip; aria-expanded already names the action. |
| 62 | `components/Transcript.tsx:636` | `<span title>` | {summary &#124;&#124; 'tools'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 63 | `components/Transcript.tsx:864` | `<span title>` | { entry.queueState === 'failed' ? 'Not sent. Retry or cancel it in the queue above the composer.' : queuePaused ? undefined : 'Held locally until the current turn finishes.' } | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 64 | `components/Transcript.tsx:924` | `<button title>` | {showFull ? 'Collapse message' : 'Expand message'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 65 | `components/Transcript.tsx:1025` | `<span title>` | {tps.title} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 66 | `components/Transcript.tsx:1035` | `<time title>` | {finished.title} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 67 | `components/Transcript.tsx:1166` | `<button title>` | {expanded ? 'Collapse result' : 'Expand result'} | Moved to the chevron tooltip; aria-expanded already names the action. |
| 68 | `components/Transcript.tsx:1173` | `<span title>` | {summary &#124;&#124; entry.name} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 69 | `components/Transcript.tsx:1178` | `<span title>` | {denial.message} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 70 | `components/Transcript.tsx:1191` | `<span title>` | "running" | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 71 | `components/Transcript.tsx:1278` | `<img title>` | {name} | Removed — the image alt and caption name already expose the same text. |
| 72 | `components/Transcript.tsx:1288` | `<span title>` | {name} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 73 | `components/Transcript.tsx:1352` | `<span title>` | {denial.message} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 74 | `components/Transcript.tsx:1487` | `<button title>` | {promptOpen ? 'Hide task prompt' : 'Show task prompt'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 75 | `components/Transcript.tsx:1570` | `<button title>` | {'Open ${description} in the branch view'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 76 | `mock/MockCrewTwo.tsx:127` | `<span title>` | {pane.name} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 77 | `mock/MockDraft.tsx:274` | `<SplitButton title>` | {startTitle} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 78 | `mock/MockGallery.tsx:273` | `<a title>` | "Return to the live session shell" | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 79 | `mock/MockGallery.tsx:383` | `<button title>` | {item.hint} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 80 | `mock/MockGallery.tsx:433` | `<button title>` | "Hold the 01c draft sheet at p=0. Inspectable indefinitely." | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 81 | `mock/MockGallery.tsx:442` | `<button title>` | { firstTurnPhase === 'playing' ? 'The lift is already running. Use reset or replay.' : 'Play the 960ms 01c lift from the empty state.' } | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 82 | `mock/MockGallery.tsx:456` | `<button title>` | "Reset to p=0 and play the 960ms lift immediately." | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 83 | `mock/MockSessionView.tsx:281` | `<h1 title>` | {sessionTitleHint} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 84 | `mock/MockShell.tsx:85` | `<div title>` | {'${session.title}\n${session.cwd}'} | Shared `Tooltip` on the title span (full title + cwd), beside the status-dot tooltip. |
| 85 | `mock/MockShell.tsx:90` | `<span title>` | {STATUS_LABEL[status]} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 86 | `mock/MockShell.tsx:164` | `<span title>` | {connectionLabel} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 87 | `storybook/stories.tsx:466` | `<SplitButton title>` | {'Send prompt (${SEND_SHORTCUT}) · Enter adds a line'} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 88 | `storybook/stories.tsx:551` | `<span title>` | "Permission denied by rule" | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 89 | `storybook/stories.tsx:1455` | `<SplitButton title>` | "Send prompt (Enter)" | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 90 | `storybook/Storybook.tsx:104` | `<iframe title>` | {'${story.title} at ${viewport}px'} | Kept — iframe accessible name, not a tooltip. |
| 91 | `storybook/Storybook.tsx:436` | `<span title>` | {token} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
| 92 | `storybook/Storybook.tsx:736` | `<button title>` | {variant.hint} | Shared `Tooltip` (`content`), fixed/portalled; label untouched. |
