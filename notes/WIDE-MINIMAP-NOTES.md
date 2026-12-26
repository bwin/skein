# Wide minimap — implementation and verification

Status: implemented, uncommitted. Ships off by default; no server, model or API
change.

## Behaviour

- **Setting:** Settings → General → **Wide minimap**. Stored as
  `AppSettings.wideMinimap` in `skein.settings` (localStorage), default
  `false`. Only the literal boolean `true` enables it; older saved settings
  normalize to off.
- **Off:** the current rail, exactly 68px wide at desktop (64px at 1100px and
  below), with no labels.
- **On:** a 132px rail using candidate **02 — inline on tall bands** from
  `brand/minimap-2x-labels.html`.
  - Rail 132px; track 124px; surface **122px** (132 − 8px rail padding − 2px
    track border), matching the study's full-width map.
  - Child bands render an inline label only when the **rendered band height**
    is **≥ 12px**. Parent message blocks are never labeled.
  - Label is `type · status`, e.g. `shell · running`, `file · done`,
    `agent · launched`; attachment bands are `image` / `doc` with no status.
  - 7px mono, 600 weight, dark per-type ink, 3px status dot in the status
    colour. Labels are `pointer-events: none`.
  - Short bands stay silent; in window mode most bands are shorter than 12px by
    design, so only tall blocks label.
- **Below 1100px:** even with the setting on, the rail falls back to **64px**
  and labels are `display: none`. The setting stays on, so resizing back above
  1100px restores the wide rail.
- **Applies everywhere:** `SessionView` (main) and all three maps in the crew
  two-subagent mock (`MockCrewTwo`). Every map is the same real
  `SessionMinimap` component; no fork.
- **Crew mock correction:** the parent session keeps its real main `Composer`
  (inert handlers, upload entry points captured by `MockInertComposer`) between
  the parent transcript and footer. The two subagent panes remain header +
  transcript + minimap + footer with no composer. The scenario blurb and
  architecture README now state this rule: session mocks always include the
  main composer; subagent panes never do.

## Files

- `app/src/settings.ts` — `wideMinimap` field, default, normalization.
- `app/src/components/SettingsModal.tsx`, `settings.css` — General toggle and
  note.
- `app/src/components/SessionMinimap.tsx` — `wide` prop, `is-wide` class,
  12px label threshold, type/status label rendering.
- `app/src/components/session-minimap.css` — 132px wide rail, 122px surface,
  label/dot styles, ≤1100px fallback and label hiding.
- `app/src/components/SessionView.tsx` — reads `settings.wideMinimap`, passes
  `wide`.
- `app/src/mock/MockSessionView.tsx` — same setting and prop.
- `app/src/mock/MockCrewTwo.tsx` — same setting and prop on parent + both
  panes; restores the parent composer.
- `app/src/mock/mock-crew.css` — composer wrapper and narrow-width composer /
  parent-footer compaction.
- `app/src/mock/data.ts` — crew scenario wording (`parent composer · inert`).
- `app/README.md` — crew scenario + architecture wording and mock rule.

## Verification

`npm run build` passes (`tsc --noEmit` + Vite). Browser pass used the built app
at `127.0.0.1:4173` with headless Chrome/Playwright.

### Real app

- **Settings:** checkbox first loaded unchecked; `skein.settings` was `null`.
  Enabling + Save wrote
  `{"defaultCwd":"","defaultModel":"","defaultPermissionMode":"acceptEdits","defaultEffort":"","wideMinimap":true}`.
- **Main, 1440×900, on:** rail **132px**, track 124px, surface **122px**;
  labels `agent · done`, `agent · done`, `shell · done`; 3/3 tall bands
  labeled; 0 parent labels; labels inside their bands, not clipped; 0 horizontal
  overflow.
- **Persistence:** reload with the setting saved gave rail 132px and 3 labels.
- **Main, 1440×900, off:** rail **68px**, surface 46px, 0 labels.
- **Main, 800×900, on:** rail **64px**, surface 46px, 3 labels present in the
  DOM but `display: none`; 0 visible; 0 horizontal overflow.
- **Threshold:** the production component on the minimap mock at 1440×900 had
  10 bands: 3 tall (17.67 / 86.64 / 32.91px) and all labeled; 7 short
  (2.98–10.23px) and none labeled. Visible labels: `shell · fail`,
  `agent · done`, `agent · done`.
- **Attachments:** `image` and `doc` labels on 18.23px attachment bands, no
  status suffix.
- **Legend:** still opens on hover, to the left of the rail, opacity 1.
- **Interaction:** clicking the track scrolled to 424; wheel moved it 0 → 210;
  dragging the overlay moved 0 → 90.

### Crew mock

- **1440×900, on:** exactly 3 maps, each **132px** / 122px surface; labels
  4 (parent), 3 (docs), 3 (release); all inside their bands, not clipped.
- **800×900, on:** 3 maps at **64px**, 0 visible labels. Default width 460
  leaves a 340px parent column.
- **Width chips:** 420 / 460 / 520 all hold; pane widths are 420/460/520;
  the two panes stay equal height; 0 horizontal overflow; parent and pane
  footers fit (`scrollWidth === clientWidth`); composer never overflows.
- **Composer:** visible under the parent transcript and above the parent
  footer. At 460 the parent composer is **500×135.09px** with a 472×52.09px
  textarea; at 800/460 it is **340×127.09px**; focus and typing work
  (`hello from the mock parent`). Attach opens no file chooser, Send leaves
  the text unchanged, Stop Turn / Stop All are inert.
- **Independence:** clicking each of the three maps changed only that map's
  scroller (parent 643; docs 384; release 492), never the other two.
- **Network:** 3 requests total (document, JS, CSS), **0 POSTs, 0 `/api/`
  requests, 0 failed requests, 0 responses ≥400, 0 console errors, 0 page
  errors, 0 file choosers**.

### Screenshots

`%TEMP%\opencode\wide-minimap\`:

- `settings.png`
- `main-1440-wide.png`
- `main-1440-standard.png`
- `main-800-wide-fallback.png`
- `crew-1440-wide.png`
- `crew-800-wide-fallback.png`
- extras: `mock-minimap-wide-1440.png`, `mock-attachments-wide.png`

`%TEMP%\opencode\crew-two-subagents\`:

- `1440-default.png`
- `800.png`
- `narrow-420.png`

## Limitations

- Per candidate 02, the map is not readable end to end: bands under 12px stay
  silent, and window mode leaves most bands short.
- The label uses one type word (`doc` for documents) and a short status word;
  the hover legend remains the full key.
- The wide rail takes 132px from the transcript. At 800px the media fallback
  keeps the standard 64px rail.
