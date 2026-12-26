# Models, effort & SDK control requests — Claude Code 2.1.327

Probed 2026-11-30 against `claude.exe` **2.1.327**. All probes were **$0**
(`total_cost_usd: 0`, no model turn). Discovery for the effort selector and
TODO #8/#10.

**Bottom line:** the stream-json stdin accepts internal **control requests**.
`get_settings` returns the applied model/effort; `apply_flag_settings` changes
effort mid-session; `get_usage` returns structured plan/credit data;
`get_context_usage` returns a token-category breakdown. The model catalog is
still text-only (`/model`), not a structured list.

---

## 1. Models

`claude -p "/model"` is a $0 local command:

```text
Current model: `Fable 5.2` (effort: high)
Usage: /model <name>. Available: sonnet, opus, haiku, fable, best,
sonnet[1m], opus[1m], fable[1m], opusplan, default, or a full model ID.
```

- The alias list is **text**, not JSON. `system/init.model` resolves the alias
  to a full id (`sonnet` → `claude-sonnet-5-5`, `opus` → `claude-opus-5-5`,
  `haiku` → `claude-haiku-5-5`, `fable` → `claude-fable-5-2`).
- `--model definitely-not-a-model` is accepted, not rejected. `/model` reports
  it as the current model. Do not use acceptance as validation.
- The binary contains an embedded catalog (display name, vendor ids, dated id,
  feature flags) but it is not exposed as a stream/control API. Parsing it is
  brittle and version-specific.
- Practical app list: the aliases above, validated by spawning
  `-p "/model" --model <alias>` and reading `init.model`; cache per CLI
  version. The `[1m]` aliases are context-window variants, not new models.
- `get_settings.applied.model` returns the resolved full id for the running
  session.

## 2. Effort

`/effort` is a $0 local command:

```text
Usage: /effort <low|medium|high|xhigh|max|auto|ultracode [on|off]>
```

`--effort` at spawn accepts `low|medium|high|xhigh|max`. `max` was accepted for
haiku, sonnet, opus and fable; `system/init.per_turn_effort_active` was `true`
in every case. That proves the flag is accepted, **not** that every level is
honoured by every model.

`get_settings` is the reliable readback:

```jsonc
{
  "effective": { "effortLevel": "high", ... },
  "sources": [ { "source": "userSettings", "settings": { "effortLevel": "high" } },
               { "source": "flagSettings", "settings": { "effortLevel": "low" } } ],
  "applied": {
    "model": "claude-fable-5-2",
    "effort": "low",          // effective level for the next message
    "ultracode": false,
    "ultracodeAvailable": true,
    "ultrathinkAvailable": false
  }
}
```

Observed quirk: with the user setting `effortLevel: high` and no `--effort`,
`applied.effort` was **`medium`**; after
`apply_flag_settings {effortLevel:"low"}` it became `low`. So `applied.effort`
is after model-support/org downgrades — display that, not the requested value.
Per-model level tables are not exposed. The binary has hints
(`max_effort`, `xhigh_effort`, `thinking_disabled_effort_cap`), but treat them
as internal, not a supported capability API. Offer the five levels and show
the effective value returned by `get_settings`.

## 3. Control requests over `-p --input-format stream-json`

The CLI accepts control frames on stdin. Shape:

```jsonc
{"type":"control_request","request_id":"eff-1",
 "request":{"subtype":"apply_flag_settings",
            "settings":{"effortLevel":"low"}}}
```

Response on stdout:

```jsonc
{"type":"control_response",
 "response":{"subtype":"success","request_id":"eff-1"}}
```

- `apply_flag_settings` accepts `effortLevel` (string or null) and `ultracode`
  (boolean) over this channel. The binary also says other keys are rejected;
  only those two can change over Remote Control.
- The change is applied before the next message. It writes **no transcript
  entry** and makes no API call.
- `get_settings` returns `{effective, sources, applied}`.
- `get_usage` returns the structured plan data (see §4).
- `get_context_usage` takes `{detail:"summary"|"full"}` and returns category
  token counts, `totalTokens`, `maxTokens`, `percentage`.
- `set_model` and `set_max_thinking_tokens` also exist as control requests; the
  binary documents `set_model` with error codes such as `not_found`,
  `restricted_by_org`, `unavailable_for_account`.

These are internal/SDK surfaces, not stable public API. Keep the raw
request/response in the provider adapter and version-gate by CLI version.

## 4. `get_usage` (structured; $0)

Request:

```jsonc
{"type":"control_request","request_id":"usage-1",
 "request":{"subtype":"get_usage","skip_behaviors":true}}
```

Response (trimmed):

```jsonc
{
  "session": { "total_cost_usd": 0, "model_usage": {} },
  "subscription_type": "pro",
  "rate_limits_available": true,
  "rate_limits": {
    "five_hour": null,
    "seven_day": {
      "utilization": 20,
      "resets_at": "2026-12-07T12:00:00.000000+00:00",
      "limit_dollars": null,
      "used_dollars": null,
      "remaining_dollars": null,
      "locked_reason": null
    },
    "extra_usage": {
      "is_enabled": false,
      "monthly_limit": 2000,
      "used_credits": 0,
      "utilization": 0,
      "currency": "USD",
      "decimal_places": 2,
      "disabled_reason": null
    },
    "limits": [
      { "kind": "weekly_all", "percent": 20, "severity": "normal",
        "resets_at": "...", "scope": null, "is_active": false },
      { "kind": "weekly_scoped", "percent": 30, "severity": "normal",
        "resets_at": "...",
        "scope": { "model": { "id": null, "display_name": "Fable" } },
        "is_active": true }
    ],
    "model_scoped": [ { "display_name": "Fable", "utilization": 30, "resets_at": "..." } ]
  }
}
```

This is richer than the `usageReport` on `/usage` (which is the same data with
less detail) and far richer than `rate_limit_event`. `subscription_type` was
`pro`; `five_hour` was null. The `extra_usage` block is the credit surface.

Recommendation: prefer `get_usage` over spawning `-p "/usage"` — same $0, no
throwaway session file, no transcript entry, and structured output.

## 5. `get_context_usage` (structured; $0)

`{detail:"summary"}` returned:

```jsonc
{
  "categories": [
    { "id": "system_prompt", "name": "System prompt", "tokens": 4000, "kind": "used" },
    { "id": "autocompact_buffer", "tokens": 33000, "kind": "buffer" },
    { "id": "free_space", "tokens": 945000, "kind": "free" }
  ],
  "totalTokens": 22000,
  "maxTokens": 1000000,
  "rawMaxTokens": 1000000,
  "autocompactSource": "model-default",
  "percentage": 2
}
```

This is the same kind of data `/context` prints, but without appending a
report to the transcript. It is still an on-demand request, not a stream
event. `totalTokens` here is the current context composition, not the last
request prompt from `MODEL-CONTEXT-NOTES.md`; do not mix the two metrics.

## 6. App recommendation

- **Read:** after init, send `get_settings`; store `applied.model`,
  `applied.effort`, `applied.ultracode`, `applied.ultracodeAvailable`.
  Refresh on demand and after a change.
- **Write effort:** `apply_flag_settings {effortLevel}` on the live process.
  Update the UI only on the success response; on `internal_error`/refusal keep
  the old value. The control frame is $0 and leaves no transcript row.
- **Spawn effort:** pass `--effort <level>` for new sessions. `null`/blank means
  omit and let the CLI/defaults decide.
- **Usage:** use `get_usage` for the popover; no polling, cache ~60 s.
- **Context:** use `get_context_usage` only when the user opens the context
  panel. Keep the lightweight `result.modelUsage.contextWindow` /
  last-request-prompt meter for the always-visible header.
- **Models:** keep a small alias table; `/model` text is not a catalog. Do not
  parse the binary in the app.

## 7. Implemented in Skein (2026-12-01)

- Draft/new session: an effort selector next to the model sends `effort` in
  `POST /api/sessions`; `live-session.mjs` appends `--effort <level>`. Blank is
  omitted, so the CLI/user default decides. The other spawn flags are unchanged.
- Running session: the header selector reads
  `GET /api/sessions/:id/settings` → `{applied}` and writes
  `POST /api/sessions/:id/settings` `{effort}` → `{applied}`. The write path is
  `apply_flag_settings {settings:{effortLevel}}` followed by `get_settings`, so
  the UI only ever displays the returned **applied** value.
- Caveat: `applied.effort` is after model-support and org downgrades. The UI
  must not substitute the requested level or a hard-coded per-model table.
  `null` clears the process-level value and the next `get_settings` may report a
  different effective level (observed: `medium` from the user default `high`).
- Control responses (`control_response`) are consumed by the process adapter;
  they add no transcript row, no local user echo and no SSE event. Pending
  requests time out after 10s and reject on child exit. A failed apply keeps the
  old applied value and surfaces the error beside the selector.
- A session with no attached process (`on disk`, `stopped`, `exited`) returns
  `409` from both settings routes, and the app does not call them. Since W0.7
  opening such a session starts nothing; the composer's effort control works as
  in a draft and sends the chosen level with the first message, which starts
  the process. The new process's `get_settings` is read once it runs.
- `EFFORT-IMPLEMENTATION.md` has the file map and the verification runs;
  `app/README.md` has the user-facing behavior and endpoints.

## 8. Artifacts

- `%TEMP%\opencode\probe-effort-control.mjs`
- `%TEMP%\opencode\probe-control-settings.mjs`
- `%TEMP%\opencode\probe-model-effort.py`
- `/model` list, `/effort` usage, and `get_settings`/`get_usage` outputs above.
- Every probe reported `total_cost_usd: 0`; no model turns.
