# Skein UI review — shipped app

Read-only polish review of the live build at `http://127.0.0.1:4173/`.
No app code was changed; this file is the only addition.

## Method

Chromium 1.65.1 through Playwright at **1440×900, 1100×900 and 800×900** on Windows.
I measured boxes with `getBoundingClientRect()` and styles with `getComputedStyle()`,
computed WCAG contrast from rendered colours, and exercised the new-session draft
(cwd, permissions, model, effort, attachments), several real sessions, tool and
agent rows, the user rule, minimap hover/focus, the settings sections, focus mode,
the hotkey overlay, and empty/loading/error states via read-only route delays and
a 500 response. **No prompt or model turn was sent.** Queue and `stopping…` were
not reachable without sending; I inspected their markup/CSS only. Dictation is
Electron-only and is not mounted at this URL, so it was not visually reviewed.
Screenshots are in `%TEMP%\opencode\ui-review\`.

## Top 5 — fix these first

1. **B1 — Make the session list a real overlay at ≤1100px.** Opening it currently
   reduces the whole app to a half-height window. It affects both 1100 and 800.
2. **B2 — Let the session workspace fill the viewport at ≤900px with the crew
   closed.** On short transcripts the composer floats mid-screen with ~260px of
   dead space below it.
3. **S1 — Lift secondary text to AA contrast.** Session paths, the sidebar draft
   steps, and the 7.5–9px labels are 2.95–4.0:1 and are difficult to read at 100%.
4. **S2 — Pin CREW / STOP to the right in the ≤900px header.** They currently sit
   immediately after CONTEXT, leaving ~400px of empty header to their right.
5. **B3 — Show one clear affordance in the session filter.** The browser-native
   search X and the custom CLEAR button both appear, side by side.

## All small suggestions

| ID | Area / screen | Location | Observation | Proposed fix | Effort | Evidence |
|---|---|---|---|---|---|---|
| S1 | All screens / accessibility | `--faint` (`#627182`), `.session-cwd` (`#566472`), `.draft-empty-steps` (`#526476`), `.session-filter input::placeholder` (`#5d6b7a`) | Secondary text fails AA: faint labels are 3.79–3.97:1 at 7.5–9px; the sidebar path is 2.95:1 on the selected row (3.21:1 unselected) at 8px; the empty-state steps are 3.23:1 at 8px; the filter placeholder is 3.50:1. | Raise `--faint` to `#728294` (4.88:1 on `#0b0f14`), `.session-cwd` to `#71869b` (4.76:1 on the selected row), and the step/placeholder colours to `#728294`. Hierarchy is preserved; contrast passes. | XS | `01-initial-1440.png`, `21-empty-transcript-1440.png`, `29-filter-empty-1440.png` |
| S2 | Live header at ≤900px | `.session-head-stats` + `.session-crew-toggle` | At 800 the stats row is 768px wide; COST…CONTEXT end at x≈263, then CREW at x=278.4 and STOP at x=336.7. The action pair reads as two more stats and leaves ~400px blank on the right. | At ≤900, put `margin-left: auto` on `.session-crew-toggle` (STOP follows it) or wrap the pair in a right-aligned action group. Keep the metric group left. | XS | `03-session-short-800.png`, `22-minimap-hover-800.png` |
| S3 | Live composer / idle state | `.btn-danger` (`stop all`) | STOP ALL is disabled (`disabled`, opacity 0.4) but still has red text `#ff9b9b`, red border `#5b2b2f` and a red-tinted fill. Next to the grey disabled STOP TURN it reads as the available action. The header STOP is separately enabled to kill the process. | Add a neutral `.btn-danger:disabled` state (muted border/text/background), or only render the composer stop pair while a turn/queue exists. | XS | `06-session-attachment-1440.png`, `21-empty-transcript-1440.png` |
| S4 | New Session header at ≤900px | `.draft-head-actions` | When the header stacks, "first send starts claude" + DISCARD move below the title and stay left-aligned at `x=16, y=120.3`; at 1440 they sit at `x=1231, y=86.3`. It looks like a stray row rather than a header action. | At ≤900 add `align-self: flex-end` inside the column header (or `margin-left:auto`) so the note and DISCARD hug the right edge. | XS | `04-draft-800.png` |
| S5 | Live empty / loading transcript | `.empty-state` inside `.transcript-scroll` | The empty/loading block is 480×51.5 at `y=178.25`, with a 480px top rule under the header. The error state, home state and draft state are vertically centred; these are not. | Wrap empty/loading in a `min-height:100%` flex centring block, or reuse the `.app-state` pattern. Keep the rule but let the block sit in the optical centre. | S | `20-loading-session-1440.png`, `21-empty-transcript-1440.png` |
| S6 | Session sidebar / draft row | `.session-row.is-draft` | The row says "DRAFT" (top right), "not started" (project line) and "NOT STARTED" (meta line) — the same state three times. The project line begins with "not started" instead of useful context. | Remove "not started" from `.session-row-project`; show the cwd or "no working directory". Keep one status word. | XS | `01-initial-1440.png`, `26-draft-attachment-1440.png` |
| S7 | Transcript minimap + hover legend | `.session-minimap-row` / `.mm-edge` / `.mm-swatch` status colours | The map has its own status palette that diverges from the app tokens: running `#73b7ff` vs `--run #e5a84b`; done `#74c08a` vs `--done #59c98b`; fail `#e06c75` vs `--fail #f07171`; queued `#627182` vs `--queued #8394a8`; async `#d9a441` vs `--async #b39cff`. The purple ASYNC tag in cards becomes an amber edge in the map. | Use `var(--run)`, `var(--done)`, `var(--fail)`, `var(--queued)` and `var(--async)` for status edges and legend swatches; keep the tool-type colours separate. | XS | `22-minimap-hover-1440.png`, `11-task-card-1440.png` |
| S8 | New Session empty state | `.draft-empty-steps span` | Three 8px, 17px-high, 1px-bordered chips read like buttons, but they are inert `<span>`s; at 3.23:1 they are also faint. The three widths are 78 / 218 / 238px, so the row looks like a staircase. | Make it one quiet inline checklist (no borders), or give the three steps equal widths and a non-button treatment. Do not make them look clickable unless they become controls. | XS | `01-initial-1440.png`, `04-draft-800.png` |
| S9 | Topbar / session list toggle | `.rail-toggle` | With the rail open, the visible label is still "SESSIONS" while the action and `aria-label` are "Hide session list". It sits next to the "SKEIN/SESSIONS" brand, reinforcing the duplication. | Show "hide" (or a chevron) when `aria-expanded="true"`; show "sessions" when closed. Keep the accessible label. | XS | `02-session-short-1440.png` |
| S10 | Settings modal header | `.settings-sub` | "Fixed height; the content scrolls." is implementation detail, not a user-facing explanation. | Replace with "Defaults for new drafts. Existing sessions keep their own settings." (the second sentence already exists). | XS | `05-settings-1440.png` |
| S11 | Live empty transcript | `.empty-title` / `.empty-note` | "No transcript messages on disk." / "The session file has no user or assistant messages yet." is filesystem language and gives no next step, although the composer is ready. | "No messages in this session yet." / "Send a prompt below to continue." Keep the existing styling. | XS | `21-empty-transcript-1440.png` |
| S12 | Expand / reset / open text actions | `.text-button` (EXPAND), `.settings-foot .text-button` (RESET), `.crew-open` (OPEN) | Hit targets are only 34×10, 28×10 and 21×9px. They are easy to miss at 100%, especially on the 800px layout. | Add 4–6px vertical padding (with negative margins if the layout must not grow) or a 20–24px min-height. Keep the quiet text look. | S | `09-tool-row-1440.png`, `05-settings-1440.png` |
| S13 | Composer | `.composer-input` | Typed prompt text is 11px monospace, while the transcript prose is 14px and the composer is the primary writing surface. It feels like a footnote rather than the main input. | Set the composer input to 12.5px with line-height 1.55; the textarea already grows and has room at 800. | XS | `06-session-attachment-1440.png`, `26-draft-attachment-800.png` |
| S14 | Markdown code blocks | `.markdown pre` | Fenced code blocks have `border-radius: 0`; the nearby cards, chips, buttons and inline code sample use 2px. The sharp corners read as unfinished. | Add `border-radius: 2px` to `.markdown pre`. | XS | `02-session-short-1440.png` |
| S15 | Session sidebar footer | `.session-rail-mock` | The live rail exposes a `MOCK` gallery link between the active count and the project name. At 8px with no divider it reads like a mode/status word ("MOCK") and is easy to hit while aiming for the footer. | Hide it behind a dev build/flag, or separate it with a divider and a "dev" label; do not place it among status text. (The gallery itself was out of scope.) | XS | `01-initial-1440.png`, `23-sidebar-overlay-1100.png` |

## Bugs / reproducible state defects

### B1 — Session drawer collapses the app to half height at ≤1100px (critical)

At 1100 and 800, opening the session list produces a **340×428** rail at `y=44`
and pushes `.shell-main` to `y=472` with **428px** height. Expected: a full-height
or below-topbar overlay drawer that does not reflow the main pane. The scrim is
present, so the user sees the app dimmed, shifted down and clipped below the
drawer — not an overlay. This is visible in `15-sidebar-overlay-800.png` and
`23-sidebar-overlay-1100.png`.

**Repro:** 800×900 → open the page, click SESSIONS. Measured rail
`{x:0,y:44,w:340,h:428}`, main `{x:0,y:472,w:800,h:428}`.

**Likely cause:** `.session-rail, .rail { position: relative }` in `layout.css`
wins over `@media (max-width:1100px) { .session-rail { position: fixed } }` in
`styles.css` because `layout.css` is imported after `styles.css` (main.tsx order at the time; the order is now set by the lane lists in `styles/index.css`).
Fix the selector or import order; do not just raise the drawer height.

### B2 — Short sessions leave a 260px dead zone above the footer at ≤900px (critical)

At 800×900 with the crew closed (the default at that width), the workspace has
`grid-template-rows: 425.83px 259.92px`. `.session-main` is in row 1; row 2 is
empty. The composer ends at `y=608`, but the footer stays at `y=868`: **260px of
empty app background** below the composer. On longer transcripts the row grows
enough to hide the problem, which is why it is easy to miss.

**Repro:** 800×900, open a short real session
(`?session=f0e1d2c3-0000-4000-8000-000000000003`). Measured composer
`y=472.98–608.07`, footer `y=868`.

**Fix:** In the `max-width:900px` block, target the single-pane state, e.g.
`.session-workspace.is-crew-closed { grid-template-rows: minmax(0, 1fr); }`,
or make the main pane span both rows when it is the only child.

### B3 — Filter shows two clear controls

At 1440, typing into the session filter shows the browser's native search
cancel button (the small X inside the field at x≈238) **and** the custom `CLEAR`
text button at x=257. Both clear the filter.

**Repro:** 1440×900, type "zzz" in the filter. Screenshot `29-filter-empty-1440.png`.

**Fix:** Hide the native control (`input[type="search"]::-webkit-search-cancel-button`)
or remove the custom CLEAR action. Pick one; the native X has the smaller hit
target, so keeping CLEAR and hiding the native X is the more consistent choice.

### B4 — Loading/error states display 0s that contradict the footer

While `/api/sessions/:id` is delayed, the header shows `COST $0.70`,
`MESSAGES 0`, `AGENTS 0`, `TURNS 0` and an empty context ring; the footer shows
`0 / 0 events · 0 turns · cost pending · active`. The same 0s remain on the
"session failed to open" state. This is wrong-state data, not a blank state.

**Repro:** delay `GET /api/sessions/f0e1d2c3-0000-4000-8000-000000000004` by 5s,
or fulfil it with a 500. Screenshots `20-loading-session-1440.png` and
`27-load-error-1440.png`.

**Fix:** Until history has loaded, render `—` (or a skeleton) for messages,
agents and turns, and suppress the context ring; use one source of truth for
cost so header and footer cannot disagree. On error, show the error state only.

### B5 — Selected session can be absent from the sidebar on a deep link

Opening `?session=f0e1d2c3-0000-4000-8000-000000000007` at 1440 loads the
session (header shows the title/id), but the sidebar remains at the top of its
list and no selected row is visible. The session is far below the fold; there is
no indication in the rail of which conversation is open.

**Repro:** open that URL at 1440; screenshots `08-big-session-bottom-1440.png`
and `09-tool-row-1440.png`.

**Fix:** On selection/load, scroll the selected `.session-row` into view with
`block: "nearest"` (after the list paints). Small effect; restores orientation.

## What already looks strong

- The dark, instrument-panel identity is coherent: 1px rules, 2px corners, mono
  metadata, restrained accent colour. It reads as a deliberate product, not a
  default dark theme.
- The draft lifecycle is unusually clear: the empty-state copy explains that
  nothing exists until the first prompt, the cwd is focused on open, and the
  permissions/model/effort dock is readable without a wizard.
- Prose is 14px with 1.66 line-height; tool results, task cards, attachments and
  code blocks are dense but structured well. The user rule (2px right edge) and
  the image thumbnail + metadata chips are nicely composed.
- The minimap is a genuinely useful piece of craft: it never overlays text, it
  has a hover/focus legend, and it follows pane resizes. Focus mode and the
  Ctrl-power hotkey strip are equally thoughtful.
- Settings is well built for its size: a fixed footer, a clear section rail,
  a focus trap, and it still fits comfortably at 800px.
- Keyboard affordances are stronger than average: visible 1px focus rings,
  arrow-key effort selection, the hold-Ctrl session picker, and the `ESC`
  route out of focus mode.
- There is no horizontal page overflow at any tested width; the two responsive
  problems above are height/stacking defects, not width overflow. Normal states
  produced no console errors.

## Bigger ideas (optional, larger than XS/S)

These are clearly beyond the small-fix list; each needs a design/product
decision, not a one-line patch.

1. **Redesign the 800–1100px shell as one compact layout.** The current
   breakpoints create the drawer and dead-zone bugs plus the stranded header
   actions. A deliberate compact mode (drawer, crew, header, minimap, composer)
   would remove three of the top five issues at once.
2. **One stop model.** There are three destructive controls with overlapping
   names: header STOP (kill process), composer STOP TURN, composer STOP ALL. A
   single split button with clearly scoped actions (“turn”, “session + queue”)
   would be safer and less visually noisy. This is a semantics/product call.
3. **Keyboard model for the session list.** With 150 rows every row is a tab
   stop before the user reaches the transcript. Roving focus with arrow keys,
   Home/End and virtualisation would make the sidebar usable without a mouse.
4. **Make the minimap navigable.** Hovering a block could preview its entry and
   clicking could scroll to it; a compact 40px mode could keep it at 800px. This
   would turn a good visualisation into navigation, but it is a feature.
5. **A “comfortable” density option.** The 7.5px labels and 11px composer are a
   deliberate dense aesthetic, but they are at the edge of legibility at 100%.
   A scale that raises the smallest labels and the composer without changing the
   information architecture would be a design-system decision, not a patch.
