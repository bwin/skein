<!-- report: {"title":"App wireframe family","blurb":"Four literal 1600×1000 maps of the live shell: the default skeleton main session, the components-only strict main session, the selected-subagent branch, and the new draft page. Solid boxes are real React components, dashed nx-noun regions label repeated content, and each state has its own component-only tree.","tags":["wireframe","components","hierarchy","reference","diagram","skeleton","branch","draft"]} -->

# App wireframe family

Companion diagrams:

- [`app-wireframe.svg`](./app-wireframe.svg) — **default** main live session, skeleton content.
- [`app-wireframe-strict.svg`](./app-wireframe-strict.svg) — **components only** alternate for the main live session.
- [`app-wireframe-branch.svg`](./app-wireframe-branch.svg) — selected-subagent branch, skeleton content.
- [`app-wireframe-draft.svg`](./app-wireframe-draft.svg) — new draft message page, skeleton content.
- [`wireframes.html`](./wireframes.html) — local visual index with all four previews.

## Default and alternate

Skeleton content is the default for new wireframes. The primary main-session diagram is `app-wireframe.svg`, which pairs the component boxes with neutral grey placeholders for visible content. `app-wireframe-strict.svg` is the explicit components-only alternate: same boxes, labels and tree, no content shapes. The branch and draft diagrams are skeleton-content states; they have no strict duplicates.

All four use the same canvas: 1600×1000, app frame 1204×804 at x=70, side legend 286×804 at x=1294. The default main and strict alternate share the same 21-component tree. Branch and draft each have their own component-only tree; do not copy the main tree into them.

## What this is

A literal component map for the live desktop shell. It is not a UI mock, not a pixel-accurate spec and not a design study.

- Every **solid** box is a real React component in that state. There are no example messages, session titles, metrics, queue rows, attachment chips or decorative labels. Skeleton shapes are not components and carry no text.
- A component box carries the component name when the name fits. A box too small for the full name carries a short uppercase-initial label, and that state's side tree maps the badge back to the exact component name. A number appears only when two different components would share both the same initials and the same box color in one wireframe.
- Dashed neutral regions labeled `nx session`, `nx agent`, `nx prompt` and `nx attachment` are **loop annotations**, not components. They mark visible lists that repeat rows or chips. The lowercase noun names the repeated content, not a component and not a count.
- The side tree lists only the components visible in that state, one row per component type, root first, children indented, with the same colors and badges as the boxes. It has no loop rows. One legend key explains the dashed style.
- Inline markup and CSS-only wrappers are left as empty space. They are not component boxes and they are not labeled.

## Main live session

### View represented

The main live session with both sidebars expanded and an expanded composer. `QueuePanel` and `AttachmentStrip` are drawn as component slots even though they only mount when the queue or attachments exist. No queue rows, attachment chips, header stats, session rows, crew cards or composer model chip are drawn in the strict version; the default skeleton version shows neutral placeholders for them.

The composer action row is drawn in its real order: `ContextStatus` (18×18) and `EffortControl` in the left group, with the attach button and model chip left as empty inline space between `ContextStatus` and `EffortControl`; then a flexible spacer; then `DictationControl`, whose nested `MicButton` sits at its right edge, immediately left of `SplitButton`, the rightmost control.

Four dashed loop annotations mark the visible lists that loop: the session list inside `SessionSidebar` (`nx session`), the crew list inside `CrewRail` (`nx agent`), the queue list inside `QueuePanel` (`nx prompt`) and the attachment list inside `AttachmentStrip` (`nx attachment`). `SessionDot` and `StatusDot` remain solid component boxes inside their dashed regions.

Out of scope for the main view: the draft view, home/loading/error states, the branch view, open menus and popovers, settings, permissions, and the Settings-only `ModelSelect`. The branch-only `ContextRing` and `Handback` are covered in the branch section.

### Component tree

```text
App
├─ AppTitlebar
├─ SessionSidebar
│  └─ SessionDot
├─ PaneResizer
└─ SessionView
   ├─ HeaderAgentSelect
   ├─ SidebarToggle
   ├─ Transcript
   ├─ SessionMinimap
   ├─ CrewRail
   │  └─ StatusDot
   └─ ComposerDock
      └─ Composer
         ├─ QueuePanel
         ├─ AttachmentStrip
         ├─ ContextStatus
         ├─ EffortControl
         ├─ DictationControl
         │  └─ MicButton
         └─ SplitButton
```

The tree has 21 rows, one per component type. The map has 23 solid component boxes because `SidebarToggle` and `PaneResizer` each appear twice; both instances of each share one row. The four dashed loop annotations have no tree rows.

### Loop annotations

| Component that loops | Dashed region | Map span (x / y / w / h) | Content label | Nested component kept solid |
|---|---|---|---|---|
| `SessionSidebar` | Session list viewport | 88 / 276 / 272 / 588 | `nx session` | `SessionDot` (one representative box) |
| `CrewRail` | Repeated agent list below the one-off main card | 1040 / 400 / 216 / 484 | `nx agent` | `StatusDot` |
| `QueuePanel` | Queued-message list area | 486 / 743 / 520 / 22 | `nx prompt` | none |
| `AttachmentStrip` | Attachment list area | 510 / 781 / 496 / 18 | `nx attachment` | none |

The spans are mapped from the live app at 1200×750. The live session rail is 300×706: its head ends at y=91, its filter at y=136, and its session-list viewport runs from y=136 to y=720 above the 30 px footer. The map's rail is 710 px tall from y=184, so the dashed session region starts at y=276 and ends at y=864, leaving the footer strip clear. The crew rail is 300×666: its head ends at y=129 and the one-off main card ends at y=218.75. Scaled to the map's 620 px crew rail from y=274, the repeated agent region starts at y≈400 and runs to y=884. The 1600×1000 run was measured too, but its taller rail mainly lengthens the list viewport while the fixed-height header, filter and footer keep their pixel heights.

Each dashed region carries exactly one lowercase content label. The label describes the repeated content: session rows, agent cards, queued prompts or attachment chips. It is not a component name and it is not a count. Do not put a component name inside a dashed region, do not add a tree row for a loop, and do not use a generic repeat marker.

### Main measurements

- `ContextStatus` is an 18×18 control at x=396, y=842 with the `CS` badge. The live expanded composer at 1200×750 measured `.context-status` at 18×18; the compact variant is also 18×18. The gap from x=414 to `EffortControl` at x=530 is the undrawn inline attach button (24×24) and model chip.
- Composer action row: `ContextStatus` 396–414, `EffortControl` 530–646, flexible spacer, `DictationControl` 806–954 with `MicButton` 922–946, `SplitButton` 960–1014. `SplitButton` ends 8 px inside the composer right edge at x=1022.
- Both `PaneResizer` instances: x=370, y=184, 10×710 at the sidebar edge and x=1030, y=274, 10×620 at the crew edge. Both show `PR` and share one tree row.
- Both `SidebarToggle` boxes sit on one header row: x=390 and x=1228, both y=216, 22×22.
- `SessionMinimap` is 32×386 at x=990, y=278. `CrewRail` is 236×620 at x=1030, y=274. `StatusDot` is 16×16 at x=1046, y=464.

### Skeleton content

The default main SVG adds neutral grey shapes for the titlebar chrome, sidebar filter and session rows, header title and stats, transcript role lines/text/tool rows, crew main and agent cards, queue/attachment rows, composer prompt and inline action chips. Skeleton shapes are decorative; they carry no text, no animation and no component rows.

## Subagent branch

### Route and state

The branch is a live session with a subagent selected (`selectedTask`). The main pane is hidden (`showingSubagent`), the branch pane (`session-view-pane is-branch`) is visible, and the crew rail is open. `BranchHeader` is a local composition in `SessionView.tsx`, not a separate exported component; its real children are `ContextRing`, `HeaderAgentSelect` and `SidebarToggle`. The branch leading area renders the task prompt as a text entry and `Handback` when the selected task has a summary. The branch pane has no composer.

### Component subset

The branch has **15 boxes for 14 real components**:

```text
App
├─ AppTitlebar
├─ SessionSidebar
│  └─ SessionDot
├─ PaneResizer
└─ SessionView
   ├─ ContextRing
   ├─ HeaderAgentSelect
   ├─ SidebarToggle
   ├─ Transcript
   │  └─ Handback
   ├─ SessionMinimap
   └─ CrewRail
      └─ StatusDot
```

Absent from the branch: `ComposerDock`, `Composer`, `QueuePanel`, `AttachmentStrip`, `ContextStatus`, `EffortControl`, `DictationControl`, `MicButton`, `SplitButton`, `DraftEmpty` and `SessionMinimapWaiting`. The hidden main pane still exists in the DOM, but it is not visible in this state, so it is not drawn. The branch header has no left rail toggle; only the right crew toggle is present. `PaneResizer` still appears twice (sidebar edge and crew edge) and shares one row.

### Branch layout and measurements

The live branch at 1200×750 measured a 62 px branch header (24 px band + 17 px sub-line), `ContextRing` 24×24 at x=316, `HeaderAgentSelect` 182.7×22 at x=648.95, and the crew `SidebarToggle` 22×22 at x=1103.66. The branch pane was 600×644 with a 532 px transcript and a 68 px minimap; the crew rail was 300×644. `Handback` was a collapsed 480×22 bar at y=210.

The map uses: `ContextRing` 24×24 at 390,214 (`CR`), `HeaderAgentSelect` 182×28 at 600,214, `SidebarToggle` 22×22 at 1228,216 (`ST`), `Transcript` 388,300 594×584, `Handback` 402,410 540×44 (a collapsed hand-back header with a skeleton count/body hint, enlarged for the label), `SessionMinimap` 990,300 32×584 (`SM`), `CrewRail` 1030,300 236×594, crew `PaneResizer` 1030,300 10×594 (`PR`), and `StatusDot` 1046,470 (`SD`). The selected agent card is the darker outlined skeleton card at 1044,500 208×110.

Branch loops:

| Component that loops | Map span (x / y / w / h) | Content label |
|---|---|---|
| `SessionSidebar` | 88 / 276 / 272 / 588 | `nx session` |
| `CrewRail` | 1040 / 420 / 216 / 464 | `nx agent` |

The branch tree has 6 badge rows: `SessionDot` `SD`, `PaneResizer` `PR`, `ContextRing` `CR`, `SidebarToggle` `ST`, `SessionMinimap` `SM` and `StatusDot` `SD`. `ContextRing` and `CrewRail` both start with CR; they use different colors (`ContextRing` green, `CrewRail` purple), and `CrewRail` keeps its full name, so no number is needed. `SessionDot` and `StatusDot` share `SD` on different fills/strokes.

### Branch skeleton content

The branch skeleton shows the back/title line and five stat groups, the branch breadcrumb/status/model/effort sub-line, the task prompt as a user block, a solid `Handback` box, branch text and tool rows, a pinned-failure outline, turn-footer bars, the crew main card, the selected agent card with a darker outline, and the other agent cards. The minimap rail has neutral bands. There is no composer skeleton because there is no branch composer.

## New draft page

### Route and state

The draft is the root route (`/`) with an open draft. `DraftView` is the route wrapper: it creates the synthetic session and renders the shared `SessionView` in draft mode. `DraftView` adds no DOM region of its own, so it is not a separate box; the visible shell is `SessionView`. `DraftEmpty` replaces the transcript and `SessionMinimapWaiting` reserves the map rail. The crew rail is crew-closed and absent.

### Component subset

The draft has **16 boxes for 16 real components**:

```text
App
├─ AppTitlebar
├─ SessionSidebar
│  └─ SessionDot
├─ PaneResizer
└─ SessionView
   ├─ SidebarToggle
   ├─ DraftEmpty
   ├─ SessionMinimapWaiting
   └─ ComposerDock
      └─ Composer
         ├─ ContextStatus
         ├─ EffortControl
         ├─ DictationControl
         │  └─ MicButton
         └─ SplitButton
```

Absent from the draft: `CrewRail`, `StatusDot`, the crew-edge `PaneResizer`, `HeaderAgentSelect`, `Transcript`, `SessionMinimap`, `Handback`, `ContextRing`, `QueuePanel` and `AttachmentStrip`. The empty draft renders neither queue nor attachments. Only the left rail `SidebarToggle` is present; the header's right control is the inline discard button, not a toggle. There is one `PaneResizer`.

### Draft layout and measurements

The live draft at 1200×750 measured a 40 px header, the left rail toggle 22×22 at x=316, a 900×666 draft pane, an 832 px draft main column, a 68 px waiting minimap, an 832×66 cwd bar, an 832×600 draft-empty area, and a 560×144 copy block at x=436. The composer dock was 816×57 and the card was 760×44 in its compact rest state; focusing the prompt expands it.

The map shows the expanded composer: `DraftEmpty` 388,278 594×386, `SessionMinimapWaiting` 990,278 32×386 (`SM`), `ComposerDock` 380,676 650×218, `Composer` 388,708 634×178, and the same action row as the main map: `ContextStatus` 396,842 18×18 (`CS`), the inline attach/model gap, `EffortControl` 530–646, the spacer, `DictationControl` 806–954 with `MicButton` 922–946 (`MB`), and `SplitButton` 960–1014 (`SB`). The draft sidebar adds a one-off draft-row skeleton above the repeated session list; the `nx session` loop starts at 312 and ends at 864.

Draft loop:

| Component that loops | Map span (x / y / w / h) | Content label |
|---|---|---|
| `SessionSidebar` | 88 / 312 / 272 / 552 | `nx session` |

The draft tree has 7 badge rows: `SessionDot` `SD`, `PaneResizer` `PR`, `SidebarToggle` `ST`, `SessionMinimapWaiting` `SM`, `ContextStatus` `CS`, `MicButton` `MB` and `SplitButton` `SB`. `SessionMinimapWaiting` uses `SM` but is a different component from the main/branch `SessionMinimap`; the name is always spelled out in the legend, and the two never share a tree.

### Draft skeleton content

The draft skeleton shows the header title/stats and inline discard pill, the sidebar filter and draft row plus repeated session rows, the `DraftEmpty` working-directory bar, a neutral spool mark, empty-copy bars and three numbered-step placeholders, the waiting-minimap bands, the expanded composer prompt, and the inline attach/model chips. No real titles, prompts, step copy or waiting label are drawn.

## Short labels

A box uses the component's full name whenever that name fits at a readable size (about 11 px or larger) without clipping. A box too small for that uses a short label instead of shrinking the type or spilling outside the box. Names that already fit stay spelled out.

| Component | Short label | Boxes by state | Why short |
|---|---|---|---|
| `SessionDot` | `SD` | main 1, branch 1, draft 1 | 18×18 dot inside the session-list loop |
| `PaneResizer` | `PR` | main 2, branch 2, draft 1 | 10 px edge strips at the rail boundaries, letters stacked |
| `SidebarToggle` | `ST` | main 2, branch 1, draft 1 | 22×22 rail and crew toggles |
| `SessionMinimap` | `SM` | main 1, branch 1 | 32 px-wide minimap rail |
| `StatusDot` | `SD` | main 1, branch 1 | 16×16 dot inside the crew-list loop |
| `ContextStatus` | `CS` | main 1, draft 1 | 18×18 context ring in the composer action row |
| `ContextRing` | `CR` | branch 1 | 24×24 branch header ring |
| `SessionMinimapWaiting` | `SM` | draft 1 | 32 px-wide reserved waiting rail |
| `MicButton` | `MB` | main 1, draft 1 | 24×24 mic nested inside `DictationControl` |
| `SplitButton` | `SB` | main 1, draft 1 | 54×26 send/split control |

`Handback` and `DraftEmpty` fit their full names and carry no badge.

Counts per state:

- Main/default and strict: 23 boxes, 21 components, 21 tree rows; 10 short-labeled boxes, 8 short-labeled components, 7 distinct strings (`SD`, `PR`, `ST`, `SM`, `CS`, `MB`, `SB`), 8 badge rows.
- Branch: 15 boxes, 14 components, 14 tree rows; 7 short-labeled boxes, 6 short-labeled components, 5 distinct strings (`SD`, `PR`, `CR`, `ST`, `SM`), 6 badge rows.
- Draft: 16 boxes, 16 components, 16 tree rows; 7 short-labeled boxes, 7 short-labeled components, 7 distinct strings (`SD`, `PR`, `ST`, `SM`, `CS`, `MB`, `SB`), 7 badge rows.

### How initials are chosen

1. Use the full component name when it fits.
2. Otherwise take the uppercase characters of the name in order, at most two. `HeaderAgentSelect` becomes `HA`, `SessionSidebar` becomes `SS`, `SessionMinimap` becomes `SM`, `MicButton` becomes `MB`.
3. One uppercase letter is a valid short label: `Transcript` becomes `T`, `App` becomes `A`, `Composer` becomes `C`.
4. Guard for a name with no uppercase letters: uppercase its first two letters. Every current component is PascalCase, so no current box needs the guard.
5. Use the same initials on a different color freely. `SessionDot` and `StatusDot` both use `SD`; their fills and strokes differ. `ContextRing` (`CR`) and `CrewRail` (`CR`) use different colors, and `CrewRail` keeps its full name. Same initials with different colors is not a conflict.
6. Repeated instances of the same component are not a conflict either: both `PaneResizer` boxes use `PR` with one color and one tree row, and both main `SidebarToggle` boxes use `ST` with one color and one tree row.

### Numbered fallback

A number is used only when a **different** component would otherwise reuse the same short label **and** the same box color in one wireframe. In that case the later component takes a number in a badge of its own color, and the legend row shows the number instead of initials. Reuse that component's earlier number from this map where one exists; otherwise use its tree position. There is no such collision in any of the four current states, so there are zero numbered boxes.

## Legend mapping

Every short-labeled box has a matching badge in that state's side tree. The badge sits in the same colored slot before the full name and repeats the box initials (or collision number) in the component's color. The row still spells out the exact component name, so the badge is a second identifier, never a replacement for the name. There is one row per component; repeated instances share the row. The main tree has 21 rows and 8 badge rows, the branch tree 14 rows and 6 badge rows, and the draft tree 16 rows and 7 badge rows.

The dashed key is neutral and separate from the component rows. It reads `dashed = repeated content`; it does not carry a repeat count and it is not a component row.

## Skeleton content rules

Skeleton content is the default for new wireframes. The strict main is the only components-only SVG.

- Skeleton shapes are decorative. They carry no text, no animation and no component name, and they add no tree rows.
- Every skeleton shape stays inside an existing component box or dashed loop and clear of every component label, badge and loop label.
- The colored component boxes and their labels remain authoritative. The strict SVG is the version to use for a clean main-session component count and geometry.
- Do not replace a component label with skeleton content, and do not use a skeleton shape as a label or as evidence of a component.
- Branch and draft content is skeleton-only; there are no strict branch/draft duplicates.

## Component source table

| Component | File / export | Parent in the map |
|---|---|---|
| `App` | `app/src/App.tsx` (default export) | — |
| `AppTitlebar` | `app/src/components/AppTitlebar.tsx` (`AppTitlebar`) | `App` |
| `SessionSidebar` | `app/src/components/SessionSidebar.tsx` (`SessionSidebar`) | `App` |
| `SessionDot` | `app/src/components/SessionSidebar.tsx` (local `SessionDot`) | `SessionSidebar` |
| `PaneResizer` | `app/src/components/PaneResizer.tsx` (`PaneResizer`) | `App` (sidebar edge) and `CrewRail` (crew edge); two instances in main/branch, one in draft; one row per state |
| `SessionView` | `app/src/components/SessionView.tsx` (`SessionView`) | `App` |
| `HeaderAgentSelect` | `app/src/components/HeaderAgentSelect.tsx` (`HeaderAgentSelect`) | `SessionView` (main and branch header) |
| `SidebarToggle` | `app/src/components/SidebarToggle.tsx` (`SidebarToggle`) | `SessionView` (two in main, one in branch, one in draft; one row per state) |
| `Transcript` | `app/src/components/Transcript.tsx` (`Transcript`) | `SessionView` (main and branch) |
| `Handback` | `app/src/components/Handback.tsx` (`Handback`) | `Transcript` (branch leading) |
| `SessionMinimap` | `app/src/components/SessionMinimap.tsx` (`SessionMinimap`) | `SessionView` (main and branch) |
| `SessionMinimapWaiting` | `app/src/components/SessionMinimap.tsx` (`SessionMinimapWaiting`) | `SessionView` (draft rail) |
| `CrewRail` | `app/src/components/CrewRail.tsx` (`CrewRail`) | `SessionView` (main and branch) |
| `StatusDot` | `app/src/components/StatusBadge.tsx` (`StatusDot`) | `CrewRail` |
| `ContextRing` | `app/src/components/ContextRing.tsx` (`ContextRing`) | `SessionView` (branch header) |
| `DraftEmpty` | `app/src/components/DraftEmpty.tsx` (`DraftEmpty`) | `SessionView` (draft transcript pane) |
| `ComposerDock` | `app/src/components/ComposerDock.tsx` (`ComposerDock`) | `SessionView` |
| `Composer` | `app/src/components/Composer.tsx` (`Composer`) | `ComposerDock` |
| `QueuePanel` | `app/src/components/QueuePanel.tsx` (`QueuePanel`) | `Composer` |
| `AttachmentStrip` | `app/src/components/AttachmentStrip.tsx` (`AttachmentStrip`) | `Composer` |
| `ContextStatus` | `app/src/components/ContextStatus.tsx` (`ContextStatus`) | `Composer` |
| `EffortControl` | `app/src/components/EffortControl.tsx` (`EffortControl`) | `Composer` |
| `DictationControl` | `app/src/components/DictationControl.tsx` (`DictationControl`) | `Composer` |
| `MicButton` | `app/src/components/MicButton.tsx` (`MicButton`) | `DictationControl` |
| `SplitButton` | `app/src/components/SplitButton.tsx` (`SplitButton`) | `Composer` |

`DraftView` is the draft route wrapper (`app/src/components/DraftView.tsx`). It renders the shared `SessionView` and adds no DOM region of its own, so it has no box. `BranchHeader` is a local function inside `SessionView.tsx`, not an exported component; its children are boxed individually.

## Why `SessionSidebar` goes straight to `SessionDot`

`SessionSidebar.tsx` defines the local `SessionDot` component and uses it inside each session row. The list itself is inline markup:

- the list is a `<div className="session-list" role="list">`;
- the draft entry and each session entry are inline `<button className="session-row">` elements produced in the same file, not a component;
- there is no `SessionList`, `SessionRow`, `SidebarHeader` or `SessionHeader` component.

So the real component chain is `SessionSidebar → SessionDot`, with no intermediate component. The dashed `nx session` region is the session-row loop, not a component; the map draws one solid `SessionDot` inside it at a representative row position. A live list renders one `SessionDot` per session row; the draft entry is a one-off inline row and has no `SessionDot`.

## PaneResizer instances

`PaneResizer` is real at both rail edges:

1. **Session rail edge:** `App` creates a `PaneResizer` (`edge="right"`) and passes it into `SessionSidebar` as the `resizer` prop. Main and branch draw it at x=370, y=184, 10×710; draft draws one at the same place.
2. **Crew rail edge:** `SessionView` passes a second `PaneResizer` (`edge="left"`) to `CrewRail`, which renders it at the rail's left edge. Main draws it at x=1030, y=274, 10×620; branch at x=1030, y=300, 10×594. Draft has no crew rail, so no crew-edge instance.

Both instances in a state show `PR` with the same color and one tree row. The live app at 1200×750 measured 9×706 at x=295 for the sidebar edge and 9×666 at x=896 for the crew edge (main) or 9×644 at x=896 for the branch; the map uses a 10 px schematic strip.

## SidebarToggle instances

Main has two `SidebarToggle` boxes on one header row: x=390 and x=1228, both y=216, 22×22. The left is the session-list toggle; the right is the crew toggle. The live app at 1200×750 measured both at y=52.5 with 22×22 boxes (x=316 and x=1162).

Branch has only the right crew toggle at x=1228, y=216; the branch header has no left rail toggle. Draft has only the left rail toggle at x=390, y=216; the right control is the inline discard button, not a toggle. Each state keeps one `SidebarToggle` row.

## Inline markup left undrawn

These are real interface areas but not separate React components, so they get no box and no label:

- **AppTitlebar:** brand, session count, settings button, connection pill and the optional titlebar rail toggle.
- **SessionSidebar:** header, `+ new` / close buttons, filter input, draft row, session row buttons, hotkey strip, footer and scrim. `SessionDot` is the only child component. The dashed `nx session` region marks the session-row loop; the row buttons are inline markup, not a `SessionList` or `SessionRow` component.
- **Main SessionView header:** session title, status copy, header stats and stat cells, discard button and banners.
- **Branch header:** back title, breadcrumbs, status pill, model/effort/calls/duration readouts and the per-task stop button. `ContextRing`, `HeaderAgentSelect` and `SidebarToggle` are the only component boxes in that header.
- **Branch transcript:** the task prompt is a text entry, not a component; tool rows, failure rows and turn footers are skeleton placeholders. `Handback` is the only nested component box.
- **CrewRail:** title, counts, main-session card, agent cards, empty state and hotkey strip. `StatusDot` is the imported child component; the main card's status dot is inline markup. The dashed `nx agent` region marks the repeated agent-card list below the one-off main card.
- **Draft header:** title/stats, discard button and the create-time settings are inline; no `HeaderAgentSelect` because the synthetic draft has no crew items.
- **DraftEmpty:** cwd bar label/input, spool art, empty copy and step text are inline markup. `DraftEmpty` is one component; its contents are skeleton shapes in the wireframe.
- **Composer:** compact layer, prompt textarea, inline errors, attach button, model chip, action spacer and hidden file input. Attach and model stay undrawn inline controls; `QueuePanel` and `AttachmentStrip` are omitted when the queue/attachments are empty (always in the empty draft).
- **ContextStatus:** its ring is the local `Ring`; the popover is inline markup.
- **Transcript:** `EntryList`, `TextEntryView`, `ToolRow`, `TaskCard` and `TurnFooterView` are exported from `Transcript.tsx` but are not part of the shell boxes. They mount inside the transcript when entries exist; the skeleton version marks their content areas.

## Placement notes and discrepancies

- **`ContextStatus` is an 18×18 control, not a wide box.** It is the first item in the main/draft action row. The gap from x=414 to `EffortControl` at x=530 is the undrawn inline attach button and model chip, not missing component space.
- **The composer action row is left group, spacer, dictation, send.** The real row order is `ContextStatus`, the inline attach button, the inline model chip, `EffortControl`, a flexible spacer, `DictationControl` (with its nested `MicButton` at the row's right edge), then `SplitButton`. `SplitButton` is the rightmost control. In the map it ends at x=1014, eight pixels inside the composer's right edge at x=1022.
- **The branch pane has no composer.** The hidden main pane still renders the composer in the DOM, but the visible branch state does not show it. The branch diagram deliberately stops at the transcript, minimap and crew rail.
- **`Handback` is branch-only in these maps.** It renders in the branch leading area only when the selected task has a summary. Main and draft do not draw it.
- **`ContextRing` is branch-only.** The main composer uses `ContextStatus`; the branch header uses `ContextRing`. They are different components with different sizes and colors.
- **`StatusDot` is reused.** `CrewRail` uses it in agent cards; `HeaderAgentSelect` also uses it in its subagent menu. The menu is closed, so only the crew instance is drawn. One row covers the type.
- **`ContextStatus` renders twice inside `Composer`:** a `compact` variant in the 44 px mini layer and a `row` variant in the expanded action row. The map shows the expanded row variant; one row covers both.
- **`QueuePanel` and `AttachmentStrip` are conditional.** They are drawn in the main map as component slots because the queue/attachments can exist there. They are not drawn in the empty draft or the branch.
- **The crew loop starts below the main-session card.** The one-off main card is above the dashed `nx agent` region in main and branch. It is shown as a skeleton card but has no component box.
- **`HeaderAgentSelect` and `SessionMinimap` are conditional.** The header select requires crew items; the minimap requires transcript entries or the reserved first rail. They are part of the live shell hierarchy and are drawn in main/branch; the draft uses `SessionMinimapWaiting` instead.
- **Draft route wrapper.** `DraftView` adds no DOM region; the visible shell is `SessionView` in draft mode.
- **Branch header is local.** `BranchHeader` is a local function in `SessionView.tsx`, not an exported component; its children are boxed individually.

## Update procedure

1. Inventory the JSX and exports for the state before editing. Main/branch start from `app/src/App.tsx`, `SessionView.tsx` and `app/src/components/`; draft starts from `DraftView.tsx` and the draft branch of `SessionView.tsx`. Layout rules live in `app/src/styles.css`, `session-header.css`, `session-minimap.css`, `crew-view.css`, `composer-dock.css` and `draft`/`first-turn` styles.
2. Pick the state's real component subset. Do not copy the main tree into branch or draft. Add or remove a component box and its matching tree row in the same edit.
3. Keep one tree row per component type. If a component is rendered more than once and both instances are drawn, reuse the same name, short label and color; do not add a duplicate row. `PaneResizer` and `SidebarToggle` can each have multiple instances and one row per state.
4. Use the full component name when it fits at a readable size (about 11 px or larger) without clipping. Otherwise derive the short label: take the uppercase characters in order, at most two (one is valid); guard a name with no uppercase by uppercasing its first two letters. Add the same label to that state's tree row. Use a number only when another component already uses the same short label with the same box color in that state; reuse that component's earlier number where possible. Size a small component to its live bounding box (for example, `ContextStatus` is 18×18; `ContextRing` is 24×24).
5. Draw a dashed neutral annotation only for a visible list that loops. Keep it inside the component that performs the loop, give it exactly one lowercase content label of the form `nx <noun>` (`nx session`, `nx agent`, `nx prompt`, `nx attachment`), and put no component name inside it. The noun names the repeated content, not a count and not a component. A repeated solid component such as `SessionDot` or `StatusDot` stays a solid box inside the dashed region. Do not add a tree row for a loop; update the single legend key instead.
6. Draw the dashed loop span from the live list viewport, not by eye. For the session rail, start below the header/filter/draft row and end above the footer; for the crew rail, start below the one-off main card and end at the rail bottom. Keep the region inside the component box.
7. Do not invent a component from a CSS class, wrapper or inline element. If it has no React component, leave the space empty and note it in the inline-markup section. Route/wrapper components without their own DOM region (such as `DraftView`) are documented, not boxed.
8. Keep skeleton content as the default for new wireframes. Add neutral grey blocks/bars/outlines for visible content, but keep every shape inside an existing component or loop and clear of all text. Do not add text, animation or new components. The strict main alternate has no skeleton shapes.
9. Keep the canvas at 1600×1000, the app frame 1204×804 at x=70, and the side tree 286×804 at x=1294. No canvas title, subtitle, meta line, bottom legend, notes or facts row.
10. Update the four SVGs, `wireframes.html`, this document and the README bullet together; regenerate `reports/index.html`.
11. Validate all four SVGs and the index page:

   ```text
   python -c "import xml.dom.minidom as m; [m.parse(p) for p in ['reports/app-wireframe.svg','reports/app-wireframe-strict.svg','reports/app-wireframe-branch.svg','reports/app-wireframe-draft.svg']]"
   node reports/build-index.mjs
   node reports/check-index.mjs
   ```

## Validation checklist

- All four SVGs exist with the new names; no stale duplicate content SVG remains.
- XML parses for all four with Python and PowerShell `[xml]`.
- Playwright Chromium opens each SVG directly at exactly 1600×1000 and 1200×750; no dev server, no scrollbars.
- 0 console errors, 0 page errors and 0 http(s) requests for all four at both sizes.
- Main/default and strict: 23 solid component boxes, 21 unique components, 21 tree rows, 4 dashed loops. `SidebarToggle` and `PaneResizer` supply the duplicate-box pairs.
- Branch: 15 boxes, 14 unique components, 14 tree rows, 2 dashed loops (`nx session`, `nx agent`). No composer/queue/attachment/effort/dictation/mic/split boxes; `ContextRing` and `Handback` are present.
- Draft: 16 boxes, 16 unique components, 16 tree rows, 1 dashed loop (`nx session`). No crew/status/select/transcript/minimap/Handback/ContextRing boxes; `DraftEmpty` and `SessionMinimapWaiting` are present. No queue or attachment boxes.
- Short labels per state: main 10 boxes / 8 components / 7 strings / 8 badges; branch 7 / 6 / 5 / 6; draft 7 / 7 / 7 / 7. 0 numbered boxes in all four. Shared initials `SD` and `CR` use different colors; repeated `PR`/`ST` instances share one row.
- `ContextStatus` is 18×18 at x=396, y=842 in main and draft. `ContextRing` is 24×24 at x=390, y=214 in branch.
- Both main `SidebarToggle` boxes share y=216 at x=390 and x=1228. Branch has only the right toggle at x=1228, y=216. Draft has only the left toggle at x=390, y=216.
- Main `PaneResizer` instances are x=370, y=184, 10×710 and x=1030, y=274, 10×620. Branch instances are x=370, y=184, 10×710 and x=1030, y=300, 10×594. Draft has only x=370, y=184, 10×710.
- Loop spans: main 88/276/272/588, 1040/400/216/484, 486/743/520/22, 510/781/496/18; branch 88/276/272/588 and 1040/420/216/464; draft 88/312/272/552. Each has exactly one content label; no component name appears inside a dashed region except a real nested component box. No generic repeat-count marker appears anywhere in the SVGs or this document.
- The single dashed key `dashed = repeated content` is present in each SVG; there are no loop rows in any tree.
- 0 text outside a solid component box, a dashed loop annotation or the legend; 0 clipped text; 0 text/text overlaps and 0 partial box overlaps. Nested boxes and resizers are intentional.
- Skeleton versions: every skeleton shape is inside a component box or dashed loop, clear of every text bounding box; 0 text nodes inside skeleton groups; 0 animation (CSS or SMIL); no new component boxes, rows or labels.
- `wireframes.html` has 4 cards with 4 local SVG thumbnails that load; links point to the four SVGs; 0 console/page errors, 0 http(s) requests, no horizontal overflow at 1440, 800 and 480.
- No native `title` attributes on any wireframe element; SVG `<title>`/`<desc>` accessibility metadata is allowed.
- No banned labels: `SessionHeader`, `HeaderStats`, `Workspace`, `TranscriptPane`, `SessionList`, `SessionRow`, `Main session card`, `Agent card`, `Session row`, `Sidebar header`, `Model chip`, `Attach`, `Queued prompt row`, `Attachment chip` or any other inline-only label.
- No example content: no real titles, messages, stats, prompts, step copy, waiting label or attachment names.
- The README bullet names all four SVGs and links `wireframes.html`; `node reports/check-index.mjs` is current.

## Maintenance note

The SVG files are hand-authored and schematic. They are not generated from the React tree, so they must be updated manually when the shell changes. Keep all four diagrams, `wireframes.html`, the component source table, the short-label table, the loop content labels and spans, the legend badges and each state's tree in sync. Skeleton content is the default; the strict main is the only components-only alternate. Do not add example content or labels for inline-only regions.
