<!-- report: {"title":"Neutral utility loaders — verification","blurb":"Size, motion, contrast and reduced-motion checks for the six neutral loader SVGs at 16–64px, including inline and image rendering.","tags":["loaders","verification","accessibility","brand"]} -->
# Neutral utility loaders — verification

Date: 2026-12-01
Page: `file:///C:/work/skein/brand/loaders.html`
Browser: local Chromium 1248 via Playwright (`playwright-core`), DPR 1.
Spend: $0.00 (local rendering only; no paid APIs).

## Files

New:
- `brand/loaders/10-arc.svg`
- `brand/loaders/11-dots.svg`
- `brand/loaders/12-bars.svg`
- `brand/loaders/13-orbit.svg`
- `brand/loaders/14-ring.svg`
- `brand/loaders/15-breathe.svg`

Edited:
- `brand/loaders.html` (intro count, neutral section, ladder rows 10–15, source rows, notes, filecheck list)

Untouched:
- `brand/loaders/01-app-spool.svg` … `09-knot.svg`
- `brand/preview.html`
- `brand/animation/`
- app code

Git: no commit. `git status --short` shows the six new SVGs plus `M brand/loaders.html`; the only other modified file is the pre-existing `M COSTS.md`, which was not touched by this task.

## Page / load

- Cards: 15 (01–09 brand, 10–15 neutral)
- Ladder rows: 15
- Inline ladder SVGs: 75 (15 rows x 5 sizes)
- 8x frames: 4 (existing 02/05/08/09)
- File badge: `files 15/15`
- Requests: 16 total = 1 HTML + 15 standalone SVGs
- Console errors: 0
- Page errors: 0
- Failed requests: 0
- HTTP >= 400 / 404s: 0
- Direct SVG documents: `viewBox="0 0 32 32"`, 0 scripts, 0 external refs, animations running.
- Inline copies structurally match the standalone files (all 6: true).
- Each new SVG uses exactly 2 palette colors; all colors are in `#73b7ff / #eaf4ff / #2a3848 / #8c9bac`.
- Stroke widths: 2.2 / 2.4. Fills only for dots, bars and orbit.

## Inline vs `<img>`

Inline (card SVGs):
- 10 arc: 1 animation, running; frames differ
- 11 dots: 3 animations, running; frames differ
- 12 bars: 4 animations, running; frames differ
- 13 orbit: 1 animation, running; frames differ
- 14 ring: 1 animation, running; frames differ
- 15 breathe: 1 animation, running; frames differ

`<img>` (64 px harness):
- All 6 load at natural size 32 x 32, complete = true
- All 6 frame pairs differ (animation is live through `<img>`)

## Pause / resume and speed

Pause:
- Page state `paused`
- All six new inline SVGs: `playState = paused`, computed `animation-play-state = paused`
- Frame pairs 300 ms apart: identical for all six (static)

Resume:
- Page state `playing`
- All six: `playState = running`, computed `running`
- Frame pairs 300 ms apart: differ for all six

Speed (computed durations, ms):
- 1x / `--dur-mult: 1`: 1300, 1400, 1200, 1600, 1800, 1800
- 0.5x / `--dur-mult: 2`: 2600, 2800, 2400, 3200, 3600, 3600
- 2x / `--dur-mult: 0.5`: 650, 700, 600, 800, 900, 900

## Reduced motion

Playwright `reducedMotion: 'reduce'` (page + inline):
- Opens with `data-motion="paused"`, status `static / reduced motion · 1x`
- Button says `Play`
- All six inline SVGs paused; frame pairs 320 ms apart identical
- Explicit Play -> `playing / override · 1x`, all six running and frame pairs differ

Real preference (`--force-prefers-reduced-motion` + `reducedMotion: 'reduce'`):
- Page opens paused, all six inline static
- Explicit Play runs all six
- All six `<img>` instances static (frame pairs identical)
- Direct SVG navigation: animation paused
- 0 console / request errors

Caveat: Playwright's `reducedMotion` emulation alone reaches the page's inline SVGs but not Chromium's SVG-as-image document. With the real reduced-motion browser flag, `<img>` instances are static. The files themselves carry `prefers-reduced-motion: reduce`.

## Loop seam (64 px)

Frame 0 vs frame 1 period, animations paused and seeked:
- 10 arc: 0 differing pixels, max channel delta 0
- 11 dots: 0 differing pixels, max channel delta 0
- 12 bars: 0 differing pixels, max channel delta 0
- 13 orbit: 0 differing pixels, max channel delta 0
- 14 ring: 0 differing pixels, max channel delta 0
- 15 breathe: 0 differing pixels, max channel delta 0

Independent page-ladder seam check also reports identical for all six.

## Size captures

Exact native captures, integer-position harness built from the same inline markup:
- 16 / 24 / 32 / 64 px for each of the six, dimensions exact (e.g. 16 x 16, 64 x 64).

16 px legibility:
- Strong: 10 arc, 12 bars, 14 ring, 15 breathe
- Weakest: 11 dots (faintest; the dim dot at the trough thins out) and 13 orbit (sparsest; reads as two dots / a colon when frozen, though rotation is clear in motion)
- All six remain identifiable in motion at 16 px.

## Overflow

- 1280: `scrollWidth 1280`, `clientWidth 1280` — no horizontal overflow
- 800: `scrollWidth 800`, `clientWidth 800` — no horizontal overflow
- At 800 the DOM rect scan finds 3 elements outside the viewport: the `<g>` and two `<path>` nodes of the existing 08-twist 8x zoom. They sit inside an SVG with `overflow: hidden` and are clipped; they do not create page scroll. At 1280 the scan finds none.

## Screenshots

All under `C:\Users\dev\AppData\Local\Temp\neutral-loaders\shots\`:
- `sheet-sizes-4x.png` — all six at 16/24/32/64, nearest-neighbour 4x
- `sheet-16px-10x.png` — 16 px test at 10x nearest
- `sheet-seam.png` — start vs end at 64 px with diff stats
- `page-1280.png`, `page-800.png` — full page
- `page-reduced-neutral.png`, `page-reduced-real-neutral.png`
- `size-<name>-16.png`, `-24.png`, `-32.png`, `-64.png` (24 files)
- `seam-<name>-start.png`, `seam-<name>-end.png` (12 files)
- `inline-<name>-a.png` / `-b.png` and `img-<name>-a.png` / `-b.png`
- `img-harness.png`, `img-harness-crop.png`
- `crop-1280-neutral.png`, `crop-1280-ladder-new.png`, `crop-800-neutral.png`, `crop-800-ladder.png`
- `report.json`, `capture-report.json`, `reduced-real.json`, `image-report.json`

## Spend

$0.00. No paid API calls, no remote generation, no network spend.
