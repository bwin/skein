# Context-window ring

Implemented the session header context meter as a thin 24px donut, per
`MODEL-CONTEXT-NOTES.md` §4–§6. Not committed.

## Data

`buildModel()` now returns `context: { used, window, percent, model }`.

- **Used** is the prompt size of the most recent main-thread request:
  `input_tokens + cache_read_input_tokens + cache_creation_input_tokens`,
  taking the last non-`advisor_message` / non-`compaction` entry when
  `usage.iterations` exists.
- Sources, in order: `stream_event` `message_start.message.usage` /
  `message_delta.usage` (outer `parent_tool_use_id` must be empty), then
  `assistant.message.usage` for the main thread.
- Subagent events (`parent_tool_use_id`) and `<synthetic>` model messages are
  ignored.
- **Window** comes only from `result.modelUsage[<last main model>].contextWindow`.
  If that key is missing, the first positive window in `modelUsage` is used.
- `result.usage` is never used for `used`: its top level sums all requests in a
  result segment. A `/context` result (zero usage, cumulative `modelUsage`) can
  refresh the window but cannot reset `used`.
- `percent = used / window * 100`, clamped to 0–100. Missing window → used is
  still shown, no arc. Missing both → track only.

## UI

- New `ContextRing` in the header stats row between `turns` and `crew`.
- Ring: 24px, 2.2px stroke, 24px viewBox; track `#202933`, progress
  `var(--accent)`; `var(--run)` at ≥80%, `var(--fail)` at ≥95%. No number
  inside.
- Hover and focus show a custom `role="tooltip"` panel (`pointer-events:none`)
  with one value line, `44k / 1000k — 4.4%`, and the note “as of the last
  request”. Used without a window reads `44k tokens used` with
  “window unknown — as of the last request”. Window without used reads
  `— / 1000k`. The unknown state says “Context appears after the first
  request”.
- Token and context-window numbers are **k only**, through the shared
  `formatTokens`: `0k`, `0.5k`, `9.4k`, `44k`, `123k`, `1000k`. Never `m`,
  never an exact count. Non-zero values that would round below `0.1k` show
  as `0k` rather than `0.0k`.
- Ring is `role="img"`, `tabIndex=0`, has a value-bearing `aria-label`, an
  `aria-describedby` tooltip, and a 1px `--accent` `:focus-visible` ring.
- CSS lives in the new `app/src/components/context-ring.css`; `styles.css` was
  not touched.

## Verified numbers

Real fixture `fixtures/baseline-2turns.jsonl` through `buildModel`:

- used **43,950** = 10 + 43,820 + 120 (last main request)
- window **1,000,000** (`modelUsage["claude-fable-5-2"].contextWindow`)
- percent **4.395%**, shown as **4.4%**; tooltip
  `44k / 1000k — 4.4%`

All six captured fixtures match their last main-thread assistant prompt
(`concurrent-2` 42,200; `deep-3` 41,800; `background-agent` 41,550;
`long-concurrency` 43,100; `subagent-forwarded` 41,500; `subagent-plain`
41,650), with a 1,000,000 window.

Real on-disk replay (session `…000000000021`, copied to a temp projects dir): used
**43,100** (10 + 37,000 + 6,090), no window; track only, tooltip
`43k tokens used` with `window unknown — as of the last request`.

Synthetic states: 443,830/1,000,000 = **44.4%** blue; 850,000 = **85.0%**
amber; 960,000 = **96.0%** red; unknown and used-without-window have no arc.

Live-source cross-check: in `concurrent-2`, the last main `message_delta`
prompt and `result.usage.iterations` last prompt both equal **42,200**, which is
what `buildModel` returns. A synthetic subagent stream event, a
`<synthetic>` assistant message, and a top-level result usage of 99,999 do not
move the meter.

## Checks

- `npm run build` passes.
- Model harness: 24/24 checks pass, including subagent, synthetic, iteration
  filtering, `/context` non-reset, fallback window, clamped >100%, and a live
  message_start → message_delta sequence.
- Playwright ring harness: **271/271** checks, 0 console errors. Covered all
  states at 1440/1280/1100/800, hover + keyboard focus tooltips, focus ring,
  tooltip bounds, and a 360px wrapped-stats stress case with the tooltip
  centered and inside the viewport.
- Playwright real app: **52/52** checks, 0 console errors, 0 horizontal
  overflow at 1440/1280/1100/800. Attach was stubbed in the browser so no
  `claude` process was resumed (opening attached at the time; since W0.7 it
  does not).
- Screenshots: `%TEMP%\opencode\context-ring\` (`fixture-*`, `normal-*`,
  `warn-*`, `over-*`, `unknown-*`, `nowindow-*`, `app-*`, hover/focus variants).
- The temporary Vite harness files were removed; only the component, CSS,
  model/UI wiring, and this note remain.

## k-only pass (uncommitted)

> Superseded by the 150k/M pass at the end of this note.

All token and context-window numbers now render k-only through the single
shared `formatTokens` in `app/src/format.ts`; the ring, crew rail, focus mode
and tool rows all call it, and there is no second formatter.

- Non-finite/null → `—`; every other value clamps at 0.
- Under 10k: one decimal k, with a trailing `.0` dropped.
- 10k and above: integer k.
- Decision: `1 → 0k` (not `0.0k`). At k resolution a value below 50 rounds to
  zero tenths and reads `0k`; `0` also reads `0k`. `0.1k` starts at 50.
- Outputs: `0 → 0k`, `1 → 0k`, `49 → 0k`, `50 → 0.1k`, `500 → 0.5k`,
  `999 → 1k`, `9_400 → 9.4k`, `9_999 → 10k`, `43_950 → 44k`,
  `123_456 → 123k`, `850_000 → 850k`, `960_000 → 960k`,
  `1_000_000 → 1000k`. No `m`, never an exact count.

`ContextRing` dropped `exactTokens`/`toLocaleString` and the duplicate compact
line. Tooltip states: `44k / 1000k — 4.4%` + `as of the last request`;
`43k tokens used` + `window unknown — as of the last request`;
`— / 1000k` when only the window is known. Ring geometry, tones, focus and
hover behavior are unchanged, and the now-unused
`.context-ring-tooltip-compact` CSS was removed.

Verification: esbuild format harness **31/31** (including rounding boundaries
9,949/9,950/9,999/10,000), Playwright ring harness **156/156** at 1440 and 800,
0 console errors, tooltips inside the viewport, single value line, no compact
element, both warn/over tones and the no-window/no-used states. `tsc --noEmit`
clean and `npm run build` passes. Screenshots:
`%TEMP%\opencode\context-ring-k\shots\`.

## Limitation

Earlier passes saw on-disk replay with no context window. The loader now
resolves one through `app/server/context-windows.mjs` (cache/fallback), so the
`…000000000021` session used for the latest pass shows **43,100 / 1,000,000** and a
4.3% arc. If the cache has no entry for the model, the track-only
used-without-window state still applies.

## Spend

**$0.** No model turns, no cloud calls, no Electron launch. Build, local Vite,
Playwright, and esbuild checks only.

## 150k warn + M formatting (uncommitted)

Supersedes the k-only pass above.

### Thresholds

- Warn tone is now absolute: `used > 150_000` → `is-warn` (`var(--run)`,
  `#e5a84b`). Strict `>` per the request: **150,000 stays accent; 150,001 is
  yellow**.
- `percent >= 95` → `is-over` (`var(--fail)`) stays the higher state and wins
  even above 150k (950,000 / 1,000,000 = 95.0% is red).
- Otherwise `is-normal`, accent.
- `used === null` keeps `is-unknown` and the track-only ring. When used is known
  but the window is not, percent is null: used ≤ 150k stays `is-unknown`
  (accent, no arc), used > 150k takes `is-warn` (still no arc). The threshold is
  about used tokens, so it applies without a window; only red needs a percent.
- Percent, arc geometry, tooltip, aria label and focus behavior are unchanged;
  no inner number was added.
- `context-ring.css` was not changed: `is-warn` already maps to `var(--run)`
  and `is-unknown` already inherits accent.

### formatTokens

`app/src/format.ts` switches to M strictly above 999,000, one decimal, trailing
`.0` dropped:

- `999_000 → 999k`, `999_001 → 1M`, `999_500 → 1M` (was `1000k`)
- `1_000_000 → 1M`, `1_200_000 → 1.2M`, `1_999_999 → 2M`
- Below 1M the k rules are unchanged: `0 → 0k`, `50 → 0.1k`, `500 → 0.5k`,
  `9_400 → 9.4k`, `43_950 → 44k`, `123_456 → 123k`, `999_000 → 999k`
- Non-finite/null → `—`; never a bare exact count.
- Ring tooltip now reads e.g. `44k / 1M — 4.4%` and `150k / 1M — 15.0%`.
  The same formatter feeds aria labels, the crew rail, focus mode and tool
  rows; `ModelSelect`'s product `1M` label was not touched.

### Verified

- `npm run build` passes.
- esbuild formatter harness **42/42**, including 999,000 / 999,001 / 999,500 /
  999,999 / 1,000,000 / 1,200,000 / 1,999,999, the old k boundaries, negatives
  and non-finite inputs.
- Playwright component harness **303/303** at 1440×800 and 800×800 across ten
  states: fixture 43,950/1M (`44k / 1M — 4.4%`, accent), 150,000 (accent),
  150,001 (yellow), 999,000/3M (yellow, `999k / 3M`), 999,999/2M (yellow,
  `1M / 2M — 50.0%`), 1,000,000/1M (red), 950,000/1M (red), unknown, used-only
  43,100 (unknown, no arc), used-only 200,000 (yellow, no arc), window-only 1M.
  Checked aria, tooltip value/note, tone class, arc presence, stroke, dash
  geometry, 24px size, no inner number, hover + keyboard focus, 0 console
  errors, 0 page overflow.
- Playwright real app (standalone server, session `…000000000021`, attach stubbed)
  **22/22** at 1440×800 and 800×800: aria
  `Context: 43k of 1M tokens used (4.3%)`, tooltip `43k / 1M — 4.3%`, accent
  arc, 0 console errors, 0 overflow.
- Screenshots: `%TEMP%\opencode\context-ring-150k-m\shots\`.

### Limitations / decisions

- 150,000 and 150,001 both format as `150k`; the tone boundary is still exact
  because the comparison uses raw `used`.
- Because M begins strictly above 999,000, 999,001–999,999 round to `1M`. That
  follows the stated boundary; nothing in that range renders as `1.0M`.
- 999,500 used to read `1000k`; it now reads `1M`.
- 2,000,000+ stays one-decimal M (`2M`, `10.5M`); no B unit was requested or
  added.

Spend: **$0.**
