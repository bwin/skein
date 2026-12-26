# Columns — a tileable animated background for Skein

A standalone canvas motion study: 32 evenly spaced columns of vertical capsules on Skein's
`#080b0f` field. Every capsule in every column has the **same vertical gap**, columns drift at
**unique speeds** with no temporal loop, and the tile repeats seamlessly on both axes.

Everything here is local, dependency-free, and was produced for **$0**. No app code was
changed and nothing was committed.

## Files

| File | What it is |
|---|---|
| `brand/animation/columns.html` | Standalone demo + controls. No libraries, no network requests. |
| `brand/animation/columns-page-*.png` | Older page screenshots; may pre-date the latest gap/speed pass. |
| `brand/animation/columns-tile.png`, `columns-tiled-2x2.png` | **Legacy** exports from the earlier 10 s integer-cycle version. The page no longer links them. |
| `brand/animation/columns-1024x512.webm` | **Legacy** 10 s export from the earlier version. Not regenerated. |

The page links only to these notes now; it is intended to be embedded live, not exported as
video. Open `brand/animation/columns.html` directly, or run:

```powershell
python -m http.server 4173
# http://localhost:4173/brand/animation/columns.html
```

## Reference measurements

The supplied reference image is 1069×269 with 42 visible columns:

| Measurement | Reference |
|---|---:|
| Tile height | 269 px |
| Vertical gap between capsules | **17 px** |
| Gap as a fraction of height | **6.32%** |
| Gap occurrences at 17 px | 93 of ~115 measured |
| Capsules per column (merged across the wrap) | mostly 4–5 |
| Median capsule height | 59 px = 21.9% of the tile |

The animation now uses one global `GAP = 17 / 269`:

- 2–5 capsules per column, weighted toward 4–5 (2: 5%, 3: 17%, 4: 48%, 5: 30%).
- Heights take `1 − count × GAP`, split by seeded weights.
- The wrap gap is the same 6.32%; there is no column with a different gap.

## Palette

The field is always `#080b0f`. **Colors** switches between seven capsule sets; the field never
changes. The old PNG/WebM exports still use the Skein set but are from the previous geometry.

| Set | Tones (dark → light) | 32-column counts |
|---|---|---:|
| **Skein** | `#2a3948` · `#8c9bac` · `#73b7ff` · `#eaf4ff` | 21 / 8 / 2 / 1 |
| **Original** | `#15212b` · `#204651` · `#55c89d` · `#8df9a2` · `#309d8e` | 10 / 8 / 6 / 5 / 3 |
| **Ember** | `#2b2014` · `#6b451c` · `#b06a24` · `#e5a84b` · `#f3d7a6` | 10 / 8 / 6 / 5 / 3 |
| **Iris** | `#211b33` · `#4c3d7a` · `#7a63c4` · `#b39cff` · `#ddd2ff` | 10 / 8 / 6 / 5 / 3 |
| **Moss** | `#1b2412` · `#3f5520` · `#6f8c33` · `#a6c45a` · `#d7e8a6` | 10 / 8 / 6 / 5 / 3 |
| **Rust** | `#2a1515` · `#5e2424` · `#9c3b3b` · `#d96464` · `#f0b0b0` | 10 / 8 / 6 / 5 / 3 |
| **Pastel** | `#c9a7ad` · `#a9b8a3` · `#b3a8c9` · `#d9c9a3` · `#9fb8c9` | 8 / 7 / 6 / 6 / 5 |

**Fill** has two modes:

- **Column** — one colour per column; bright columns are kept from touching.
- **Per bar** — the bag is scaled to all ~131 capsules and shuffled, so a column can contain
  several tones. The reference mixes colours inside columns (34 of its 42 columns).

Swatch counts read `cols` in Column fill and `bars` in Per bar fill.

## Geometry

| Constant | Value |
|---|---|
| Columns | 32 |
| Column pitch | `tileW / 32` — 32 px at 1024, 40 px at 1280, 30 px at 960 |
| Capsule width | `pitch × 0.52` — 16.64 px at 1024×512 |
| Capsule radius | `capsuleWidth / 2` |
| Global vertical gap | `17 / 269 = 6.32%` of tile height |
| Capsules per column | 2–5 (seeded; mostly 4–5) |
| Capsules in the current seed | 131 |
| Seed | `0x5C3E17` |

The horizontal grid is exact: capsule centres sit at `(i + 0.5) × tileW / 32`, so the left and
right outer margins are equal half-gaps. 32 divides all three demo tile widths (1024, 1280,
960) without a fractional column.

The vertical direction is periodic with period `tileH`. For each capsule the renderer draws
the shape at `y` **and** at `y − tileH`, clipped to the tile. A capsule crossing the bottom edge
therefore has its other half at the top; the straight clipped edges meet when the tile is
stacked. The static tile can bisect a capsule at its edge — that is what makes the repeat
seamless.

## Motion

Each column gets one of **32 unique speeds**, drawn from a shuffled rank list:

- Range: `0.035–0.365` cycles/s (at 512 px tall: ~18–187 px/s).
- Minimum difference between neighbours and alternating columns in the shipped seed:
  **0.0213 cycles/s** (~11 px/s at 512 px). No two columns share a speed.
- Direction (±) and phase are independent per column.
- The speed slider multiplies elapsed time by 0.25–2×.

There is **no temporal loop**. `phaseMs` grows continuously and each column advances by
`speed × seconds`; the tile only repeats spatially. This is deliberate: a 10 s integer-cycle
loop could only offer eight signed speeds, which made alternating columns visibly sync. The
page is meant to run as an app background, not as a seamless video export.

```text
offset = ((phase + speed × t) mod 1) × tileH
```

## Center view

**Center view** is a built-in reading preview: how the field behaves behind a transcript
column.

- The canvas switches to the same 2×2 half-size tiling as the proof — full stage width, no
  seam guides — so the capsules are half size.
- A centered box covers **50%** of the stage width and the full stage height, filled with
  `#080b0f`.
- Both vertical edges fade over **24px** with a CSS mask.
- Inside is static placeholder content: session header, title/meta skeleton, body lines, a tool
  card, an agent card and a composer bar. It is not interactive.
- Opacity applies to the canvas only; the content box stays opaque.
- `?export=1&view=reading` captures it. At narrow stages the agent card and some body lines
  drop out so nothing clips.

## Controls and capture API

The demo has: pause/play, 0.25–2× speed, 0–100% opacity (default 100%), tile presets,
seven colour sets, Column/Per bar fill, Center view, 2×2 proof, static frame, and reduced
motion. Switching any control preserves the current phase and run state.

```js
window.__columns.seek(12000);       // absolute ms of drift, no loop wrap
window.__columns.play();
window.__columns.pause();
window.__columns.proof(true);
window.__columns.tile('1280x720');
window.__columns.palette('rust');   // skein | original | ember | iris | moss | rust | pastel
window.__columns.fill('bar');       // column | bar
window.__columns.view('reading');   // full | reading
window.__columns.opacity(55);       // 0–100
window.__columns.setSpeed(2);
window.__columns.state();           // gaps, heights, speeds, phases, palette, fill, view…
```

`?export=1` hides the page chrome and makes the canvas fill the viewport for exact-pixel
captures. `?export=1&proof=1` does the same in 2×2 proof mode. Both pause by default. Add
`&palette=rust`, `&fill=bar`, `&view=reading` or `&opacity=55` for a specific state.

## Embedding

The page is self-contained. For an in-app background, take the IIFE's drawing path —
`buildColumns()`, `drawTile()`, `resizeCanvas()`, `tick()` — and point it at a fixed
`<canvas>` with `pointer-events:none`. Keep the tile aspect or the capsules stretch.

Minimum checklist:

1. `COLS = 32`, `BAR_RATIO = 0.52`, `GAP = 17/269`, `SEED = 0x5C3E17`.
2. Size the backing store as `cssPixels × min(devicePixelRatio, 2)`.
3. Recompute only on resize; no layout reads per frame.
4. Pause the RAF loop on `visibilitychange` and reduce-motion.
5. Keep the canvas aspect at the tile aspect.

The old WebM/tile links were removed from the page; those files are legacy and not part of the
current motion.

## Performance

Measured in Chromium on this machine, 1280×900 viewport, canvas 1198×599 CSS px:

| Setting | Frame timing | CPU (browser process tree) |
|---|---|---:|
| DPR 1 | avg 16.62 ms, median 16.70, p95 16.80 | 29–34% of one core |
| DPR 2 | avg 16.65 ms, median 16.70, p95 16.80 | 31–37% of one core |

That is a stable 60 fps. CPU is the sum of the Chrome process tree, roughly 4% of an 8-core
machine. A headed run on an entry-level graphics card showed ~9.5% 3D-engine utilization while playing.

The renderer only touches the canvas in the RAF loop; each capsule is two `roundRect` fills
(the current copy and one tile up). No shadow, blur, filter or offscreen pass.

## Exact verification

- **Global gap:** all 131 capsules in all 32 columns report the same gap; the set of unique
  gap values is exactly `['0.06320']`. Heights + gaps sum to `0.9999–1.0001` (rounding).
- **Density:** counts `[4,4,4,4,4,4,5,5,4,4,3,3,4,4,4,4,4,5,5,5,4,5,2,4,4,4,5,4,4,3,5,4]`;
  131 capsules total.
- **Speeds:** 32 unique values from 0.035 to 0.365 cycles/s; minimum adjacent and alternating
  difference `0.02129` cycles/s; zero duplicate speeds.
- **Center view:** panel `599 / 1198 = 50%`, stage height, 24px mask; at 800 panel `371 / 742`.
- **Layout:** 0 horizontal overflow at 1280, 800 and 420; 0 console/page errors.
- **Tiling:** the vertical wrap and horizontal half-gaps are unchanged; the static 2×2 proof
  still shows continuous cut edges.

## Taste review

- **Density.** 131 capsules over 32 columns (reference: 157 over 42). If it feels busy behind
  content, reduce the 5-capsule share; if sparse, raise it.
- **Gap.** 6.32% is measured, not tuned. A larger gap reads calmer; a smaller one denser.
- **Speed.** 0.035–0.365 cycles/s with unique speeds. Lower the max to calm the field; the
  lack of a temporal loop is intentional.
- **Colour balance.** Skein: 21/8/2/1. Five-tone sets: 10/8/6/5/3. Pastel: 8/7/6/6/5.
  The dark inks (~1.2:1) are intentional mass.
- **Center view.** The 50% panel and 24px fade are fixed; the placeholder content is generic.
  The half-size bars match the proof, so the preview is calmer than the real background.

## Spend

**$0.** No paid APIs, no downloads, no new packages. Chromium, Playwright, Python/Pillow and
the local ffmpeg build were already present. Work is left uncommitted.
