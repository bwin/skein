# Live model select — notes (2026-12-01)

The Settings default model is now a dropdown populated from the **local Claude
CLI**, not a fixed list. The 2026-12-01 text below describes that first step.

**Status (2026-12-18).** The picker is built: model, effort and permission mode are
one shared group in the prompt field of a draft and a session, and on Settings → New
sessions (W2.22, decision 68). The "DraftView hand-off" at the end is applied, not
pending. A session without a running process shows the model it last used, and that
choice is sent with the next message (decision 73, W2.26). The 1M variant is not
remembered. Details: `notes/EFFORT-IMPLEMENTATION.md`, "Remembered effort".

## Why not a static list

`/model` is a text-only local command. The alias names are stable enough to
parse from its usage line, but their display names and resolved full ids are
not; `system/init.model` is the authority for the id and the
`Current model: \`Label\`` line is the authority for the display name. Probes
use:

```text
claude -p "/model" --output-format stream-json --verbose --no-session-persistence
claude -p "/model" --model <alias> --output-format stream-json --verbose --no-session-persistence
```

`--no-session-persistence` matters: without it every probe writes a tiny
`/model` session under `~/.claude/projects`, which would pollute Skein's own
session index. With it, the session-file count stayed 30 before/after a refresh.
No prompt is ever sent; the result is `total_cost_usd: 0`, `num_turns: 0`.

## Files

| File | Role |
|---|---|
| `app/server/models-catalog.mjs` | Version probe, `/model` parse, per-alias probes, temp cache, timeouts and partial results. |
| `app/server/models-http.mjs` | `GET/POST /api/models`, `?refresh=1`, loopback/same-origin guard, JSON errors. |
| `app/server/standalone.mjs` | Mounts `/api/models` before the generic `/api/*` 404. Electron uses this server unchanged. |
| `app/server/sessions-plugin.mjs` | Mounts `/api/models` in the Vite dev server. |
| `app/src/models.ts` | Catalog types, abortable fetch, module cache, shared zustand store, offline fallback, helpers. |
| `app/src/components/ModelSelect.tsx` | Accessible native select with loading/error/retry/custom states. |
| `app/src/components/model-select.css` | Settings/draft form language for the select and its status line. |
| `app/src/components/SettingsModal.tsx` | Replaces the input + datalist with `ModelSelect`. |
| `app/src/settings.ts` | Drops `MODEL_SUGGESTIONS`; normalization still accepts any string so saved custom ids survive. |

No new npm dependency. `settings.css`, `DraftView.tsx`, `Composer.tsx`,
`useDictation.ts`, `styles.css`, `electron/**` and `brand/**` were not touched.

## Endpoint

```http
GET /api/models             cached catalog; probes on a cold cache
GET /api/models?refresh=1   force a re-probe
POST /api/models            same as ?refresh=1
```

Response shape:

```jsonc
{
  "models": [
    { "alias": "", "id": "claude-fable-5-2", "label": "Fable 5.2",
      "context": null, "kind": "default" },
    { "alias": "best", "id": "claude-opus-5-5", "label": "Opus 5.5",
      "context": null, "kind": "best" }
    // ... ordered: opus, sonnet, haiku, fable, opusplan, then the [1m] variants
  ],
  "cliVersion": "2.1.327 (Claude Code)",
  "cachedAt": "2026-12-01T12:00:00.000Z",
  "source": "cli",              // or "cache"
  "durationMs": 16715,
  "totalCostUsd": 0,
  "partial": false,
  "probeErrors": []
}
```

- Order: CLI default, `best`, `opus`, `sonnet`, `haiku`, `fable`, `opusplan`,
  `sonnet[1m]`, `opus[1m]`, `fable[1m]`. Only aliases the CLI printed are
  probed; if the usage line cannot be parsed, the canonical list is probed and
  missing ones are reported as partial.
- `context` is `"1m"` only for the bracket variants. `kind` is
  `default|best|model|plan`; `opusplan` is `plan`.
- Cache: `%TEMP%\skein-model-catalog\<version>-<hash>.json`, keyed by the exact
  `claude --version` text. Complete probes are cached; partial probes are not.
  `?refresh=1`/POST re-probes even when the cache is valid.
- Each probe has a 12s timeout, probes run 4 at a time, and a timeout kills the
  child. A hung binary therefore cannot hold the request indefinitely.
- Errors: missing CLI → `503`; no usable models → `502`; cross-site or
  non-loopback → `403`. The body is JSON with `{ error, models: [] }`.

## Actual catalog (CLI 2.1.327)

| alias | id | label | context | kind |
|---|---|---|---|---|
| *(empty)* | `claude-fable-5-2` | Fable 5.2 | — | default |
| `best` | `claude-opus-5-5` | Opus 5.5 | — | best |
| `opus` | `claude-opus-5-5` | Opus 5.5 | — | model |
| `sonnet` | `claude-sonnet-5-5` | Sonnet 5.5 | — | model |
| `haiku` | `claude-haiku-5-5` | Haiku 5.5 | — | model |
| `fable` | `claude-fable-5-2` | Fable 5.2 | — | model |
| `opusplan` | `claude-sonnet-5-5` | Opus in plan mode, else Sonnet | — | plan |
| `sonnet[1m]` | `claude-sonnet-5-5` | Sonnet 5.5 | 1m | model |
| `opus[1m]` | `claude-opus-5-5` | Opus 5.5 | 1m | model |
| `fable[1m]` | `claude-fable-5-2` | Fable 5.2 | 1m | model |

`opusplan` resolves to the Sonnet id when the probe is not in plan mode; the
label is the useful part. The `[1m]` aliases resolve to the same id as their
base alias and are distinguished by `context`/alias, not a different id.

## UI behavior

- Native `<select>`; empty value is the CLI default. Option text is
  `Label — full-id · alias`, e.g. `Opus 5.5 — claude-opus-5-5 · opus`; the 1M
  variants read `Sonnet 5.5 · 1M — claude-sonnet-5-5 · sonnet[1m]`.
- Default option shows the resolved default when known:
  `CLI default — Fable 5.2 (claude-fable-5-2)`.
- Loading: select disabled while there is no catalog yet, status says
  `loading — probing the local claude CLI ($0)…`.
- Error: keeps the last good catalog, or shows the 9-alias offline fallback
  (no full ids), with `retry`. No custom id is rewritten on error.
- A saved value not present in the catalog is rendered as
  `Custom: <value>` and stays selected; Save persists it unchanged.
- Status line shows live/cached, CLI version, and partial-probe count. It is
  one small mono line, matching the existing settings note style.

## Verification

- `npm run build` passes (`tsc --noEmit` + Vite).
- Cold `GET /api/models`: 10 models, 15,327–16,715 ms wall, `$0`.
  Cache hit: 2–3 ms server-side after the version memo is warm (28–107 ms when
  the 60s version memo expires; 188–214 ms including PowerShell startup).
  `?refresh=1` and `POST`: 15,327–17,988 ms, 10 models, `$0`.
- Per-probe wall time was 3.3–3.6 s (process startup dominates); the CLI's own
  `duration_ms` for the local command was ~130–142 ms. Every probe reported
  `total_cost_usd: 0`.
- Guard: `Origin: http://evil.example` → `403`, `Sec-Fetch-Site: cross-site` →
  `403`, `Host: evil.example` → `403`; same-origin → `200`.
- Playwright (Chrome for Testing, 1440×900 and 800×900): 19/19 checks — live
  options, label/id text, 1M marks, select, save, reload persistence, custom
  value preservation, no horizontal overflow, zero POSTs, no console/page
  errors. Error-path run: 8/8 checks — fallback list, error text, retry button,
  live catalog after retry.
- Screenshots: `%TEMP%\opencode\model-select\01-settings-1440.png` through
  `07-settings-retry-1440.png`. QA scripts:
  `%TEMP%\skein-qa\model-select-qa.cjs`, `model-select-error.cjs`; probe:
  `%TEMP%\opencode\model-select\probe-models.mjs`.
- No model turn and no Electron launch from this pass. The environment already
  had `electron.exe` and `claude.exe` processes from other
  work; they were left alone. Probes themselves all exited, and the tiny
  `/model` session files created before `--no-session-persistence` was added
  were removed.

## Limitations

- The alias list is still text. A future CLI wording change degrades to the
  canonical probe list, and anything missing becomes `partial`; no binary
  parsing.
- The CLI default display depends on user/project settings and the probe cwd
  (server default = repo root). A draft in another cwd may get a different CLI
  default even though the alias rows are the same.
- Cache has no TTL. It is keyed only by CLI version, so a changed default or
  account preference needs `?refresh=1`. Partial results are not cached.
- A cold/refresh probe spawns 10 short CLI processes; it is $0 but not free in
  time (~15 s here, startup-bound).
- Full ids are display evidence, not validation. The CLI accepts unknown
  `--model` values; the app never claims a value is valid merely because it was
  selected.
- Settings still stores `defaultModel` as a plain string and does not validate
  it. That is intentional for custom ids and for rollback to an older catalog.

## DraftView hand-off (2026-12-01; applied in W2.22, kept for history)

Import once:

```tsx
import { ModelSelect } from './ModelSelect'
```

Replace the existing `<label className="draft-setting draft-setting-model"> …
</label>` block (the free-text `model (optional)` input) with:

```tsx
<ModelSelect
  id="draft-model"
  label="model (optional)"
  value={draft.model}
  onChange={(model) => updateDraft({ model })}
  disabled={starting}
  variant="draft"
/>
```

Props/behavior:

- `variant="draft"` supplies the `draft-setting draft-setting-model` classes,
  so the existing 25px `.draft-setting select` form language applies; no
  `styles.css` change is needed.
- `value` is the alias sent in the create body; `''` means CLI default.
- The component auto-loads the shared store on mount. If DraftView explicitly
  loads it, pass `autoLoad={false}`.
- No note is shown in draft mode; the Settings note is opt-in via `note`.
- `onChange` only updates the local draft — it never sends a turn.
