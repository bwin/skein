# Right crew picker (Alt hold)

Status: implemented. `$0` spent; no model prompts or API control calls. App owns
the Alt hold and starts the picker; `SessionView` owns the prefix, peek and
commit. The crew picker is now an **Alt** hold (Option / `⌥` on macOS) and never
requires Ctrl. The earlier Ctrl+Shift mode-switch is superseded.

## Mode switch

The Ctrl session picker and the Alt crew picker are separate holds, and only one
can be live:

1. **Ctrl down** — left session picker, unchanged. Digits build a session
   position; Ctrl up commits. Shift is no longer part of this hold.
2. **Alt down** — right crew picker. Any session HUD, typed session position and
   left peek are dropped in the same event; the crew starts at an empty number.
   A closed crew rail peeks; a pinned-open rail keeps its column.
3. **Alt up** — commits only an exact crew prefix (`1` = main,
   `2..N` = agents in rail order) and then hides the HUD and peek. Empty or
   invalid prefixes commit nothing. `skein:crew-picker-end` is not sent on this
   release.
4. **Ctrl during Alt is inert.** If Ctrl is down when Alt starts, or is pressed
   during the Alt hold, the session picker stays off until Ctrl is released and
   pressed again after the Alt hold. A Ctrl release after a handover commits no
   session position.
5. **Shift is no longer part of either chord.** Ctrl+Shift and
   Ctrl+Shift+digit do not start or drive the crew picker.
6. `Escape`, window blur and palette focus cancel the crew hold without changing
   the current selection. `crewOpen` is never written by the picker.

## Behavior

| Input | Result |
|---|---|
| `skein:crew-picker-start` (window) | picker active, empty prefix; a closed crew rail peeks while the hold lasts |
| number row / numpad `1`–`9` | physical `event.code` first, `event.key` fallback; repeat ignored; `preventDefault`; appends like the left picker |
| invalid prefix | resets to empty (e.g. `1` then `9` with only 3 positions) |
| ArrowDown / ArrowUp | `preventDefault`; moves selection immediately through main + agents and clears the prefix |
| Alt keyup | commits an exact prefix (main → `selectTask(null)`, agent → `selectTask(taskId)`), then ends and hides the peek |
| `skein:crew-picker-end` | blur/palette safety only; cancels the prefix without committing. Never sent on the committing Alt keyup |
| Escape | cancels, hides the peek, keeps the current selection |
| window blur | cancels, hides the peek |
| start while the rail is pinned open | numbers and strip show; no peek class and no width change |
| Ctrl press/release during Alt | no session HUD, no session commit, no revival of the left picker |

`crewPeek` is transient component state. Ending always clears
prefix/active/peek. Main is position 1, agents 2..N in the rail's own tree order;
two-digit positions work. Numpad codes are parsed before arrow handling, so a
NumLock-off numpad that reports `key: ArrowDown` for `code: Numpad2` still
collects `2`; dedicated arrow keys still cycle.

The rail uses `crewOrder(model)` (exported from `CrewRail.tsx`) for both the
rendered rows and the picker positions, so they cannot disagree. The rail gains
a `hotkeys` prop, `is-hotkey-row` / `is-hotkey-exact` row classes, number badges
and the existing `session-hotkey-strip` markup at its bottom. The label is
`Alt`, or `⌥` on macOS.

A peek is a right overlay over the already one-column workspace. The main pane
keeps the exact width it has with the crew closed; a pinned-open rail remains
the normal grid column (or the existing stacked row at ≤900px). At ≤900px the
peek resets the workspace to one `minmax(0, 1fr)` row and restores the vertical
rail list, so there is no empty row and no push-down. The left-edge resizer
stays usable in the overlay.

At ≤900px a pinned rail is a horizontal strip capped at `30vh`. While the
picker HUD is up, `CrewRail` extends that cap by exactly the HUD's 31px so the
list keeps its normal height and compact cards stay 65.875px at 800×900 and
59px at 480×400 instead of flex-shrinking. The strip grows downward by that
31px; card heights and widths do not change.

## Files

| File | Change |
|---|---|
| `app/src/App.tsx` | owns the Alt hold and Ctrl suppression; dispatches `skein:crew-picker-start`; clears only its hold on Alt keyup; sends `skein:crew-picker-end` on blur/palette safety; drops session HUD/prefix/peek on handover |
| `app/src/components/SessionView.tsx` | start listener; Alt-only commit; rejects Ctrl/Meta; AltGraph guard; digits/arrows/Escape/blur; physical numpad code before arrow handling; peek class + conditional rail mount |
| `app/src/components/CrewRail.tsx` | exported `CrewItem`, `CrewHotkeys` and `crewOrder(model)`; hotkey badges/classes; bottom picker strip; `CREW_PICKER_LABEL`; narrow-strip cap extension while the HUD is up |
| `app/src/platform.ts` | `CREW_PICKER_LABEL` is `Alt`, or `⌥` on macOS |
| `app/src/components/crew-view.css` | unchanged in this slice; existing overlay/peek geometry is reused |
| `app/README.md` | Alt/Option crew paragraph; Ctrl picker unchanged; Shift removed from both chords |
| `CREW-PICKER-NOTES.md` | this note |

## Verification

Latest Alt pass: **139/139 checks**, Playwright/Chromium with real key events
against the standalone server at `1440×900`, plus pinned-strip checks at
`800×900` and `480×400`. 0 console/page errors, 0 horizontal overflow.

Sessions:

- `f0e1d2c3-0000-4000-8000-000000000007` — 25 agents, 26 numbered positions
  (main + 25). Used for the main pass.
- `f0e1d2c3-0000-4000-8000-000000000008` — 2 agents, 3 numbered positions.
  Used for the invalid-`19` check because `19` is a valid position on the
  25-agent session.

Key assertions:

- Alt down on a closed rail: peek class, HUD/strip, label `Alt`, empty prefix,
  26 badges. `2` previews agent 1 without opening it; Alt up opens that branch
  and leaves the main URL unchanged.
- `1` + Alt up returns to main; `12` + Alt up opens position 12 (agent 11);
  numpad `1` then `2` builds `12`; `0` is not collected; `19` on 3 positions
  resets and Alt up selects nothing.
- Escape and window blur cancel the HUD/peek and keep the current branch;
  digits are ignored after Escape until Alt is released. ArrowDown/Up cycle
  immediately and clear the prefix. Repeated Alt and repeated digit keydowns are
  ignored.
- Ctrl still shows the session HUD, collects digits and commits a session on
  release. Ctrl+Shift (with and without a digit) shows no crew HUD and selects
  no branch.
- Ctrl → Alt handover drops the session HUD/prefix/peek and starts the crew at
  an empty prefix. Ctrl release does not switch sessions. Alt → Ctrl keeps the
  session HUD off; Alt up still commits the crew; the later Ctrl release does
  not switch. A fresh Ctrl press after the hold works again.
- Pinned-open rail at 1440: HUD and numbers show, no peek class, rail 300 and
  main 840 unchanged before/after, card heights unchanged.
- 800×900: compact cards 65.875px, HUD 31px, no clipped HUD, no horizontal
  overflow. 480×400: compact cards 59px, same checks; the 30vh strip cap grows
  by the HUD height so the cards do not shrink.
- macOS label verified by simulating `navigator.platform` as `MacIntel`: the
  idle label is `⌥`; a synthetic Option+digit keydown with `key: ™`,
  `code: Digit2` collects `2`, selects the exact row and is `preventDefault`ed.
  Physical macOS keyboard input was not available in this Windows run.
- Palette-open, Shift+Alt, Meta+Alt and AltGr (synthetic `AltGraph` state) do not
  start the picker; a normal Alt still works afterwards.

Screenshots and the raw assertion log live under
`%TEMP%\opencode\alt-crew-picker\` (not committed).

The earlier **Ctrl+Shift mode-switch** pass (30/30 at `1440×900` on
`f0e1d2c3-0000-4000-8000-000000000006`, 2 agents) and the first slice's
50-check Shift-commit pass are **superseded** by this Alt change and remain in
git history.

## Limitations

- The rail list does not auto-scroll to an exact typed position that is out of
  view; the strip names the target (matching the left picker, which does not
  scroll its list either). Arrow cycling keeps the moved selection in view in
  the tested sessions.
- Resizing during a peek is allowed and persists `crewWidth`, like resizing the
  pinned rail. The overlay's 90vw cap only limits the rendered width.
- At ≤900px the pinned strip grows by the 31px HUD while the picker is up, so
  the main pane starts 31px lower during the hold. Card heights are preserved;
  the page may gain a vertical scrollbar at very short heights (480×400).
- No unit tests were added; the Playwright script lives outside the repo.
