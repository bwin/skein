# Per-subagent stop: server/control prerequisite

Status: implemented, uncommitted. No UI wiring yet.

STOP inside a subagent view should end that subagent only. The CLI already
supports this; this change exposes it through the live session, the registry and
one guarded HTTP route. It also declares the client capability that tells the
CLI a per-task stop control exists.

Files changed:

- `app/server/live-session.mjs` — `stopTask`, `normalizeTaskId`, the
  `initialize.perTaskStopAffordance` declaration and a `perTaskStop` state flag.
- `app/server/session-registry.mjs` — `stopTask(id, taskId)` and `perTaskStop`
  in `stateFor`.
- `app/server/sessions-http.mjs` — `POST /api/sessions/:id/tasks/:taskId/stop`.
- `app/src/sessions.ts` — `SessionState.perTaskStop`, `StopTaskResult` and
  `useSessionsStore.stopTask(sessionId, taskId)`.
- `app/server/per-task-stop.test.mjs` — local fake-control and HTTP tests.

## Protocol

The CLI control channel is the existing stdin/stdout stream-json control
channel. A stop is one frame:

```json
{"type":"control_request","request_id":"<uuid>","request":{"subtype":"stop_task","task_id":"a0000000000000005"}}
```

Success is an empty response payload:

```json
{"type":"control_response","response":{"subtype":"success","request_id":"<uuid>","response":{}}}
```

A refusal is a normal control error; `LiveSession.requestControl` turns it into
a `LiveError` with status 502. A missing response is 504. A non-live session is
409. The CLI's own task-id errors have been observed as:

- `stop_task: task_id must be a string`
- `stop_task is not supported in this context (callback not registered)`

The second is the REPL/Remote-Control bridge path. Our spawn is
`claude -p --input-format stream-json --output-format stream-json`, whose
control table registers `stop_task` directly, so the callback-registered error
is not expected here. The local probe below confirms it.

Task ids are opaque. Local captures contain ids such as
`a0000000000000005` (local_agent) and `b0tree001` (local_bash), so the route
does not assume hex or a fixed length. It trims, rejects empty/non-string,
caps at 200 characters, and rejects control characters and `/` or `\`.

## Capability

`perTaskStopAffordance` is an **initialize control-request field**, not a spawn
flag:

```json
{"type":"control_request","request_id":"<uuid>","request":{"subtype":"initialize","perTaskStopAffordance":true}}
```

`LiveSession.start()` sends it immediately after spawn, before any user frame,
and records success in `perTaskStop`. Failure is non-fatal: the session still
starts, prompts still work and `stop_task` still works; only the
interrupt-sparing behavior below is lost. The failure reason is appended to
stderr.

`--await-initialize` is **not required for this field**. The binary's
initialize schema says `--await-initialize` is needed for launch-time fields
(`plugins`, `mcpServers`, `settings`, `managedSettings`, `disallowedTools`);
`perTaskStopAffordance` is applied by the ordinary initialize handler
(`if(e.perTaskStopAffordance===!0)GDi(!0)` in `claude.exe` 2.1.327). A local
probe with and without `--await-initialize` both returned a successful
initialize response, and a later `stop_task` probe returned success in both
modes. We deliberately do not add `--await-initialize`: it would make startup
depend on a handshake, while the field works without it. Sending initialize
before the first user frame is enough because stdin is processed in order.

What the declaration changes: on an open-input stream-json session, a main
`interrupt` now **spares** running background agents/workflows; STOP only
aborts the parent turn. This is the CLI's documented fail-closed tradeoff: with
no declaration, an interrupt kills background tasks because the client has no
way to stop one. Our stdin stays open for the session lifetime, so the
closed-input exception (a one-shot `-p` run kills held tasks at result release)
does not apply.

Consequence for the next UI slice: the existing main STOP/interrupt no longer
kills subagents once this capability is declared. The print-mode code is
`if (sdkPerTaskStopAffordance || spare_background_tasks) spare`, so
`interrupt.spare_background_tasks:false` does **not** undo the declaration; the
field only adds sparing for one request. If main STOP should still kill
everything, the caller must send `stop_task` for each running task before (or
after) interrupting, or stop the process. Do not assume the old interrupt
semantics in the subagent UI.

The initialize response does not echo the capability (its keys are commands,
agents, models, capabilities and similar; `per-task` appears only in command
descriptions). No output field for it was found in the binary either, so
`perTaskStop` is inferred from a successful initialize. On this binary that is
accurate; a future binary that silently drops the field would report true while
interrupt would still kill tasks.

## HTTP endpoint

`POST /api/sessions/:id/tasks/:taskId/stop`

- Same `assertLocalRequest` loopback/Host/same-origin guard as every other
  sessions route, applied before routing.
- `POST` only; any other method is 405.
- Session id must match the existing `ID_RE`; task id is validated by
  `normalizeTaskId`. Invalid ids are 400.
- Unknown/unattached or non-live session: 409.
- CLI control refusal: 502 with the CLI error text.
- No control response within 10s: 504.
- Success: `200 {"ok":true,"taskId":"…","response":{}}`.

The CLI answers `stop_task` for an id it does not know with an empty success
(it treats a missing task as already done). The route therefore cannot
distinguish an unknown task id from a completed one; both are 200. The parent
session's task registry is authoritative, and the UI should only offer stop on
a task it saw start and has not seen finish.

No request body is read; the route accepts the `{}` body the client helper
sends, like the existing attach/interrupt/stop routes.

## Client API

`app/src/sessions.ts`:

```ts
stopTask: (sessionId: string, taskId: string) => Promise<StopTaskResult | null>

interface StopTaskResult {
  ok: boolean
  taskId: string
  response: Record<string, unknown>
}
```

It POSTs to the route, stores the server error in the shared `error` field and
returns `null` on failure. No component calls it yet. `SessionState` now carries
`perTaskStop` so a later control can be disabled/hidden when the CLI did not
accept the capability.

## Tests

Local (no model, no spawn):

```text
cd app
node --test server/per-task-stop.test.mjs
```

10/10 pass. They cover the exact `stop_task` frame, the initialize capability
frame, task-id validation, 409/502/504 mapping, registry behavior, HTTP 200,
405, 400, 403 (cross-site/cross-origin) and route-to-registry wiring. They use a
fake stdin and a fake registry.

`node --check` passes on all changed server files; `npm run build` passes.

Live test (one small haiku session; the only paid call, $0.0100000):

- Standalone server on an ephemeral loopback port, cwd in the approved temp
  directory, `permissionMode: "bypassPermissions"`, model alias `haiku`.
- Applied model: `claude-haiku-5-5`; effort `medium`.
- `initialize.perTaskStopAffordance` accepted: `perTaskStop: true`.
- Prompt asked for exactly one Task call; the subagent ran
  `node -e "setTimeout(() => {}, 90000)"`.
- `task_started` at `12:00:02.340Z`, `task_id a0000000000000005`,
  `task_type local_agent`, `is_backgrounded false`.
- `POST /api/sessions/f0e1d2c3-0000-4000-8000-000000000015/tasks/a0000000000000005/stop`
  returned 200 in 48 ms with `{"ok":true,"taskId":"…","response":{}}`.
- The same task emitted `task_updated` with `patch.status: "killed"` and
  `task_notification` with `status: "stopped"` at `12:00:02.390Z`.
- The parent turn **continued and returned normally**: `result` at
  `12:00:04.110Z`, `subtype: "success"`, `is_error: false`, `result:
  "the helper was stopped"`, total `$0.0095000`.
- The session stayed usable: a second prompt returned exactly
  `"still counting"` at `12:00:05.380Z` with `is_error: false`.
- Final cumulative cost from both results and the session meta:
  **$0.0100000**.
- The session was stopped with `POST /api/sessions/:id/stop`; the CLI process
  exited normally.

Evidence: `%TEMP%\opencode\per-task-stop-live-evidence.json`.
Server script: `%TEMP%\opencode\live-stop-task-test.mjs`.
Free capability-only check (no prompt, $0): `%TEMP%\opencode\free-init-check.mjs`.

## Limitations / follow-ups

- No UI wiring in this slice: the route and store action exist, but no STOP
  control calls them yet.
- The main interrupt semantics change described above needs a product decision
  before the subagent UI lands.
- Unknown task ids are a CLI no-op success; only the parent's task lifecycle
  can tell whether a task is still running.
- `perTaskStop` is inferred from initialize success, not echoed by the CLI.
- The live test used a foreground subagent. Background local_agent tasks use
  the same registry and `stop_task` path; the CLI's task kill code is shared,
  but that variant was not separately billed/tested.
- The test file is a new server-side `.test.mjs` and is not part of the Vite
  build. It has no package script because the repo has no test runner; run it
  with `node --test` as shown.
