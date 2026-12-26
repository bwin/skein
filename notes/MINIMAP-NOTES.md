# Transcript minimap - amber message blocks

Status: implemented and verified locally on the standalone build at
`http://127.0.0.1:4173/`. Uncommitted by request. `npm run build` passes.

The approved design is the gallery mock `Minimap - message blocks`
(scenario 18), amber assistant variant: one block per message, user blue,
assistant amber, child bands stacked inside the parent. The previous
line-row implementation is gone.

## Files

- `app/src/components/SessionMinimap.tsx` - message grouping, measurement,
  window/full geometry, pointer and wheel handling, hover legend.
- `app/src/components/session-minimap.css` - the rail, message blocks, child
  bands, overlay and legend.
- `app/src/components/SessionView.tsx` - unchanged; it still mounts the rail
  in `.session-transcript-pane` beside the real `.transcript-scroll`.
- `app/src/components/Transcript.tsx` - unchanged; the existing
  `data-mm-role`, `data-mm-tool`, `data-mm-status` and `data-mm-depth` hooks
  were enough.
- `MINIMAP-NOTES.md` - this file.

The rail is a DOM sibling of the transcript scroller, never a second scroller
and never an overlay on the text. The transcript keeps its native scrolling.
No new hook in `Transcript.tsx` was needed.

## Design

### Rail

- 68px column (64px at <= 1100px), full pane height, 8px top / 7px bottom
  padding, map-only. There is no legend, hint or footer in the column; the
  legend is absolutely positioned to the left of the rail.
- The track is `flex: 1`; the surface is inset 5px top/bottom and 4px
  left/right. The map surface fills the available pane height.
- No native `title`: the rail does not pop a browser tooltip over the legend.

### Message grouping

The transcript is still a flat `.entry-list`. The minimap groups its direct
children in DOM order:

- `[data-mm-role="user"]` starts one **user message block**. Its
  `.transcript-attachments .attachment-chip` children become attachment bands.
  The open assistant block is closed.
- `[data-mm-role="assistant"]` starts a new **assistant message block** every
  time, even if the previous assistant block ended with tools. Text is never
  split into lines.
- `.tool-row[data-mm-tool]`, `.task-card` and `.rollup-row` become bands. They
  attach to the open assistant text block. If there is no preceding assistant
  text, the row starts its own assistant block (the orphan rule), so no row is
  dropped.
- The parent top is the text entry top (or the first orphan band top). The
  parent bottom is the largest of the text entry bottom and every child band
  bottom.

Examples from the verified sessions:

- Tools/agents `…000000000011`: user text, two task cards, one Bash row, then an
  assistant text entry. The map is 3 blocks: user, one assistant block with
  two violet agent bands and one amber shell band, then the assistant text
  entry as a separate amber block.
- Text-only `…000000000004`: 6 blocks (3 user, 3 assistant). No tool bands, no
  neutral line rows, no gray slabs.
- Long `…000000000012`: 63 blocks and 153 child bands; a new assistant text
  entry after tools starts a new block, and rows before any assistant text
  form their own block.

### Message blocks

- User block: `rgba(115, 183, 255, 0.28)`, right-aligned, 76% of the surface.
- Assistant block: `rgba(229, 168, 75, 0.26)`, left-aligned, 92%.
- The parent fill is the text body. It has no border, no outline, no shadow
  and **no status edge**; status belongs only to child bands.
- Minimum block height is 2px, so a one-line message still reads as a block.

### Child bands

- Fill is owned by the type, at the approved 86% values:
  shell `rgba(229, 168, 75, 0.86)`, file `rgba(111, 168, 255, 0.86)`,
  search `rgba(79, 195, 200, 0.86)`, agent `rgba(179, 156, 255, 0.86)`,
  web `rgba(111, 206, 147, 0.86)`, other `rgba(139, 155, 176, 0.86)`.
- Status is only the 2px left inset edge: run `#73b7ff`, done `#59c98b`,
  fail `#f07171`, queue `#8394a8`, launched `#b39cff`.
- No child border. Left/right inset is 3px, bottom inset is 3px, and the gap
  between bands is 2px. The stack is bottom-aligned inside the parent; the
  space above is the text body, exactly as the mock's flex body + bands.
- Bands are measured from the real rows. Their heights keep their proportions
  and are compressed only when a dense block does not have room at the current
  scale. At 0.12 the 3px inset and 2px gap shrink first; containment wins.
- A tool/task/rollup with no preceding text has no text body. Its extra real
  gap appears as amber parent fill above the bottom-aligned stack.

### Attachments

- Each `.transcript-attachments .attachment-chip` is one band inside the user
  parent.
- Image: `rgba(157, 211, 255, 0.86)`; document: `rgba(111, 170, 230, 0.84)`.
- Attachment edge is the non-status light blue `#d6ecff` (2px). Attachments
  never receive a run/done/fail/queue/launched status.
- The user block's text body stays above the attachment stack. The production
  session has its two chips side by side in one 44px strip; in the map they
  become two stacked bands inside that strip, so each keeps a readable height
  and the parent keeps its body. On `…000000000004` at 1440 the block is 47.28px:
  23.91px body, document 9.19px, 2px gap, image 9.19px, 3px bottom inset. At
  800 the block is 40.94px: 20.69px body, 7.61px + 7.61px bands.

### Window / full geometry

- Map scale is `0.12` when `content * 0.12 > usable track surface`; otherwise
  the map is scaled to exactly fill the track (`usable / content`).
- Window mode slides `.session-minimap-page` with `scrollTop` and clips it to
  the surface. The viewport overlay height is `viewport * scale` (minimum
  20px, clamped inside the surface) and its top is
  `scrollTop * scale - windowTop`.
- A 2px right-edge marker shows the window slice within the scaled document.
- The viewport overlay is a plain bordered fill: 1px accent border, 2px radius,
  `rgba(115, 183, 255, 0.16)` fill (0.22 hover, 0.27 dragging) and a
  grab/grabbing cursor. It has **no center handle** - no bar, grip or dot at
  its midpoint. The whole rectangle is the drag target.
- Click on the map jumps to that content position; clicking the overlay starts
  a drag. The overlay is draggable; wheel over the rail scrolls the transcript
  (Ctrl/Meta/horizontal gestures are left to the browser). The minimap is
  **mouse-only by request**: it is not in the tab order and binds no keys. The
  transcript and its main scrollbar remain the keyboard path.

### Measurement and dynamic layout

`readMetrics()` reads `getBoundingClientRect()` for every top-level entry and
every attachment chip, converts to content space with the same scroller origin
(`rect.top - scrollerRect.top + scrollTop`), and groups the result. No text
line boxes, `Range.getClientRects`, markdown child walk or fragment cap remain.

A `ResizeObserver` watches the scroller, track, transcript, entry list, every
top-level block, every `.task-body` and every attachment chip. A
`MutationObserver` watches the transcript subtree for child insertions and
`class` / `style` / `aria-expanded` / `data-mm-status` changes. New task bodies
and attachments are observed on the next measurement pass. Branch expansion,
tool-result expansion, live streaming and reflow therefore update the map
without model-only heights.

The first changed measurement after a disclosure click is visible on the next
animation frame: task expand changed content 952 -> 1066 on frame 2 at 1440
(999 -> 1112 at 800), and collapse restored the original value on frame 2. A
clamped tool result in the long session changed 26078 -> 26402 on frame 1 and
restored on frame 1. Scroll never remeasures; it only moves the window and
overlay.

### Legend

- Absolutely positioned to the left of the rail, top-aligned to the track,
  176px wide (164px at <= 1100px), never over the map.
- 9.5px labels, 8.5px section titles/footer, two-column grid.
- Three sections: **message fill** (user, asst, attach), **type - band**
  (shell, file, search, agent, web, other), **status - 2px edge** (run, done,
  fail, queue, launched).
- Shown by `.session-minimap:hover` only; hidden when the pointer leaves. The
  keyboard focus-reveal rule is gone with the keyboard binding.
- `pointer-events: none` - not a pointer trap. The panel is absolute, so
  showing it does not shift the pane, track or scroll area.
- `prefers-reduced-motion: reduce` disables the entrance transition.

## Verification

### Harness

`%TEMP%\opencode\minimap-amber\verify.js` opens the live app, runs 352
assertions at 1440x900 and 800x900, and writes `verify-report.json`,
`verify-summary.txt`, `measure.json` and the screenshots below. Run with:

```powershell
node "$env:TEMP\opencode\minimap-amber\verify.js"
```

Sessions:

- text-only: `f0e1d2c3-0000-4000-8000-000000000004` ("hello", 6 blocks, no tools,
  two attachments and a code block).
- tool-rich: `f0e1d2c3-0000-4000-8000-000000000011` ("Start two helpers for...",
  2 task cards, one shell row, assistant text).
- window-mode: `f0e1d2c3-0000-4000-8000-000000000012` (long session, 63 blocks,
  153 bands).

### Measurements

| session | viewport | mode | content | track | viewport | usable | scale | messages | bands | overlay |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| text | 1440 | full | 1069 | 578 | 595 | 568 | 0.5313 | 6 | 2 | 316 |
| text | 800 | full | 1139 | 534 | 551 | 524 | 0.4601 | 6 | 2 | 253 |
| tools | 1440 | full | 952 | 578 | 595 | 568 | 0.5966 | 3 | 3 | 355 |
| tools | 800 | full | 999 | 534 | 551 | 524 | 0.5245 | 3 | 3 | 289 |
| long | 1440 | window | 26078 | 578 | 595 | 568 | 0.1200 | 63 | 153 | 71 |
| long | 800 | window | 27377 | 534 | 551 | 524 | 0.1200 | 63 | 153 | 66 |

Rail/pane: 68px / 594.7px at 1440, 64px / 550.7px at 800. Track 579.7px /
535.7px. Surface 46px wide, 567.7px / 523.7px tall. Legend 176px / 164px wide
and 238.4px tall, top-aligned to the track, 8px left of it (6px at 800).

Block and band details at 1440:

- Tools assistant orphan block: 363.34px tall, 23.13px body, then agent
  164.36px, 2px gap, agent 117.23px, 2px gap, shell 51.59px, 3px bottom inset.
  At 800: 319.42px, 19.48px body, 144.5 / 103.06 / 45.36px bands.
- Text attachment block: 47.28px, 23.91px body, document 9.19px, 2px gap,
  image 9.19px, 3px bottom inset. At 800: 40.94px, 20.69px body, 7.61px bands.
- Long window: map 3129px / 3285px, window 568px / 524px, overlay 71px / 66px,
  largest block 14 bands / 163.86px, min band 4.73px, max band 17.2px.
- Full mode fills the usable height exactly (568px / 524px). Window mode uses
  the fixed 0.12 scale.

### Results

- 352/352 assertions pass across the three sessions at both widths.
- Grouping: text 3 user + 3 assistant; tools 1 user + 2 assistant with 3 bands;
  long 63 blocks and 153 bands. The harness independently rebuilds the groups
  from `.entry-list` and checks role order, per-block band counts, total bands
  and the message/band DOM hooks. No child row is dropped.
- No `.session-minimap-text-row`, `.session-minimap-turn` or
  `.session-minimap-row` remains. The map contains only message blocks and
  child bands.
- Exact palette verified with an off-screen synthetic probe for all eight band
  fills, both parent fills, all five status edges and the attachment edge.
- Parent blocks have no border, no outline and no status edge. Child bands
  have no border; every band has a 2px inset status edge (or the light blue
  attachment edge) and 3px left/right inset. Hand-back bands are the exception:
  full width, no status edge (see "Hand-back band" at the end). Every band is contained in its
  parent; the last band ends at the 3px bottom inset; gaps measure 2px.
- Role widths: user 76% right-aligned, assistant 92% left-aligned, at both
  widths.
- Click at 70%, drag and wheel all change `scrollTop` at both widths on all
  three sessions (keyboard keys were also verified before the mouse-only
  pass). The overlay follows scroll and stays inside the surface.
- Hover and keyboard focus show the legend; pointer leave and blur hide it.
  (Keyboard reveal was removed in the mouse-only pass.) The legend is left of
  the rail, top-aligned, 9.5px, 0 overflow, and `elementFromPoint` at its
  center returns the transcript underneath.
- Branch expand/collapse remeasures within 2 frames; tool-result
  expand/collapse remeasures within 1-2 frames. Scroll is preserved on the
  branch toggle.
- 0 console errors, 0 page errors, 0 document or transcript horizontal
  overflow at both widths. `npm run build` (`tsc --noEmit && vite build`)
  passes.

### Screenshots

In `%TEMP%\opencode\minimap-amber\`:

- `tools-track-1440.png`, `tools-track-800.png`
- `tools-rail-1440.png`, `tools-rail-800.png`
- `tools-page-1440.png`, `tools-page-800.png`
- `text-track-1440.png`, `text-track-800.png`
- `text-rail-1440.png`, `text-rail-800.png`
- `text-page-1440.png`, `text-page-800.png`
- `text-attachments-1440.png`, `text-attachments-800.png`
- `long-track-1440.png`, `long-track-800.png`
- `long-rail-1440.png`, `long-rail-800.png`
- `long-page-1440.png`, `long-page-800.png`
- `long-scrolled-1440.png`, `long-scrolled-800.png`
- `legend-hover-{tools,text,long}-{1440,800}.png`
- matching `*-track-final-{1440,800}.png` after the interaction sweep

## Limitations / test notes

- The map is a message overview, not a line-level screenshot. Child bands are
  bottom-stacked in a child region that starts where the first attachment/tool
  starts; they do not keep their exact vertical offsets inside a message. This
  is the approved mock's body + band structure and is what keeps the parent
  fill readable as text.
- Side-by-side attachment chips become stacked bands inside the measured
  attachment strip. Their map heights are compressed to fit that strip; the
  user body above stays visible. A single attachment keeps its full measured
  strip height.
- At the 0.12 window scale a block with many tools can run out of room. The
  3px inset and 2px gap shrink first, then band heights compress. The smallest
  observed band in the long session is 4.73px; containment is never violated.
- An orphan assistant block (tools with no preceding text) has no text body,
  so any real gap between its rows appears as amber parent fill above the
  bottom-aligned stack.
- Nested branch text inside an expanded `.task-body` is represented by the
  parent task card band, not as separate message blocks. This matches the
  previous scope: the outer map shows the top-level transcript.
- The long session is live/streaming; its content and positions can shift
  between runs. The values above are the final verified run.
- At 800x900 the app's responsive layout keeps the sessions drawer and crew
  rail open by default; together they leave the transcript pane a few pixels
  tall. The 800 checks close both (the intended compact layout) so the
  transcript and rail get their real 550.7px pane. This is existing app
  chrome.
- No commit was made. No other production files were changed by this work.

## Scroll performance pass

Status: implemented and verified locally on the standalone build at
`http://127.0.0.1:4173/` against the long session
`f0e1d2c3-0000-4000-8000-000000000013` ("Orchard harvest planning",
8,486 events, 357 message blocks / 299 bands, 112–116k px of content; the
transcript grew from 574 to 698 rows while a concurrent turn-footer slice
landed, which does not change the minimap block/band counts). Uncommitted by
request. `npm run build` passes.

### Architecture

Before this pass, `scrollTop` was React state. Every native scroll, wheel event
and pointermove committed the whole component, re-running `messages.map` and
`layoutBands` for all 357 blocks / 299 bands, and re-diffing the page, overlay,
window rail, slider and legend.

Now:

- `MinimapPage` is a `React.memo` component that receives only `messages`,
  `scale`, `mapHeight`, `wide` and `pageRef`. It is the only place that maps
  messages and calls `layoutBands`; both are additionally memoized on
  `messages`/`scale`. It never receives `scrollTop` or `windowTop`, so a scroll
  cannot re-render the message/band tree. The page height is the only
  React-managed style on it.
- `scrollTop` is no longer state. It lives in `scrollTopRef`; `metrics` and
  `dragging` remain the only state.
- `syncViewport(scrollTop)` is the single scroll path. It writes, imperatively:
  the page's `translateY(-windowTop)`, the overlay's `top`/`height`, the window
  rail's `top`/`height` percentages and the hover legend's foot text. Values
  are only written when changed.
- Native scroll, wheel and pointermove are rAF-coalesced: one pending frame
  reads the scroller's latest `scrollTop` and calls `syncViewport` once.
  Click applies immediately and then syncs. Drag math, pointer capture,
  click-to-jump and overlay geometry are unchanged.
- Geometry is computed once per metrics change (`useMemo`) and mirrored into
  `geometryRef` in a layout effect, so pointer handlers and the frame callback
  read current numbers without stale closures.
- `layoutBands` now runs only when measurements or `scale` change. Scrolling
  re-renders nothing: during a drag the only React commits are the `dragging`
  true/false class flips, and the memoized page is skipped.
- The body-wide `user-select` drag lock is applied only once the captured
  pointer leaves the rail. The rail is already `user-select: none`; toggling
  the body class on every press caused two ~10,900-element style recalcs
  (~80–100ms each) at press/release. Selection checks with and without the lock
  are empty, and an out-of-rail drag still locks the body until release.

### Measured result

Method: Playwright Chromium 1255 headless, production build, 1440x900 and
800x900. A 1-second drag (60 CDP pointer moves across the rail) and a 50-event
wheel burst, with rAF frame deltas, `PerformanceObserver('longtask')`, CDP
`Performance.getMetrics`, and a React DevTools hook counting root commits.
Before and after were built from the same app sources (only
`SessionMinimap.tsx` differs), so content, message and band counts match.

| run | drag frames | median gap | max gap | >20ms | long tasks | commits | script | style |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1440 before | 77 | 16.7 | 100.0 | 3 | 2 (96ms) | 56 | 119ms | 177ms |
| 1440 after | 76 | 16.7 | 16.9 | 0 | 0 | 2 | 31ms | 17ms |
| 800 before | 78 | 16.7 | 83.3 | 7 | 2 (89ms) | 59 | 157ms | 152ms |
| 800 after | 76 | 16.7 | 16.9 | 0 | 0 | 2 | 33ms | 16ms |

Wheel burst (50 events):

| run | frames | median gap | max gap | >20ms | long tasks | commits | script |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1440 before | 114 | 16.7 | 17.0 | 0 | 0 | 50 | 108ms |
| 1440 after | 114 | 16.7 | 16.9 | 0 | 0 | 0 | 19ms |
| 800 before | 114 | 16.7 | 17.0 | 0 | 0 | 50 | 102ms |
| 800 after | 114 | 16.7 | 16.9 | 0 | 0 | 0 | 18ms |

The two remaining before long tasks were the press/release body-class style
recalcs, not scroll work. After the conditional lock they are gone for an
in-rail drag. The after trace shows per-frame style recalculation touching 3
elements (page, overlay, rail); React commits drop from one per
pointermove/wheel event to two per drag and zero per wheel.

### Verification

`%TEMP%\opencode\minimap-perf\verify.js` runs 593 assertions against the final
build at 1440 and 800 and writes `verify-report.json`. 593/593 pass, 0 console
or page errors, 0 document or transcript overflow.

Covered:

- Initial window-mode geometry: page height/transform, overlay top/height,
  window rail top/height/percent, aria readout and legend foot all agree with
  `scrollTop`, map/window/scale.
- Wheel burst over the rail, click at 70% of the track, overlay drag across the
  rail, Home/End/PageUp/PageDown/ArrowDown, and native scrollbar scroll: scroll
  moves, and page, overlay, rail, aria and legend stay in sync.
- Drag affordance: `is-dragging` while held, cleared on release; no text
  selection; body selection lock stays off for an in-rail drag.
- Window mode and full mode (text-only `f0e1d2c3-0000-4000-8000-000000000004`:
  page fills the track, no window rail, transform is 0).
- Hover legend: opens on hover, sits left of the rail, foot updates when the
  slider scrolls, closes on leave.
- Wide minimap: 132px rail with visible inline labels at 1440; 64px rail with
  labels hidden at 800; geometry still tracks.
- Reflow: resizing 1440 -> 1320 and 800 -> 680 remeasures track/map/scale and
  re-syncs the viewport; resizing back restores it.

Screenshots and reports are in `%TEMP%\opencode\minimap-perf\`:
`long-{1440,800}-{initial,track,rail,click70,legend-hover,scrolled}.png`,
`wide-1440.png`, `wide-track-1440.png`, `wide-track-2x-top.png`, `wide-800.png`,
`full-text-{1440,track-1440,end-1440}.png`, the `perf-*.json` runs and
`verify-report.json`.

### Files

- `app/src/components/SessionMinimap.tsx` - architecture change.
- `app/src/components/session-minimap.css` - unchanged; the existing
  `will-change: transform` page and drag-active rule are reused.
- `MINIMAP-NOTES.md` - this section.

No commit was made. `SessionView.tsx`, `Transcript.tsx`, `model.ts` and
`turn-footer.css` had concurrent edits from another slice during verification;
they were not touched here, and before/after perf runs used the same copies of
them.

## Mouse-only pass

Status: implemented and verified locally on the standalone build at
`http://127.0.0.1:4173/`. Uncommitted by request. `npm run build` passes.

By request the minimap is now **mouse-only**. It is not keyboard-focusable and
does not keep a selected or focused state after a click. The main transcript
already provides keyboard scrolling, so no keyboard path is lost.

### Behaviour

- The track is `role="presentation"` + `aria-hidden="true"`: a visual duplicate
  of the transcript, not a second control. It has no `tabIndex`, no
  `role="slider"`, no `aria-valuemin` / `aria-valuemax` / `aria-valuenow` /
  `aria-valuetext`, no label and no live aria updates.
- The hover legend is `aria-hidden="true"` and has no tooltip role or id: it is
  a hover-only visual key, shown by `.session-minimap:hover`. Its content,
  width, position and foot text are unchanged.
- `pointerdown` no longer calls `track.focus()`, so a click does not move focus
  to the rail or leave a focus ring. The rail holds no React focus state.
- Removed with the keyboard path: `handleKeyDown` (arrows / PageUp / PageDown /
  Home / End), the keyboard-only `scrollTo` helper and the
  `.session-minimap-track:focus-visible` outline rule.
- Unchanged and still working: click-to-jump, overlay drag, wheel forwarding,
  pointer capture, drag lock, `is-dragging`, overlay/window/legend-foot sync,
  hover legend, wide labels and message/band drawing.

### Verification

Harness: `%TEMP%\opencode\minimap-nofocus\verify.js` (Playwright Chromium,
production build). Runs at 1440x900 and 800x900 on the tool-rich session
`f0e1d2c3-0000-4000-8000-000000000011` and the long window-mode session
`f0e1d2c3-0000-4000-8000-000000000012`.

Checked at both widths (176 assertions, 176 pass):

- `document.activeElement` before and after a track click is not the track;
  the track's computed `outline` is none and it never matches `:focus-visible`.
  `track.focus()` is also a no-op, and no descendant of `.session-minimap` is
  focusable (no tabindex, button, link, input, textarea, select or
  contenteditable).
- Tab traversal over the whole page never lands on `.session-minimap-track`
  (the track has no `tabIndex` and is not focusable).
- Arrow/Page/Home/End keys sent to the track change neither `scrollTop` nor
  the map; the track stays presentational and hidden from the accessibility
  tree.
- Click at 70%, overlay drag and wheel each change the transcript `scrollTop`,
  and the page transform, overlay top/height, window rail and legend foot stay
  in sync.
- Hovering the rail reveals the legend (opacity 1, visible); leaving hides it.
- No `role="slider"` / `aria-value*` anywhere in the minimap markup.
- 0 console errors, 0 page errors, 0 document/transcript horizontal overflow.

Screenshots: `%TEMP%\opencode\minimap-nofocus\` -
`no-focus-{1440,800}.png` (after click, no ring), `hover-legend-{1440,800}.png`,
`after-wheel-{1440,800}.png`, `track-{1440,800}.png`.

### Files

- `app/src/components/SessionMinimap.tsx` - removed keyboard, slider role and
  aria attributes, focus-on-pointerdown and the unused aria geometry field.
- `app/src/components/session-minimap.css` - removed the track focus outline
  and the focus-reveal legend selector.
- `app/README.md` - one scenario-table cell updated from "keyboard; legend on
  hover/focus" to mouse-only wording.
- `MINIMAP-NOTES.md` - this section plus the earlier current-behaviour lines.

No commit was made. The transcript, main scrollbar, legend content, wide labels
and message-block drawing were not changed.


## Hand-back band (W5.3, `b2b8b25`)

- A subagent's report (a hand-back) is a full-width band in the agent colour. In the
  main session it sits inside its task's band; in a subagent pane it is its own row.
  Both panes use one measurement (`app/src/components/minimap/measure-handback.ts`).
- Its height comes from the `Handback` element. A closed report is only its head; a
  hidden one has no box and is skipped. The floor is 2px (`HANDBACK_MIN`,
  `minimap/layout.ts`).
- It has a dark 1px hairline (`--mm-hand-back-frame`) and no status edge.
- A band's gap hole stops at the top of a hand-back under it and starts again at
  its bottom (`cutSpans` in `layout.ts`), so the gap never cuts the report.
- Hover card: label, start and line count. Legend: a `hand-back` row. Hooks on
  `Handback`: `data-mm-kind="handback"`, `data-mm-label`, `data-mm-lines`,
  `data-mm-excerpt`. Mouse only; the hover card does not change the layout.
- Decision 84: the edges of running and launched bands stay as they are on `main`.
  A darker edge reaches 3:1 against the violet but fades against the dark gap `main`
  has between edge and fill, and no longer matches the legend.
- The CSS is split into `session-minimap.css` (rail and bands),
  `session-minimap-hover.css` (hover surfaces) and `session-minimap-index.css` (turn
  lane), as the commit message names them.
