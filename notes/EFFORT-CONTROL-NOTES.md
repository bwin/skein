# Fixed-step effort control

Implemented 2026-12-01. The three native effort `<select>`s are now one shared
six-step rail. No commit was made. Behavior data is unchanged: blank is the CLI
default and the five levels are `low`, `medium`, `high`, `xhigh`, `max`.

## Control

`app/src/components/ui/EffortControl.tsx`. Its stylesheet `app/src/components/effort.css` did not move.

- **Six fixed steps**, left to right: CLI default, low, medium, high, xhigh, max.
  CLI default is step 0, exactly as the select it replaces. There is no
  free-form value, no drag value and no decimals.
- **Filled rail:** the tinted portion runs from the leading edge through the
  selected step. All six segments are equal width, so the fill edge lands on the
  selected segment's right edge at every value. The selected step also gets a
  brighter background and a 2px `--accent` underline.
- **Readout:** a fixed-width, right-side mono label with the full level name
  (`CLI default`, `Medium`, …). It is ellipsized for long custom values; the full
  text is in its shared `Tooltip`.
- **Wording is data.** The short words beside the bars come from `words`
  (default `EFFORT_WORDS_TERSE`: `lo`, `med`, `hi`, `xhi`, `max`; Settings passes
  `EFFORT_WORDS_PLAIN`). The reset key's word is `resetLabel` (default `effort`;
  Settings passes `reset`). The value slot is measured from `slotWords` (Settings
  passes `[]`, a fixed slot). `variant` (`compact` or `settings`) only sets the
  size. Full names are in each step's `aria-label` and tooltip; the group's
  aria-label carries the current level plus the context note.
- **Sizes:** 26px tall in the draft/composer (six 31px segments + 76px readout);
  34px tall in Settings (six 43px segments + 128px readout). Heights never
  change with the value. At 900px and below the header rail tightens to six
  28px segments + 64px readout and hides the redundant visible `effort` label,
  so long cwd/project/model rows cannot squash or clip it.
- **Keyboard:** `role="radiogroup"` with six `role="radio"` buttons and
  `aria-checked`. Roving tabindex: only the checked step (or step 0 when
  nothing is checked) is a tab stop. Left/Right and Up/Down move one step and
  check it; Home/End jump to CLI default/max. The focus ring is a 1px
  `--accent` inset outline (`:focus-visible`).
- **No cap marker.** Per-model effort caps are not exposed by the CLI, so the
  live control does not draw one. The live group title/aria keeps
  “Model caps can downgrade it.”

## States

| Surface | Value source | Disabled when | Readout |
|---|---|---|---|
| Draft (`DraftView`) | `draft.effort` | `starting` | Level or `CLI default` |
| Live (`SessionView`) | `settings.applied.effort` | not attached, saving, or first settings read pending | `checking…` while pending; `unknown` when the read failed; raw value for an unlisted applied value |
| Settings (`SettingsModal`) | `draft.defaultEffort` | never pending | Level or `CLI default` |

- Pending and unknown clear every step; neither silently selects CLI default.
- An applied value outside the five levels (for example a future `auto`) shows
  verbatim in the readout, with no step checked and a warm tone. Clicking a step
  writes that fixed level; the control never pretends the custom value is one of
  the six.
- A failed live write keeps the previous checked step and shows the existing
  `settings error` marker; the control remains disabled until the store clears
  `saving`.
- The live control still calls `setSessionEffort(id, level | null)`: step 0 sends
  `''` to `EffortControl.onChange`, and the view converts it to `null`. Draft
  and Settings keep their existing `updateDraft`/`patch` calls.

## Files

| File | Change |
|---|---|
| `app/src/components/ui/EffortControl.tsx` | New shared radiogroup component. |
| `app/src/components/effort.css` | New rail, fill, readout, focus, disabled and narrow-header styles. Imported by `app/src/styles/lanes/controls.css`, not by the component. |
| `app/src/components/DraftView.tsx` | Effort select replaced; disabled while starting. |
| `app/src/components/SessionView.tsx` | Applied-effort select replaced; pending/unknown/custom/error states wired to the existing store. |
| `app/src/components/SettingsModal.tsx` | Default-effort select replaced; never pending. |

`styles.css`, `Transcript.tsx`, `Composer.tsx`, `sessions.ts`, `settings.ts`,
`model.ts`, `types.ts`, `AttachmentStrip.tsx`, `useAttachmentTray.ts`,
`app/src/mock/**`, `brand/**` and server files were not edited.

## Verification

All checks were **$0**: local build, local standalone server, Playwright, no
prompt, no model turn.

- `npm run build` — exit 0 (after the final CSS/markup pass).
- Playwright `verify.py` — **86/86** checks at 1440×800 and 800×800, 0 console
  errors, 0 page errors, 0 horizontal overflow at both widths.
- Draft: six steps, step 0 checked, `high` click updates the control and the
  create POST body carries `effort:"high"`; fill edge verified at all six
  positions; every segment 31px; readout 76px; rail/readout/dock/composer
  heights unchanged across values; all steps disabled while `starting`; mouse
  and keyboard (arrows, Home/End) work; the focus ring computes to
  `1px solid rgb(115, 183, 255)`.
- Live `f0e1d2c3-0000-4000-8000-000000000004`: initial applied `medium` was
  selected; a click posted `{effort:"high"}`, the server applied `high`, and the
  step restored to `medium`; held GET produced `checking…` with no checked step
  and a disabled rail; held POST produced `saving…` and a disabled rail; a
  response with `applied:null` kept `medium` and showed `settings error`; a
  stubbed `applied.effort:"ultra"` showed `ultra` with no checked step; a failed
  read showed `unknown` with `settings error`; 800px layout left the control
  intact; Home over the live control posted `{effort:null}` and selected CLI
  default; stop disabled the rail and showed `not live`; `GET /settings` was
  409 after stop.
- Settings: rail 34px, readout 128px, all steps enabled; selecting `high`,
  Save, reopen and a full page reload all keep `high`;
  `localStorage["skein.settings"].defaultEffort` is `high`; reset to CLI default
  persists `''`; no horizontal overflow at 800px.
- Long-header stress at 800px (session `…000000000022`, long project + `claude-sonnet-5-5`):
  the compact rail stayed 239px wide with six 28px segments, the cwd ellipsized
  instead, and the page had no horizontal overflow.
- Live session cost stayed `$0.700000` and its 8 on-disk events were unchanged;
  no `/send` request was made. The process was stopped after the run.

Screenshots: `%TEMP%\opencode\effort-control\` — `01-draft-cli-1440.png` through
`17-live-stopped-1440.png`, plus `edge-long-header-800-fixed.png` and the
intermediate `inspect-*` captures. Script: `verify.py` in the same folder.

## Limitations

- The CLI exposes no trustworthy per-model effort caps, so the control only
  tells the user that caps may downgrade the applied value. It does not render a
  cap marker.
- The live readout is always the applied value returned by `get_settings`, never
  the requested value. A value the CLI does not report as one of the five levels
  is shown as a custom readout rather than snapped to a step.
- The rail is a fixed six-step control by design; there is no drag handle and no
  way to enter a free-form effort.
- On disk/stopped sessions have no process (opening one no longer starts it,
  W0.7). The rail then works as in a draft: it shows blank or the level just
  chosen, and that level is sent with the first message, which starts the
  process with `--effort <level>`. Once the applied settings are read the rail
  shows the applied value again.
- The narrow-header variant hides only the small visible `effort` label; the
  group's accessible name remains `Applied effort` and the rail's level labels
  remain visible.
