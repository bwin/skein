<!-- report: {"title":"Minimap 2× labels — gap hover fix","blurb":"Root cause and verification for a hover target that flipped from a band to its parent message when the pointer crossed a 2px inter-band gap.","tags":["minimap","hover","fix","prototype"]} -->
# Candidate 07 — gap hover fix

File: `brand/minimap-2x-labels.html` (uncommitted; no commit made)
Scope: candidate 07 only. Candidate 06 and the crop clone are untouched.

## Root cause

In 07 the 132px map's `.msg` message block is the hover target. Its 2px
inter-band gaps and 3px padding belong to that block, so crossing a gap
dispatched `pointerover` with the `.msg` as target and applied the message
(header row + message outline) instead of keeping the band.

Reproduced before the fix at 1440×900: `a1-3` → gap → active message `a1` → `a1-4`.

The under-map list rows are contiguous (11px, no gaps), but its wrapper was
still a hit area. Both layers now expose only the message header and the
individual band rows/links.

## Change

CSS (lines 417–431):

- `.rail-col .rail-wrap.is-under .msg { pointer-events:none }`
  - `.rail-col .rail-wrap.is-under .msg .band { pointer-events:auto }`
- `.rail-col .band-list.is-under .list-body`,
  `.list-group`, `.group-bands` → `pointer-events:none`
  - `.msg-row`, `.band-row` → `pointer-events:auto`

JS (lines 1634–1656, `addUnderList` rail hover):

- Tracks the last hovered band. When a rail pointer event has no band/message
  target (the transparent gap), it applies `hovered || pinned` instead of
  falling back to `pinned`/null.
- `pointerleave` clears the hovered id and restores the pinned row.

Behaviour choice for the pure gap: **keep the last band highlighted**. It is
the less jarring option and produces no message highlight or message header
highlight. In the list's 2px inter-group gap, highlights clear (also no
message highlight); rows are otherwise contiguous.

No geometry, gap, row height, label text, outline style, link target or
transcript target was changed. The crop clone keeps its original
`pointer-events` values (`cropBandRow: none`, others `auto`).

## Verification

Headless Chromium 159 (Playwright), viewports 1440×900 and 800×900.

Mouse path: start at the centre of rail band `a1-3`, move down 1px at a time to
the centre of `a1-5`, sampling every step. 30 steps per viewport.

| viewport | step | pointer target | active band | active message | active list row |
|---|---|---|---|---|---|
| 1440 | y225.23 start | `.band.is-search.is-fail` | `a1-3` | — | `a1-3` |
| 1440 | y236.23 gap 3–4 | `.map` | `a1-3` | — | `a1-3` |
| 1440 | y237.23 gap 3–4 | `.map` | `a1-3` | — | `a1-3` |
| 1440 | y238.23 band 4 | `.band.is-file.is-queue` | `a1-4` | — | `a1-4` |
| 1440 | y248.23 gap 4–5 | `.map` | `a1-4` | — | `a1-4` |
| 1440 | y249.23 gap 4–5 | `.map` | `a1-4` | — | `a1-4` |
| 1440 | y250.23 band 5 | `.band.is-shell.is-done` | `a1-5` | — | `a1-5` |
| 800 | y327.73 start | `.band.is-search.is-fail` | `a1-3` | — | `a1-3` |
| 800 | y339.73 gap 3–4 | `.map` | `a1-3` | — | `a1-3` |
| 800 | y340.73 band 4 | `.band.is-file.is-queue` | `a1-4` | — | `a1-4` |
| 800 | y351.73 gap 4–5 | `.map` | `a1-4` | — | `a1-4` |
| 800 | y352.73 band 5 | `.band.is-shell.is-done` | `a1-5` | — | `a1-5` |

- Message-active steps across the whole path: **0/30 at 1440, 0/30 at 800**.
  Band-active steps: 30/30, so the gap keeps the last band rather than clearing.
- List 2px inter-group gap (`a1-7` → `u2` header, y676.03 / y778.53):
  no active row or message; `elementFromPoint` is `.band-list.is-under`,
  not `.msg-row`/`.list-group`.
- List indent left of the band rows: no active row or message.
- Header-only hover: `a1` message active + `a1` list row active, no band active.
- Rail message body (the amber area outside the bands): keeps `a1-2`, no
  message active.
- Hover path does not scroll the transcript (`pane-body.scrollTop` stays 0).
- Reflow: rail, list, list body, every rail band rect and every list row rect
  are identical before and after the hover path, at both viewports.
- Click header → transcript target `a1`; pane scrollTop 0→100 (1440), 0→150 (800).
- Click band `a1-4` → target `a1-4`, band and row active; pane scrollTop 10 (1440), 53 (800).
- Keyboard: focus `a1-5` band → active; Enter → target `a1-5`.
  Focus `u2` header → message active; Enter → target `u2`.
  Tab from `a1` header → `a1-1` band.
- Candidate 06: element screenshots are byte-identical to HEAD at both
  viewports (diffPixels 0; SHA-256 prefixes `ee78397b71f65c15` at 1440 and
  `89623a713e74e3a0` at 800). Computed pointer-events in 06 remain `auto` for
  `.msg`, `.band`, `.band-row`, `.list-body`.
- 0 console errors, 0 page errors.
- 0 horizontal overflow: document scrollWidth = clientWidth at 1440 and 800.

## Screenshots

- `candidate-07-gap-hover-1440.png` — candidate 07, pointer held in the 2px
  rail gap after `a1-3`; `a1-3` remains outlined/active, no message outline.
- `candidate-07-gap-hover-800.png` — same state at 800×900 (extra).
- `candidate-07-gap-hover-1440-viewport.png` and `-800-viewport.png` — full
  viewport versions (extra).
