# Usage windows & credits — Claude Code 2.1.327

Probed 2026-11-30 against `claude.exe` **2.1.327** (`claude-fable-5-2`), Windows.
This is discovery for TODO #8. No app code changed.

**Bottom line:** the passive `rate_limit_event` gives the weekly windows, but
the **`/usage` slash command** returns a richer structured `usage_report` with
model-scoped limits and the credit/extra-usage block. It is a **$0 local
command** (`total_cost_usd: 0`, `num_turns: 0`, empty `modelUsage`), so the app
can request it on demand.

**Preferred follow-up:** the stream-json control request `get_usage` returns the
same data with more detail, $0, and without writing a `local_command` entry to
the transcript. See `MODEL-EFFORT-NOTES.md` §3–4. Use `get_usage` instead of
spawning a throwaway `/usage` session.

---

## 1. How to get it

```powershell
claude -p "/usage" --output-format stream-json --verbose `
  --include-partial-messages --max-budget-usd 0.01 `
  --session-id <uuid>
```

Took ~1.5 s; the whole run reported **$0**. It works in a throwaway session and
does not need a model turn. The command also appears in `system/init` →
`slash_commands` as `usage` alongside `usage-credits` and `extra-usage`.

On stdout, two events carry the structured report:

- a synthetic `assistant` event with `model: "<synthetic>"`,
  `local_command_source: "<local-command-stdout>…"`, and `usage_report`;
- the final `result` with `local_command: "usage"`, `total_cost_usd: 0`,
  `num_turns: 0`, `modelUsage: {}`, and the same `usage_report`.

On disk, the report is attached to a `system` / `local_command` entry as
`usageReport`; the synthetic assistant event was not written. The short
`<local-command-stdout>` text is in `content`. A `cost-state` with
`totalCostUSD: 0` is written.

---

## 2. Shape

Trimmed object (observed shape, 2026-11-30; the values are examples):

```jsonc
{
  "session": {
    "total_cost_usd": 0,
    "total_api_duration_ms": 0,
    "total_duration_ms": 3900,
    "total_lines_added": 0,
    "total_lines_removed": 0,
    "model_usage": {}
  },
  "rate_limits": {
    "limits": [
      {
        "kind": "weekly_all",
        "group": "weekly",
        "percent": 20,                       // integer 0–100
        "resets_at": "2026-12-07T12:00:00.000000+00:00",
        "scope": null,
        "severity": "normal",
        "is_active": false
      },
      {
        "kind": "weekly_scoped",
        "group": "weekly",
        "percent": 30,
        "resets_at": "2026-12-07T12:00:00.000000+00:00",
        "scope": { "model": { "display_name": "Fable" }, "surface": null },
        "severity": "normal",
        "is_active": true
      }
    ],
    "extra_usage": {
      "is_enabled": false,
      "monthly_limit": 2000,
      "used_credits": 0,
      "utilization": 0,
      "currency": "USD"
    }
  }
}
```

- `limits` is an array; do not assume two entries or a fixed order.
- `kind`: observed `weekly_all` (all models) and `weekly_scoped` (a model).
- `group`: `weekly`.
- `percent`: **integer percent**, not a 0–1 fraction.
- `scope`: `null` for all-model, or `{model:{display_name}, surface}` for scoped.
  The display name is marketing text (“Fable”), not the model id.
- `severity`: observed `normal`; variants unprobed.
- `is_active`: the scoped window that currently applies to the session.
- `resets_at`: ISO-8601 with microseconds and offset (UTC here). The user-facing
  text localizes it, e.g. `Dec 7, 7am (America/New_York)`.
- `extra_usage`: credits. Observed disabled, `monthly_limit: 2000`,
  `used_credits: 0`, `utilization: 0`, `currency: "USD"`. This is the only
  credit/balance surface found in the CLI stream. Treat `monthly_limit` units
  as account-defined until verified on an enabled account.

The human-readable `result.result` also includes a “what’s contributing”
breakdown: request/session counts and tips. That text is diagnostic, not a
stable API; parse `usage_report`, not the prose.

---

## 3. Passive event vs `/usage`

`rate_limit_event` (already in captured sessions):

```jsonc
{
  "type": "rate_limit_event",
  "rate_limit_info": {
    "status": "allowed",
    "resetsAt": 1796644800,                 // epoch seconds
    "rateLimitType": "seven_day",
    "overageStatus": "rejected",
    "overageDisabledReason": null,
    "isUsingOverage": false,
    "unifiedWindows": {
      "seven_day": { "utilization": 0.18, "resetsAt": 1796644800, "status": "allowed" },
      "seven_day_overage_included": { "utilization": 0.27, "resetsAt": 1796644800, "status": "allowed" }
    }
  }
}
```

| | `rate_limit_event` | `/usage` report |
|---|---|---|
| Cost | free, arrives during turns | $0 local command |
| Windows | `seven_day`, `seven_day_overage_included` | array of `weekly_all` / `weekly_scoped` |
| Units | utilization **0–1** | percent **0–100** |
| Reset | epoch seconds | ISO-8601 with offset |
| Model scope | not in the event | `scope.model.display_name` |
| Credits | no | `extra_usage` |
| Cadence | at turn/message boundaries; only 18 real events across 18 captured sessions | on demand |
| Transcript | none | adds a `local_command` entry and stdout text |

Across the captured fixtures the passive values were `seven_day` 0.18–0.20,
`seven_day_overage_included` 0.27–0.30, one reset epoch. The `/usage` run showed
20% all-model and 30% scoped. They describe the same windows at different
granularity; do not mix units.

---

## 4. App recommendation

1. **Live display:** use `rate_limit_event` when it arrives (cheap, no extra
   process) for a small topbar meter. It has no credits and no scoped model.
2. **On-demand popover:** when the user opens the usage popover, run `/usage`
   in a **throwaway CLI process** with a disposable session id and parse
   `usage_report` from the synthetic assistant/result. Do not send it to the
   active session just to read numbers; that writes a `local_command` entry
   into the user's transcript.
3. **Never poll.** Cache for ~60 s and show the fetch time. The command is $0
   but spawns a process and writes a session file; it is not a metering API.
4. **Do not block sending** on usage. Show stale data plus reset time if the
   refresh fails.
5. Parse defensively: unknown `kind`/`severity`, missing `extra_usage`, more or
   fewer than two limits, and both percent/fraction shapes. Keep the raw
   `usage_report` for debugging.
6. Credits: `extra_usage` is the only field found. `is_enabled:false` means
   don’t show a balance; showing `monthly_limit`/`used_credits` without the
   flag would be misleading. If enabled, label the currency from the payload.
7. Model-scoped windows use `scope.model.display_name`; map it to a session
   model id only if the CLI exposes a reliable mapping. “Fable” ≠
   `claude-fable-5-2` without a table.

---

## 5. Raw artifact

`%TEMP%\skein-usage-probe\usage.jsonl` (stream), session
`f0e1d2c3-0000-4000-8000-000000000018`. The probe was capped at `$0.01` and
spent **$0.0000000**; no model call was made.
