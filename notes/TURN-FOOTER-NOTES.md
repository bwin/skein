# Turn footer (02H) — production notes

Built the chosen **02H split footer** into the production session transcript. No commit; the
working tree is left uncommitted. No model/API spend: verification used local pages, local
`/api/sessions` reads, and one Playwright route interception with fake result events.

## What shipped

One footer follows the last root entry of every assistant turn (the last assistant text, tool or
task entry before the next user prompt). User turns and nested branch transcripts never get one.

```
claude · fable-5.2 · medium                                    42s · 14:32 · $0.12
─────────────────────────────────────────────────────────────────────────────────────
```

- Left: provider, short model, applied effort.
- Right: duration, finished time, per-turn cost.
- 9px mono, values subordinate to 14px prose.
- 22.5px reserved slot: 8px top padding + 1px rule + 13.5px line.
- Hidden at rest with `opacity: 0; visibility: hidden`; hover/focus sets `data-revealed="true"`.
  The slot stays in layout in both states, so the reveal never reflows.
- Hover is resolved by pointer position inside the turn (first entry through the footer), not
  only by the element under the pointer. The message, the margin before the footer and the empty
  footer slot are one continuous hover target; the footer appears when the slot alone is hovered.
  The turn's first entry bounds the top, so a user message above it never reveals the next turn.
- The footer has no `data-mm-*` attribute and the reveal only changes `data-revealed`; the
  minimap's mutation filter does not watch it.
- No wrapper elements were introduced around turns. `.entry-list` still has the same direct
  children (entries plus one footer element), which keeps `SessionMinimap` measurement intact.

### Files

- `app/src/model.ts` — `TurnFooter`, `TimedReplayEvent`, `shortenModelName`, `buildTurnFooters`.
- `app/src/components/Transcript.tsx` — footer rendering, turn stamping, pointer-position hover and focus.
- `app/src/components/SessionView.tsx` — applies settings effort, `startedAt`, and `loaded.events`
  to `buildTurnFooters`, then passes the result to the root `Transcript`.
- `app/src/components/turn-footer.css` — new; split layout and reserved slot.
- `TURN-FOOTER-NOTES.md` — this file.

No changes to `SessionMinimap.tsx`, `session-minimap.css`, mocks, brand files, server files,
`DraftView.tsx`, `Composer.tsx`, `EffortControl.tsx` or `ContextRing.tsx`.

## Data rules as implemented

`buildTurnFooters(model, loaded.events, { effort, startedAt })` returns one record per maximal root
assistant run. `entry.order` indexes the same `loaded.events` array `buildModel` ran on.

| Field | Rule |
| --- | --- |
| provider | always `claude` |
| model | last main-thread assistant `message.model` in the turn; skips child/sidechain, `<synthetic>`, `isApiErrorMessage`, and `madeBy` values other than `model` (advisor/compaction). Shortened by stripping `claude-`, dropping a trailing 8-digit date, and joining the last two adjacent numeric segments with a dot (`fable-5-2` → `fable-5.2`). Missing/synthetic → `—`. |
| effort | `SessionView.settings?.applied?.effort`; blank/unavailable → `—`. One applied value for the session, no invented per-turn history. |
| duration | the turn's real `result.duration_ms`; no result → `—`. |
| cost | delta of cumulative `result.total_cost_usd`; first real result uses its full total; unknown/negative delta → `—`. |
| finished | `state.startedAt + loaded.events[i].t` for the result event; missing result/timestamp → `—`. |

The loader's on-disk result is `uuid: imported-result-*` and contains a **session-wide** cost and
duration. It is deliberately ignored for all per-turn values, so an on-disk replay shows model and
effort but `—` for duration, finished and cost. This is the required behaviour: a missing value stays missing.

## Data availability in the requested sessions

| Session | Assistant turns / footers | Model | Effort | Duration · finished · cost |
| --- | ---: | --- | --- | --- |
| `…000000000011` | 1 / 1 | `fable-5.2` | `medium` | `— · — · —` |
| `…000000000004` | 4 / 4 | `fable-5.2` | `medium` | `— · — · —` |
| `…000000000013` | 124 / 124 | 118 × `fable-5.2`; 6 × `—` | `medium` | `— · — · —` |

Notes:

- `…000000000011` has four `user` rows on disk but three are tool results. It is **one** assistant turn,
  so one footer is correct.
- `…000000000004` has four user prompts and four assistant turns. The attachment turn (image +
  `harvest-list` file) gets its footer after the assistant reply; no footer follows a user row.
- `…000000000013` has 124 maximal assistant runs and 124 footers. The six `—` models are the turns whose
  only assistant message is a `<synthetic>` “service overloaded” error, correctly skipped. The
  session header reports 132 turns; 124 of those turns have an assistant transcript run. All
  historical metrics are `—` because the payload has only the loader's synthetic result.
- None of the three on-disk payloads contains a real per-turn result.

### Real-result path (local probe, not committed)

A Playwright route interception replaced the `…000000000004` history with four real result events
(cumulative totals `0.2 / 0.5 / 0.55 / 0.9`, durations `42000 / 72000 / 1000 / 3000 ms`). The app
rendered:

| Turn | Model | Duration | Finished | Cost |
| --- | --- | --- | --- | --- |
| 0 | `opus-5.5` | `42s` | `18:32` | `$0.20` |
| 1 | `fable-5.2` | `1m 12s` | `18:33` | `$0.30` |
| 2 | `sonnet-4.5` | `1s` | `18:33` | `$0.05` |
| 3 | `fable-5.2` | `3s` | `18:33` | `$0.35` |

`datetime` matched `startedAt + t` for every turn. The probe also injected a sidechain child, a
`<synthetic>` message, an `advisor` message, a `compaction` message and a plain child message after
the valid `opus` model; the footer still showed `opus-5.5`, proving the skip rules. The loader's
synthetic `$0.700000` session total did not leak into turn 3 (`$0.35`, the real delta).

## Rendered measurements (1×, measured in Chromium 156)

### 1440×800

- Transcript scroller: 772px content width (left edge 300px).
- Footer: `x=326`, width **720px**, height **22.5px**.
- Left group 652.03px, right group 51.97px for the all-dashes state.
- Prose: 14px / 23.24px line-height; footer: 9px / 13.5px, letter-spacing 0.315px.
- Rule: 1px `rgb(28, 38, 49)`; provider `rgb(83, 100, 117)`, model `rgb(184, 200, 215)`,
  effort `rgb(138, 156, 174)`, duration `rgb(127, 145, 162)`, finish `rgb(113, 131, 148)`,
  cost `rgb(199, 213, 226)`.

### 800×800

- Transcript scroller: 736px content width (left edge 0); `@media (max-width: 900px)` uses 18px
  transcript padding instead of 26px.
- Footer: `x=18`, width **700px**, height **22.5px**.
- Left group 632.03px, right group 51.97px for the all-dashes state.
- Same type and color values; no clipping in the 1440/800 cases.

### Narrow widths

Checked 600, 520, 420 and 360px with the footer visible/hovered. The footer keeps its 22.5px
height and never adds page or scroller horizontal overflow. At 420px the full left values still
fit; the split compacts with reduced separator padding below 520px and clips/ellipsizes rather than
pushing content out. Screenshot: `narrow-420-hover.png`.

### No reflow

Hover measured in content-space before and after the footer reveal:

| Case | Next-turn top before → after | Page height | Scroll height |
| --- | --- | --- | --- |
| `…000000000004`, 1440, turn 0 | `188.96875 → 188.96875` (Δ 0.0) | `800 → 800` | `1375 → 1375` |
| `…000000000004`, 800, turn 1 | `794.734375 → 794.734375` (Δ 0.0) | `800 → 800` | `1375 → 1375` |
| `…000000000013`, 1440, turn 40 | `33968.140625 → 33968.140625` (Δ 0.0) | `800 → 800` | `115231 → 115231` |
| `…000000000013`, 800, turn 40 | `34240.234375 → 34240.234375` (Δ 0.0) | `800 → 800` | `116269 → 116269` |

Focus measure on `…000000000011` (focusing the task card's focus button): scroll height `1021 → 1021`,
footer top `934.796875 → 934.796875`, footer height `22.5 → 22.5`, page height `800 → 800`.

Hovering turn 40 on the 8,486-event `…000000000013` session produced **0** `data-minimap-*` attribute
mutations over 400ms. The footer reveal does not trigger a minimap remeasure.

### Hover bridge (gap and footer slot)

The first pass revealed only when the element under the pointer carried `[data-turn]`. The last
entry's bottom margin (14px after a text entry, 15px after a task card, 5px after a tool row) and
the concealed 22.5px footer slot carried no turn, so crossing the margin hid the footer, and a
footer that was already hidden could not catch the pointer. The 160ms fade-out masked this only
when the pointer moved quickly.

The current pass resolves the hovered turn from the pointer's viewport y position:

- binary-search the footer bottoms; the first footer at or below the pointer is the turn's footer;
- walk back over siblings with the same `data-turn` to find the turn's first entry top, so a user
  message or the gap above it stays out of the turn;
- reveal that turn from any entry, the margin, or the footer slot, and conceal the previous one.

`pointermove`/`pointerleave` replace `pointerover`/`pointerout`. Focus/blur keeps its own reveal,
so keyboard navigation and the pointer do not cancel each other. No CSS geometry changed: the
slot, rule, padding, gaps, page height and scroll height are identical at rest and revealed.
Measured gaps: text 14px, task card 15px, tool row 5px; footer height 22.5px in all cases.

Verified on `…000000000004` (1440, 800) and `…000000000013` (1440, 124 footers, tall 595px turn 40):

- message → gap → footer never hides; the gap and footer slot also reveal from rest;
- approaching the footer from below reveals it; crossing to the next turn hides the previous one;
- hovering a user message does not reveal the next assistant footer;
- 0 layout/scroll-height changes, 0 minimap geometry mutations, 0 console errors/overflow;
- 53/53 assertions in `%TEMP%\opencode\turn-footer-gap\verify.mjs`.
- Screenshots: `%TEMP%\opencode\turn-footer-gap\` — `1440-gap-hover.png`, `1440-footer-hover.png`,
  `800-gap-hover.png`, `1440-long-turn40-gap.png`.

## Tests run

- `npm run build` in `app/` — passed (TypeScript + Vite).
- `verify.mjs` — **242/242**: 3 sessions × 1440/800 structure, footer count vs assistant-run count,
  no user/nested footers, minimap hooks, overflow, 9px/22.5px/pad/rule/line values, hover and focus
  reveal, footer-over-footer persistence, hide-on-leave, no-reflow deltas, branch expansion, long
  session sample turns, and 0 console errors.
- `verify-metrics.mjs` — **34/34**: injected real results, model/effort/duration/cost/finished,
  cumulative cost deltas, skip rules, hidden slot, hover reveal.
- `verify-edge.mjs` — **26/26**: focus-mode overlay with no footer, Escape close, root footer intact;
  600/520/420/360 no-overflow checks.
- Total: **302/302** passing assertions, 0 console errors, 0 overflow.

Harness files and full JSON reports are in `%TEMP%\opencode\turn-footer-app\`:
`verify.mjs`, `verify-metrics.mjs`, `verify-edge.mjs`, `measure.mjs`, `focus-measure.mjs`,
`verify-report.json`, `verify-metrics-report.json`, `verify-edge-report.json`.

### Screenshots

`%TEMP%\opencode\turn-footer-app\`:

- `tools-1440-rest.png`, `tools-1440-turn0-hover.png`, `tools-1440-branch-open.png`
- `tools-800-rest.png`, `tools-800-turn0-hover.png`, `tools-800-branch-open.png`
- `text-1440-rest.png`, `text-1440-turn0-hover.png` … `text-1440-turn3-hover.png`
- `text-800-rest.png`, `text-800-turn0-hover.png` … `text-800-turn3-hover.png`
- `long-1440-rest.png`, `long-1440-turn40-hover-2.png`, `long-1440-turn8-hover-2.png`
- `long-800-rest.png`, `long-800-turn40-hover-2.png`
- `probe-metrics-rest.png`, `probe-metrics-hover.png`
- `focus-mode-1440.png`, `narrow-420-hover.png`

## Limitations / things to know

- **On-disk history has no per-turn results.** All historical footers show `—` for duration,
  finished and cost. Real values appear only for turns that have a real (non-`imported-result-*`)
  result event, which in practice means live turns; the local probe proves that path.
- **Effort is session-level.** The footer repeats the applied effort for every turn. There is no
  per-turn effort history in the data and none was invented.
- **Synthetic detection is a uuid contract.** `imported-result-*` is the loader's marker. If the
  loader changes that uuid, the synthetic result would need to be identified another way.
- **Focus reveal needs a focusable descendant** (task controls, links). The footer itself is not a
  tab stop, and at rest `visibility: hidden` removes it from the accessibility tree. Hovering or
  focusing a turn control reveals it. Hover no longer relies on the 160ms hide fade to cross the
  reserved gap: the gap and footer slot are part of the turn's hover span.
- **Cost uses the existing `formatCost` policy** (rounds up to the cent). A zero delta reads
  `$0.00`; a missing result reads `—`.
- **The 22.5px slot is intentionally blank at rest.** That is the reserved space that makes the
  reveal non-reflowing; it is not a missing footer.
- **No pin.** 02H is hover/focus only in production; the brand mock's pin affordance was not added.
- **Mocks are unchanged.** The mock gallery and branch/focus transcripts do not receive footers;
  only the production root `SessionView` passes them.
- **Parallel minimap work.** The minimap perf pass is a separate, already-committed change by
  another writer. This footer work does not modify it; verification used that committed version and
  confirmed the no-`data-mm`/no-watched-attribute contract above.

Uncommitted changes for this task: `app/src/model.ts`, `app/src/components/Transcript.tsx`,
`app/src/components/SessionView.tsx`, `app/src/components/turn-footer.css`, and this notes file.
