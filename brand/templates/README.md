# Brand page template

`brand-page.html` is the reference shell for a Skein brand study. It is a complete,
standalone page, not a manifest entry: it lives in `brand/templates/`, so
`node brand/check-index.mjs` ignores it.

Copy it, keep the two-layer split, and replace the sample study content with your
own. If you move the copy up into `brand/`, add it to the `window.PROTOTYPES`
manifest or `check-index` will fail. The point is that the study and the product
never share a palette by accident.

## The two layers

**Study chrome — light.** The masthead, hero, study headings, tags, stage bar,
stage canvas, study note, recommendation and footer use `--chrome-*` tokens on a
warm paper page (`#f4f1ea`). The stage canvas is raised paper (`#f0ece3`); the
stage bar is `#ebe6dc`.

**In-app mock — dark; do not lighten.** The session frame, header stats,
transcript, tool rows, composer, minimap, permission modals/cards, queues, sheets
and ledgers keep the product palette. They are scoped to `.stage-app`, which
alone declares `--app-*` and `color-scheme: dark`. Nothing inside it inherits the
light chrome ink.

| Token | Value | Use |
|---|---|---|
| `--chrome-paper` | `#f4f1ea` | page background |
| `--chrome-paper-raised` | `#ebe6dc` | stage bar, raised cards |
| `--chrome-paper-soft` | `#f0ece3` | stage canvas |
| `--chrome-paper-deep` | `#e5ded1` | inset washes |
| `--chrome-ink` | `#1b1a17` | headings, primary page text |
| `--chrome-ink-soft` | `#3f3a32` | secondary page values |
| `--chrome-muted` | `#5f5a51` | body copy |
| `--chrome-faint` | `#6b6459` | labels and metadata |
| `--chrome-rule` | `#d6cfc2` | strong rules and borders |
| `--chrome-rule-soft` | `#e2dbcf` | quiet dividers |
| `--chrome-rule-strong` | `#bdb3a2` | hover borders, ticks |
| `--chrome-accent` | `#2a628f` | accent text, focus ring (AA on paper and raised paper) |
| `--chrome-accent-soft` | `#e6eef4` | accent tag surface |
| `--chrome-amber` | `#8a5a10` | study numerals, run tags |
| `--chrome-fail` | `#9e3d3d` | baseline/failure chrome |
| `--chrome-done` | `#2f6b4a` | pass/done chrome |
| `--chrome-async` | `#5b4a8a` | async chrome |

App tokens (inside `.stage-app` only): `--app-bg #080b0f`, `--app-panel #0c1117`,
`--app-line #1d2833`, `--app-text #e8eef6`, `--app-muted #8c9bac`,
`--app-accent #73b7ff`, `--app-run #e5a84b`, `--app-done #59c98b`,
`--app-fail #f07171`, `--app-async #b39cff`, plus the panel/line/text aliases
used by the mock.

## Sticky study navigation

The `.jump` bar is sticky (`position: sticky; top: 0; z-index: 30`) and is a
direct child of `.page`, not of the masthead. Keep it outside the header or the
header will scroll it away. The masthead itself is never sticky.

The bar can wrap at narrow widths. A small script measures its rendered height
and writes `--jump-offset` on the root; study sections and the stage use
`scroll-margin-top: calc(var(--jump-offset, 74px) + 10px)` so a jump link lands
the heading below the bar instead of under it. If you copy only the CSS, keep
that script or replace it with a fixed offset per breakpoint.

## Agent checklist

- `file://` only. No network requests, uploads, POSTs, fonts, images or external
  assets.
- Preserve `<meta charset="utf-8">`.
- Use `--chrome-*` for study copy and the page controls. Use the `.stage-app`
  scope and `--app-*` for every piece of product UI.
- Never lighten an in-app surface: session frame, header, transcript, tool rows,
  composer, minimap, permission modals/cards, queues, sheets, ledgers.
- A main-session mock always includes its composer. A subagent pane may omit it
  only when explicitly requested.
- Use the same transcript renderer and behaviour for main and subagent views.
- Hover and keyboard-focus reveals must not reflow. Use a reserved slot, an
  absolute overlay or a popover.
- No dead controls. Local interactions must work or be visibly disabled.
- Verify at 1440 × 900, 900 × 900, 800 × 900 and 480 × 400: 0 console, page and
  request errors; 0 horizontal page overflow; no clipped controls.
- Measure rendered colours (`getComputedStyle`) rather than reporting a
  declaration as the visible result.

## Verification used for this template

- Opened via `file://` in Chromium.
- No console, page or request errors; no failed requests.
- No horizontal overflow at 1440 / 900 / 800 / 480.
- Screenshots were taken at 1440 and 480 px wide; they are not part of the
  repository.
- `node brand/check-index.mjs` still reports the manifest count unchanged.
