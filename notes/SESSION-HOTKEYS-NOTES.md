# Temporary session-rail peek

Implemented 2026-12-01. No commit. The stored `railOpen` preference is never
written by a peek.

Holding Ctrl already shows the numeric session-picker HUD. Now, if the rail is
**hidden**, the same hold also reveals the rail, and every path that ends the HUD
also removes the temporary rail. The reveal works at desktop widths (the rail is
a grid column again) and at drawer widths (the drawer opens over the page).

## Behavior

| Stored `railOpen` | Ctrl pressed | Ctrl released |
|---|---|---|
| `false` | rail peeks into view, HUD badges appear | rail hidden again |
| `true` | nothing changes | rail stays open, `railOpen` stays true |

- `railVisible = railOpen || railPeek`. `railOpen` remains the persisted
  preference; `railPeek` is component state only and is never written to
  localStorage.
- No animation was added. The grid column appears immediately; the narrow
  drawer mounts already open (the existing drawer transform transition does not
  run on mount).
- Ending paths are centralized in `publish()`: whenever the HUD becomes
  inactive, `railPeek` is cleared. That covers Ctrl release, Escape, window
  blur, palette focus/reset, and Ctrl-dictation start.
- Ctrl+digit: the digit is collected while the peeked rail and exact-match badge
  are visible; the Ctrl release clears the peek and selects the session in the
  same event.
- Ctrl+ArrowUp/Down: the rail stays visible for the whole hold and closes on
  release.
- At `<=1100px` the drawer previously called `setRailOpen(true)` on Ctrl, which
  persisted the drawer as open. It now uses the same transient peek, so release
  closes it. An already-open drawer is left alone, matching the desktop rule.
- Sidebar navigation at `<=1100px` closes the drawer and clears any peek; at
  desktop it leaves the stored preference alone. The scrim uses the same
  navigation path, so clicking it closes a peeked drawer.
- The sidebar's `close` button always sets both `railOpen` and `railPeek` to
  false, so it wins over a peek.

## Topbar toggle choice

While peeking, the topbar `sessions` button shows `Pin session list open` (and
`aria-expanded`/`aria-pressed` reflect that the rail is currently visible).
Clicking it clears the transient peek and sets the stored preference to open, so
the rail survives the Ctrl release. This was chosen over treating the click as
"hide": the user is looking at a rail that was only visible because Ctrl is held,
and a click is a clear signal to keep it. Hiding on the first click would make
the button appear to do nothing (the peek would be cleared and the same click
would then have to re-open it). Once pinned, the next click hides it normally.

At `<=1100px` the drawer scrim covers the topbar, so a real click on the topbar
button is not reachable while the drawer is peeking; clicking the scrim closes
the drawer. The pin handler itself was verified at that width with a direct DOM
click, and by a real topbar click at 1440.

## Files

| File | Change |
|---|---|
| `app/src/App.tsx` | `railPeek` state, `railVisible` derivation, `railOpenRef`, peek set/clear in the hotkey effect, toggle handler + labels, `railVisible` used for the shell class, sidebar mount/`open`, navigation/close clearing |
| `SESSION-HOTKEYS-NOTES.md` | this note |

No CSS or `SessionSidebar` changes were needed. The peek does not persist and
the grid is not animated.

## Verification

`cd app && npm run build` — passes (`tsc --noEmit` + Vite production build).

Browser: Playwright/Chromium against the running standalone server at
`http://127.0.0.1:4173/` (150 sessions on disk), at 1440x900 and 800x900,
with `skein.layout.railOpen` seeded to `false`.

Checks that passed at both widths:

1. Hidden rail + Ctrl down → rail mounts, `.shell-body` loses
   `is-rail-closed`, HUD strip visible; Ctrl up → rail unmounts. Stored value is
   `false` before, during, and after.
2. Rail pinned open + Ctrl down/up → rail stays visible and stored value stays
   `true`.
3. Hidden + Ctrl+`2` → release selects the **second** row (verified by title
   against the visible list), URL gains `?session=`, drawer/rail hidden, composer
   and transcript present after release, stored value still `false`.
4. Hidden + Ctrl+ArrowDown twice → rail stays visible during the hold; release
   closes it. Stored value stays `false`.
5. Escape, window `blur`, Ctrl-dictation start (`skein:dictation-start` with
   `ctrl: true`), and Ctrl+K palette opening each hide the rail while Ctrl is
   still held. The palette opens normally and its focus reset is the path that
   clears the peek.
6. Topbar toggle while peeking at 1440 → rail stays visible, `railOpen` becomes
   `true`, label becomes `Hide session list`, and Ctrl release does not close it.
   At 800, scrim click closes the peek; direct button activation pins it open
   and the close button hides it.
7. No console errors or page errors; `document.documentElement.scrollWidth`
   equals the viewport width in hidden, peeking, and released states at both
   sizes. After release `.shell-main` returns to the full viewport width and the
   composer/transcript are usable.
8. Close button from an open rail hides it and stores `false`; it also clears a
   peek.

Screenshots (hidden / peeking / released, plus the selected-session state):
`%TEMP%\opencode\rail-peek\` — `hidden-1440.png`, `peeking-1440.png`,
`released-1440.png`, `after-select-1440.png`, and the same `-800` set.

## Limitations / notes

- The peek is deliberately immediate, so the drawer does not slide in or out;
  it mounts open and unmounts on release. The layout change has no transition by
  design.
- Closing the rail (close button or drawer scrim) while Ctrl is still held clears
  the peek but does not reach into the hotkey effect's private prefix. If a digit
  was typed before that dismissal, releasing Ctrl still performs the queued
  selection even though the HUD is gone. Dismissal is rare mid-pick; the normal
  release path selects and closes together. The picker's Ctrl+Space suppression
  is unchanged.
- The existing effect that forces `railOpen=false` when the app loads at
  `<=1100px` is unchanged; it is a real preference write on load, not part of the
  peek.
- No unit tests were added. The verification script lives under
  `%TEMP%\opencode\rail-peek\` and is not part of the repo.

# Command-like view shortcuts

Implemented 2026-12-01. No commit. Uncommitted.

Three view commands now share the platform-command modifier (`isModPressed`:
Command on macOS, Control elsewhere). They are deliberately different from the
Control-only numeric session picker, which stays on Control everywhere.

| Action | macOS | Windows / Linux | Persists |
|---|---|---|---|
| Reload the current view | `⌘R` | `Ctrl+R` | — (hard reload) |
| Toggle left session sidebar | `⌘B` | `Ctrl+B` | `skein.layout.railOpen` |
| Toggle right/crew sidebar | `⌘⌥B` | `Ctrl+Alt+B` | `skein.layout.crewOpen` |

## Behavior

- **Left rail:** `publish(NO_HOTKEYS)` ends the picker first, then
  `setRailPeek(false)` and `setRailOpen((value) => !value)`. If the rail was
  being revealed by a Ctrl-hold peek, `railOpen` is still `false` at that point,
  so the flip stores `true`: the peek is pinned open rather than hidden under
  the user. The HUD and the peek are both gone. The next press closes the rail
  and stores `false`.
- **Crew rail:** `crewOpen` lives in `SessionView`, so `App` dispatches
  `skein:toggle-crew` on `window` and the mounted session view toggles it with
  the persisted `useStoredFlag` setter. The listener is removed on unmount. With
  no `SessionView` (startup draft, empty home, or a session still opening) there
  is no listener and the chord is a no-op; `preventDefault` still runs.
- **Reload:** the HUD/peek is cleared, then `window.location.reload()` runs once.
  This is a renderer reload, not an in-app view remount. The URL's
  `?session=<id>` restores the selected session after the app comes back.
- **Repeats:** all three ignore `event.repeat`; the first keydown performs the
  action, an auto-repeat cannot toggle twice or reload again.
- **Modifiers:** Shift disqualifies all three. Alt disqualifies reload and the
  left toggle; Alt is required for the crew toggle. Windows AltGr is skipped
  (`getModifierState('AltGraph')`) so characters produced with AltGr are not
  stolen on layouts where it reports Ctrl+Alt.
- **Physical keys:** the chord matcher accepts either `event.code` (`KeyB`,
  `KeyR`) or `event.key`. This matters on macOS, where Option+B substitutes
  `event.key` with `∫` (the code still matches), and on non-QWERTY layouts,
  where the letter can sit on a different code (the character still matches).

The checks sit at the very top of the global hotkey `onKeyDown`, before the
palette guard and before the picker's Control handling. That ordering is what
stops the hold-Ctrl picker from swallowing `Ctrl+Alt+B`.

## Conflicts and decisions

- **Browser reload (`Ctrl+R` / `⌘R`):** `preventDefault()` is always called, then
  the app reloads explicitly. Electron and the browser therefore take the same
  one-reload path. Repeats are ignored so a held chord cannot cause a loop.
- **Browser bookmarks bar (`Ctrl+B`):** the page calls `preventDefault()` before
  toggling. Chromium honored this in testing and no browser UI was touched.
  Some browsers may reserve a chrome-level shortcut before the page sees it;
  Electron (no application menu, renderer receives the key) is the reliable
  target and was verified.
- **Ctrl-hold picker (`Ctrl+Alt+B`):** the crew chord is handled before the
  picker. The same handler calls `publish(NO_HOTKEYS)`, which resets the
  picker's local active/prefix state, the HUD, and the reveal peek before the
  event is dispatched. Releasing Ctrl afterwards does not select a session.
  If the user keeps Ctrl down and then types a digit, the picker simply re-arms;
  the picker is not disabled.
- **Palette and settings overlays:** the shortcuts act even while the command
  palette or settings modal is open. Palette and settings stay open for the rail
  and crew toggles (verified), and a reload closes them because the page
  reloads. This was chosen so these view commands behave like browser-level
  commands rather than palette-scoped actions.
- **Text editing and other shortcuts:** no chord uses bare Ctrl on any platform
  the way the picker does. On macOS `Ctrl+B` (readline cursor-left) is untouched
  because the rail chord is `⌘B`; verified in the macOS simulation. `Ctrl+K`
  (palette), `Ctrl+Space` (dictation hold), and `Ctrl+,` (settings) are
  untouched; all three were re-tested after the change in browser and Electron.
- **AltGr:** on Windows layouts where AltGr reports Ctrl+Alt, `Ctrl+Alt+B` is
  treated as a character chord and does not toggle the crew. This is the
  deliberate trade-off for not stealing AltGr input.

## Files

| File | Change |
|---|---|
| `app/src/App.tsx` | `isChordKey()` physical/typed-key helper; three chords at the top of the global keydown effect; HUD/peek reset; reload; left toggle; `skein:toggle-crew` dispatch |
| `app/src/components/SessionView.tsx` | window listener for `skein:toggle-crew`; toggles and persists `crewOpen`; cleanup on unmount |
| `SESSION-HOTKEYS-NOTES.md` | this section |

No changes were needed in `CrewRail`, `SessionSidebar`, `platform.ts`, or CSS.
`platform.ts` already exposed `isModPressed`.

## Verification

`cd app && npm run build` passes (`tsc --noEmit` + Vite production build; only
the existing >500 kB chunk-size warning).

### Chromium (standalone server, 150 sessions)

Playwright/Chromium against `http://127.0.0.1:4173/` at `1440x900` and
`800x900`, with `railOpen` and `crewOpen` seeded `false`:

1. Hidden rail → `Ctrl+B` opens it, a second press closes it, and stored
   `railOpen` follows. No HUD is left behind.
2. Ctrl-hold peek → HUD and peeked rail appear; `Ctrl+B` under the held Ctrl
   pins the rail open (`railOpen=true`), clears the HUD, and the rail survives
   the Ctrl release. At 800 the same pins the drawer open.
3. Draft → `Ctrl+Alt+B` is a no-op: no `.session-workspace`, stored `crewOpen`
   unchanged, HUD cleared. After opening a session, the same chord opens and
   closes the crew pane and stored `crewOpen` follows. Pressing it while the
   picker HUD is up clears the HUD before toggling.
4. `Ctrl+R` reloads exactly once: a `sessionStorage` load counter went `1 → 2`
   and stayed `2`; the app and selected session returned. Repeating with the
   palette open went `2 → 3` with no extra load, and the palette was gone after.
5. Hold-Ctrl numeric picker still selects the 2nd visible session and leaves
   `railOpen`/rail visibility untouched. `Ctrl+K` and `Ctrl+,` still open and
   `Escape` still closes. `Ctrl+Space` in the composer leaves text, rail, crew
   and load count unchanged.
6. Palette-open and settings-open toggles both act on the view behind the
   overlay while the overlay stays mounted. A synthetic `repeat: true` keydown
   does not toggle the rail a second time.
7. 0 console errors, 0 page errors, and 0 horizontal overflow in every state.

### Electron

Playwright `_electron` against the built app, fresh `SKEIN_USER_DATA`, exact
content size `1440x900` and `800x900`, with a local STT model override:

1. All three chords behave as above in the real Electron shell (52 checks per
   size). `Ctrl+R` load counts were exactly `1 → 2` and `2 → 3`.
2. `Ctrl+Alt+B` while Ctrl is held clears the HUD; the picker still selects with
   Ctrl+2 afterwards.
3. `Ctrl+Space` reached the dictation control (`is-finalizing` after release),
   with the composer text, rail, crew and load count unchanged. The flow used a
   local model override; no external model call was involved.
4. 0 console/page errors, 0 overflow; rail and crew stored keys followed the
   shortcuts at both sizes.

### macOS modifier simulation

`navigator.platform` was overridden to `MacIntel` in Chromium at `1440x900` and
`800x900` to exercise the `IS_MAC` branch: `⌘B` toggles the rail, `Ctrl+B` does
not (it stays with the picker/text editing), `⌘⌥B` toggles the crew, and `⌘R`
reloads once. All checks passed. This is a renderer-branch simulation on
Windows, not a native macOS run.

### Screenshots

`%TEMP%\opencode\shortcuts\`:

- Browser: `left-closed-1440.png`, `left-open-1440.png`,
  `crew-closed-1440.png`, `crew-open-1440.png`, `reload-after-1440.png`, and the
  same set suffixed `-800`.
- Electron: the same names suffixed `-1440-electron` / `-800-electron`.

Scripts and logs live in the same folder: `verify.py`, `verify-electron.js`,
`verify-mac-sim.py`, `probe-overlays.py`, and their `.log` files.

## Limitations / notes

- No native macOS hardware was available. The macOS chords were verified through
  the simulated platform branch; actual `⌘`/`⌥` delivery in a macOS Electron
  window is not directly exercised. The dual `event.code`/`event.key` matcher is
  there to survive Option's `event.key` substitution.
- Some browsers may reserve chrome-level shortcuts (`Ctrl+B` bookmarks,
  `Ctrl+R` reload) before the page receives them. The page calls
  `preventDefault()` and reloads explicitly, and Chromium honored both; Electron
  is the guaranteed target.
- Reload is a hard renderer reload. Unsent composer text, attachment state and
  open palette/settings/focus overlays are lost. Rail and crew widths are
  persisted, so those survive. The session selection is restored from
  `?session`.
- At `<=1100px` the existing load-time rule still forces `railOpen=false`, so a
  shortcut-opened drawer is written to storage but reopens closed after a
  reload. At desktop widths the stored value is honored across reloads.
- At narrow widths the crew pane uses the existing stacked layout above the
  transcript rather than the desktop right column. The shortcut toggles the same
  pane; it does not change layout.
- The crew chord toggles the pane for any opened session view, including an
  on-disk session that is not running. The no-op case is a page with no mounted
  `SessionView` (draft, home, or still opening).
  `crewOpen` is the existing shared layout preference, so a toggle applies to
  future session views too.
- No unit tests were added to the repository. The verification scripts are
  temporary and live outside the repo.
