# Effort selector & mid-session effort control

Implemented 2026-12-01 against Claude Code 2.1.327. No commit was made. The
protocol findings are in `MODEL-EFFORT-NOTES.md`; this file maps the code, the
API and the checks.

## Behavior

- **Levels:** blank/default, `low`, `medium`, `high`, `xhigh`, `max`.
- **New session:** the draft sends `effort` in `POST /api/sessions`. A non-blank
  level becomes `--effort <level>` on the child. Blank omits the flag entirely.
- **Running session:** the header reads and writes the live process:
  - read: `get_settings` → `applied`
  - write: `apply_flag_settings {settings:{effortLevel}}`, then `get_settings`
  - clear: `effortLevel: null`
- **Displayed value:** always `applied.effort`, never the requested level. Model
  caps and org policy can downgrade it. A value outside the five levels (for
  example a future `auto`) is shown as `<value> (applied)`.
- **Failure:** a refusal, timeout, missing payload or non-live session keeps the
  previous applied value; the header shows a compact `settings error` (or
  `not live`) marker. Since W0.7 a session without a process (on disk,
  stopped) is not attached by opening it; its control works as in a draft and
  the chosen level goes with the first message (see `app/README.md`, Effort).

## Wire protocol

```jsonc
// stdin
{"type":"control_request","request_id":"<uuid>",
 "request":{"subtype":"get_settings"}}

{"type":"control_request","request_id":"<uuid>",
 "request":{"subtype":"apply_flag_settings",
            "settings":{"effortLevel":"low"}}}

// stdout
{"type":"control_response",
 "response":{"subtype":"success","request_id":"<uuid>",
             "response":{ "applied": { "model": "...", "effort": "low",
                                       "ultracode": false, "...": "..." } }}}
```

`apply_flag_settings` has no payload; the following `get_settings` is
authoritative. `control_response` frames are consumed in
`LiveSession.handleStdoutLine` and never reach `pushEvent`, so they cannot
create a transcript row, local user echo or SSE event.

## Files

| File | Change |
|---|---|
| `app/server/live-session.mjs` | `EFFORT_LEVELS`; 10s pending-control map keyed by `request_id`; `requestControl`, `handleControlResponse`, `rejectPendingControls`, `getSettings`, `setEffort` (removed in W4.1, `b14113a`); `--effort` at spawn; control responses excluded from the event buffer; pending requests rejected on exit/dispose. |
| `app/server/session-registry.mjs` | `create({..., effort})` forwards to `live.start`; `getSettings(id)` and `setEffort(id, level)` (removed in W4.1, `b14113a`) require an attached live record (409); level validation (`low/medium/high/xhigh/max/null`) returns 400 otherwise. |
| `app/server/sessions-http.mjs` | `POST /api/sessions` accepts `effort`; `GET` and `POST /api/sessions/:id/settings`; existing loopback/same-origin and JSON content-type rules unchanged. |
| `app/src/sessions.ts` | `EffortLevel`, `EFFORT_LEVELS`, `EFFORT_OPTIONS`, `AppliedSettings`, `SessionSettingsState`; draft `effort`; `sessionSettings` store; `getSessionSettings`, `setSessionEffort`; create payload includes `effort` only when non-blank. |
| `app/src/components/DraftView.tsx` | Effort select in the permission/model row. |
| `app/src/components/SessionView.tsx` | Compact applied-effort select beside the model, fetched when the attached state becomes live; disabled/not-live copy; saving/error states. |
| `app/src/styles.css` | Header effort chip, disabled/error styling, draft effort width and 800px rules. |
| `app/README.md` | Behavior, endpoints, server map and verification. |
| `MODEL-EFFORT-NOTES.md` | Implemented section with the applied-vs-requested caveat. |

## API

| Route | Body | Response |
|---|---|---|
| `POST /api/sessions` | `{cwd, permissionMode, model?, effort?}` | `{session, state}` |
| `GET /api/sessions/:id/settings` | — | `{applied}`; 409 when not live |
| `POST /api/sessions/:id/settings` | `{effort: "low"…"max" \| null}` | `{applied}`; 400 invalid, 409 not live |

`applied` includes `model`, `effort`, `ultracode`, `ultracodeRequested`,
`ultracodeAvailable`, `ultrathinkAvailable` and any other CLI-applied keys.

## Verification

All checks were **$0** and sent no prompt.

| Pass | Result |
|---|---|
| `npm run build` | exit 0 |
| `node --check` on the three server modules | pass |
| Real CLI control (`control-test.mjs`) | `--effort low` → `applied.effort low`; apply `medium` → `medium`; apply `null` → user default `medium`; 0 events, 0 control frames, exit 0; no transcript file for the temp ids |
| Control unit (`timeout-test.mjs`) | **9/9**: timeout, pending cleanup, exit rejection, error response, success payload |
| Standalone HTTP (`http-test.mjs`) | **15/15**: create with effort, GET/POST applied, null clear, 400/409/415/403, stop, 0 events, `costUsd:null` |
| Browser (`browser-test.cjs`) | **35/35**: create body `effort:"high"`, blank omitted; applied `medium` shown on attach; change to `low`; failed response keeps `low` + error marker; restore `medium`; 800px no overflow; 0 `/send`; history 17 → 17; `$1.2000000` unchanged; no console/page errors |
| Spend | **$0**; no user/result/control rows, no cost, no transcript files |

Screenshots: `%TEMP%\skein-effort\shots\` (`01-draft-effort-1440.png` through
`07-header-stopped-1440.png`). Scripts: `%TEMP%\skein-effort\control-test.mjs`,
`http-test.mjs`, `timeout-test.mjs`, `browser-test.cjs`.

The existing session used for the live control check was
`f0e1d2c3-0000-4000-8000-000000000010` (attached with `--resume`, no prompt,
then stopped). Its on-disk history stayed at 17 events and its cost stayed
`$1.2000000`. The browser pass intercepted the draft create POST with a fake
200 response; no real session was created for that check.

## Notes / limits

- The control channel is internal SDK surface. Keep it in the provider adapter
  and version-gate if the CLI changes.
- A resume passes `--effort` only when a level was chosen in the composer
  before the first message (W0.7, decision 40); otherwise it starts from the
  user/CLI default and the composer can change it. The draft value applies to
  new sessions.
- Per-model effort tables are still not exposed. The UI never invents one; it
  reports the applied value the CLI returns.
- The settings map is renderer memory. A page reload re-reads `get_settings` for
  the attached session. An on-disk or stopped session has no process: its effort
  can be chosen before the next message (see "Remembered effort" below).
- No TODO/COSTS edits.

## Remembered effort (W2.26, decisions 73 and 74)

A session without a running process starts its next process with, in order: the
effort (and model) chosen for it; else what its last process applied in this run of
Skein; else the effort of the last answer in its transcript (Claude Code writes
`effort` on each assistant entry, and Skein reads it there and keeps no record of
its own); else the CLI default. The saved session's record survives a restart of
Skein (decision 74). The effort reset is guarded while an effort is remembered.
The 1M model variant is not in the transcript and is not remembered (decision 73).
Verified live with Haiku on 2026-12-18. Code: `app/server/session-settings.mjs`,
`app/server/session-index.mjs`, `app/src/sessions/session-settings.ts`,
`app/src/sessions/start-settings.ts`.
