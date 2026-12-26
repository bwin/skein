<!-- report: {"title":"Question mode: can we offer AskUserQuestion?","blurb":"The native tool exists in Claude Code's print/stream-json protocol, but only when the client advertises a permission host. Skein does not, so the tool is absent today; a Haiku probe proved the stdio control path can receive and answer it.","tags":["question","ask","discovery"]} -->

# Question mode: can we offer AskUserQuestion?

**Bottom line up front**

- **Yes, natively — but not with today's spawn flags.** `LiveSession.start` never passes a permission host, so in `--print` mode the CLI does not put `AskUserQuestion` in `system/init.tools` at all. This is stronger than "no renderer": on 2.1.327 there is no request to render.
- **The gate is the permission host; no model gate was observed.** With `--permission-prompt-tool=stdio` or an MCP permission-prompt tool, `AskUserQuestion` appears even on Haiku. With `--permission-prompts none` it disappears. `--allowedTools AskUserQuestion` alone does not make it available.
- **The control path is proven end-to-end without the Agent SDK.** A live Haiku run on `claude.exe` 2.1.327 received `control_request {subtype:"can_use_tool", tool_name:"AskUserQuestion"}`, answered with `updatedInput:{questions,answers}`, and the model continued. Cost: **$0.007**. No `query()` wrapper.
- **Smallest honest path:** add `--permission-prompt-tool=stdio` behind a per-session `questions` flag, intercept inbound `can_use_tool`, answer `AskUserQuestion`, auto-deny every other prompt, add one HTTP answer endpoint and one question card. **~6–8 engineer-days** for MVP.
- **Do not** pre-approve with an empty answer. The model sees `The user did not answer the questions.`; that is a mute button, not question mode.

## What the tool is

`AskUserQuestion` is Claude's mid-turn multiple-choice clarification tool. It is not a normal permission prompt: its permission requirement is **No** in Manual mode, yet it still needs a person to answer. The CLI routes it through the same host surface as approvals, which is why it disappears when no host is configured. ([Tools reference §AskUserQuestion](https://code.claude.com/docs/en/tools-reference#askuserquestion-tool-behavior), accessed 2026-12-05; [Agent SDK user input](https://code.claude.com/docs/en/agent-sdk/user-input), accessed 2026-12-05.)

Claude uses it when it is blocked on a decision that is genuinely the user's; plan mode is the common case. It is **not available in subagents** spawned via the Agent tool. ([Agent SDK user input §Limitations](https://code.claude.com/docs/en/agent-sdk/user-input), accessed 2026-12-05.)

## Schema

### Input (the request Claude makes)

```json
{
  "questions": [
    {
      "question": "Which color should I use?",
      "header": "Color",
      "options": [
        { "label": "Red",  "description": "Use red." },
        { "label": "Blue", "description": "Use blue." }
      ],
      "multiSelect": false
    }
  ]
}
```

| Field | Rule | Source |
|---|---|---|
| `questions` | 1–4 per call; a batch, not a wire-level page | [user input](https://code.claude.com/docs/en/agent-sdk/user-input); live probe |
| `question` | Full question text; the answer-map key | [user input](https://code.claude.com/docs/en/agent-sdk/user-input) |
| `header` | Short chip label, **≤ 12 characters** | [user input](https://code.claude.com/docs/en/agent-sdk/user-input) |
| `options` | **2–4** per question, each `{label, description}` | [user input](https://code.claude.com/docs/en/agent-sdk/user-input) |
| `multiSelect` | `true` turns radios into checkboxes | [user input](https://code.claude.com/docs/en/agent-sdk/user-input) |
| `options[].preview` | Opt-in only; absent by default | [Option previews](https://code.claude.com/docs/en/agent-sdk/user-input) |

**Previews are opt-in.** In the SDK they are enabled with `toolConfig.askUserQuestion.previewFormat: "markdown" | "html"`; the SDK implements that by setting `CLAUDE_CODE_QUESTION_PREVIEW_FORMAT` on the CLI child (`@anthropic-ai/claude-agent-sdk@0.3.337`, `sdk.mjs`, inspected locally). A raw CLI client can set the env var directly. HTML previews must be fragments — no `<html>`, `<body>`, `<script>`, or `<style>` — and the app must still sanitize/sandbox them.

**2.1.327 also contains opt-in extensions** (not baseline, verify before designing for them): `kind: "text"` (open text box, no options), `kind: "number"` with `min`/`max`/`step`/`defaultValue`/`unit`, a top-level `title`, per-question `description`, and `metadata`. These are gated by `CLAUDE_CODE_QUESTION_EXTENDED` and `CLAUDE_CODE_QUESTION_OPTIONAL_DESCRIPTIONS`; the SDK exposes them as `toolConfig.askUserQuestion.extendedQuestions` / `optionalDescriptions`. The tool description embedded in 2.1.327 says extended questions are only drawn by a host that supports them.

### Output (the answer the client returns)

```json
{
  "behavior": "allow",
  "updatedInput": {
    "questions": [ /* pass the original array through */ ],
    "answers": {
      "Which color should I use?": "Red"
    }
  }
}
```

| Field | Meaning |
|---|---|
| `answers` | Key = the `question` text; value = the selected option's `label`. For `multiSelect`, an array of labels or a `", "`-joined string. Free text ("Other") is the typed text, **not** the word "Other". |
| `response` | Optional general reply when the user dismisses the card and types a reply that is not an answer to a specific question. Claude receives `The user responded: …`. |
| `annotations` | Optional per-question `{notes?, preview?, unanswered?}`. `unanswered` may be `"skipped"`, `"replied_in_chat"`, or `"dismissed"` (the CLI advertises `ask_user_question_unanswered_v1`). |
| `afkTimeoutMs` | Optional; the host's idle-away deadline. |
| `followUp` | Optional; ask-a-follow-up-round semantics. |

The SDK docs require `questions` to be passed through; the CLI validates `updatedInput` against the tool schema. The live probe confirmed the `{questions, answers}` shape is accepted. ([User input §Response format](https://code.claude.com/docs/en/agent-sdk/user-input), accessed 2026-12-05; probe frames below.)

**What the model sees after an answer** (exact CLI-generated text from the probe):

```text
Your questions have been answered: "Which color should I use?"="Red". You can now continue with these answers in mind.
```

**When the client allows with no answers/notes**, the CLI's result mapper produces:

```text
The user did not answer the questions.
```

That string is in the 2.1.327 binary's `mapToolResultToToolResultBlockParam` path; it is also the safe outcome for Skip/dismiss if the client sends an empty answer set.

### Limits and UI semantics

| Topic | Contract |
|---|---|
| Pagination | The wire sends **one** `questions` array per call. The CLI renders it as a stepper (`1 of N`); that is a UI concern, not multiple requests. |
| Single vs multi | Per question. A batch can mix both. |
| Other / free text | Always available in the CLI UI; the app should add an "Other" row after Claude's options and send the typed text as the answer value. |
| Skip | The CLI question surface includes a Skip control and a free-text box (an embedded 2.1.327 skill text says so; the docs document the Other/free-text row). On the wire, Skip is an allow with no answer for that question (optionally `annotations[q].unanswered = "skipped"`), inferred from the result mapper and not live-tested. |
| Escape | No separate wire frame. Product mapping: Escape = dismiss/skip the card; return allow with no answers plus `unanswered: "dismissed"`, or deny if the app treats dismissal as a refusal. |
| Answer key | The `question` text. Duplicate question texts collide in one object; keep an internal index and map to text only when sending. |
| Header | ≤ 12 characters; treat as hard. |
| Options | 2–4; `multiSelect` does not relax the cap. |
| Timeout | The CLI's `askUserQuestionTimeout` setting (`60s`/`5m`/`10m`) auto-continues the terminal dialog after idle. A host-driven app should own its own timeout; the CLI docs say background/Remote Control questions wait indefinitely. |
| Plan mode | Questions are especially common in plan mode; `ExitPlanMode` is a separate approval and is also exposed when a host is present. |

Sources: [user input](https://code.claude.com/docs/en/agent-sdk/user-input), [tools reference](https://code.claude.com/docs/en/tools-reference#askuserquestion-tool-behavior), [settings reference §askUserQuestionTimeout](https://code.claude.com/docs/en/settings-reference#askuserquestiontimeout), all accessed 2026-12-05.

## The wire path in this app

### Today: no host, so no tool

`app/server/live-session.mjs:232-243` spawns:

```text
-p --input-format stream-json --output-format stream-json --verbose
--include-partial-messages --forward-subagent-text --permission-mode acceptEdits
```

There is **no** `--permission-prompt-tool` and no MCP permission server. That is the whole reason the tool is missing.

`handleStdoutLine` at `app/server/live-session.mjs:607-632` treats only `control_response` as a control frame; every other object is pushed into the event buffer. If the CLI emitted an inbound `control_request`, the app would broadcast it as an ordinary transcript event and never answer it — the turn would hang. The app already has the outbound half: `requestControl` at `:403-438` writes `{type:"control_request",request_id,request}` and tracks responses, and `declarePerTaskStop` at `:452-478` sends the `initialize` handshake.

The multi-session transport has the same shape: `SessionRegistry.create` constructs a `LiveSession` and calls `live.start(...)` at `app/server/session-registry.mjs:244-284`; `sessions-http.mjs:364-391` has `send`, `interrupt`, and `stop` endpoints to model a new answer endpoint on.

### Probe: availability is host-gated

All probes were run against `C:\Users\dev\.local\bin\claude.exe` 2.1.327, `--print`, `stream-json`, in `%TEMP%`. Availability is read from the first `system/init` event's `tools` array. The invalid-key runs spent no model credits; they were killed after init.

| Setup | `AskUserQuestion` in `tools`? |
|---|---|
| No permission host (haiku, sonnet, opus) | **No** |
| `--allowedTools AskUserQuestion`, no host | **No** — it is an allow rule, not availability |
| `--tools=Read,AskUserQuestion`, no host | **No** — only `Read` survives |
| `CLAUDE_CODE_QUESTION_PREVIEW_FORMAT=html`, no host | **No** |
| `--permission-prompt-tool mcp__permissions__request_approval` | **Yes** |
| `--permission-prompt-tool=stdio` | **Yes** |
| Host + `--permission-prompts none` | **No** |
| Host + `--model haiku` | **Yes** — no model gate observed |

This matches the docs: `--permission-prompts none` removes tools that need a person, including `AskUserQuestion` ([headless §Turn off permission prompts](https://code.claude.com/docs/en/headless#turn-off-permission-prompts-in-unattended-runs), accessed 2026-12-05).

### Live probe: the exact frames

One Haiku run, prompt: *"Call the AskUserQuestion tool right now. Ask exactly one multiple-choice question with exactly two options: Red and Blue… After the answer, reply with only the chosen color."* The client sent an `initialize` control request first, then one stream-json user frame.

**1. The assistant's tool call is in the normal stream.**

```json
{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","id":"toolu_01Orchard…","name":"AskUserQuestion","input":{"questions":[{"question":"Which color should I use?","header":"Color","options":[{"label":"Red","description":"Use red."},{"label":"Blue","description":"Use blue."}],"multiSelect":false}]}}]},"parent_tool_use_id":null}
```

**2. The CLI emits a control request, not a normal tool result.**

```json
{"type":"control_request","request_id":"f0e1d2c3-…","request":{"subtype":"can_use_tool","tool_name":"AskUserQuestion","display_name":"AskUserQuestion","input":{"questions":[{"question":"Which color should I use?","header":"Color","options":[{"label":"Red","description":"Use red."},{"label":"Blue","description":"Use blue."}],"multiSelect":false}]},"tool_use_id":"toolu_01Orchard…","requires_user_interaction":true}}
```

**3. The client answers on stdin.**

```json
{"type":"control_response","response":{"subtype":"success","request_id":"f0e1d2c3-…","response":{"behavior":"allow","updatedInput":{"questions":[{"question":"Which color should I use?","header":"Color","options":[{"label":"Red","description":"Use red."},{"label":"Blue","description":"Use blue."}],"multiSelect":false}],"answers":{"Which color should I use?":"Red"}}}}}
```

**4. The CLI synthesizes the tool result and the model continues.**

```json
{"type":"user","message":{"role":"user","content":[{"type":"tool_result","content":"Your questions have been answered: \"Which color should I use?\"=\"Red\". You can now continue with these answers in mind.","tool_use_id":"toolu_01Orchard…"}]},"tool_use_result":{"questions":[…],"answers":{"Which color should I use?":"Red"}},"tool_result_meta":[{"id":"toolu_01Orchard…","permission_decision":{"decision":"accept","source":"user_temporary"}}]}
```

Result: `subtype:"success"`, `is_error:false`, `num_turns:2`, `result:"Red"`, `total_cost_usd:0.007`, usage `input_tokens:6`, `cache_creation_input_tokens:15000`, `cache_read_input_tokens:47000`, `output_tokens:240` (80 thinking). Raw files are in `%TEMP%\ask-probe\` (`stdout.jsonl`, `control.jsonl`, `summary.json`). The first attempt was killed by the harness before any assistant/result frame; it produced no cost line, so its cost is unknown.

**Control-response envelope** (from the SDK, which is the best available contract): `{"type":"control_response","response":{"subtype":"success","request_id":"<id>","response":<permission result>}}`, or `subtype:"error"` with `error`/`error_code`. The SDK's `processControlRequest` handles `can_use_tool` and returns the `PermissionResult` directly; `handleControlRequest` wraps it. (`@anthropic-ai/claude-agent-sdk@0.3.337`, `sdk.mjs`, local tarball inspection.)

### The MCP permission-tool alternative

The repo's `scripts/permission-server.mjs` already implements the MCP prompt-tool wire: `tools/call` receives `{tool_name,input,tool_use_id}`, and the result is one text block containing the JSON decision (`scripts/permission-server.mjs:72-88`). `notes/FINDINGS.md:199-211` recorded the same shape from a live run: hidden but functional on this build, `{behavior:"allow",updatedInput}` / `{behavior:"deny",message}`, join by `tool_use_id`.

The tool list probe shows `AskUserQuestion` appears when this MCP tool is configured. The CLI's permission path calls the prompt tool with the tool's name and input for any tool whose permission check returns "ask"; `AskUserQuestion.checkPermissions` returns ask and the tool declares `requiresUserInteraction(){return!0}` (2.1.327 binary strings). So the MCP tool **should** receive it and can return `updatedInput:{questions,answers}`. This was **not** live-tested end-to-end; the stdio control path was. Treat MCP as a viable fallback, not the proven path.

The MCP result contract is documented: one text block whose text is `{"behavior":"allow"}` or `{"behavior":"deny","message":"…"}`, with optional `updatedInput` on allow. ([Errors §Permission prompt tool returned an invalid result](https://code.claude.com/docs/en/errors#permission-prompt-tool-returned-an-invalid-result), accessed 2026-12-05.)

## Can we offer it today?

| Path | Works today? | What it costs / changes | Fidelity |
|---|---|---|---|
| **Native, current transport** | **No** | Nothing to render: tool absent from `tools` | — |
| **Native + `--permission-prompt-tool=stdio`** | **Yes, proven** | Server: handle inbound `can_use_tool`, answer all prompts, one new endpoint; UI: question card | Full native schema, CLI-generated tool result, previews via env, plan-mode tools |
| **Native + MCP permission-prompt tool** | **Likely** (tool list yes; runtime not live-tested) | An MCP server plus a side channel from that server to the app/UI | Full native schema; extra process/config; concurrency is yours |
| **Custom MCP `ask_user` tool** | **Yes** | An MCP server and a tool description; model must be nudged to call it | Lookalike, not native; extra tool in every prompt; no CLI result mapper, no `requires_user_interaction`, no plan-mode integration |
| **Agent SDK `query()` / `canUseTool`** | **Yes** | Replace spawn/stream/queue or run the SDK inside the server | Full native; gives typed `canUseTool`, `toolConfig` previews, `reinitialize()`; migration risk |
| **`PreToolUse` hook `defer`** | **No for mid-turn** | `defer` ends the turn and requires a later resume; only `-p` + a single tool call | Pause/resume, not an in-turn question card |
| **Pre-approve with empty answers** | **No** | One line of code | Model sees "The user did not answer the questions." |
| **`--allowedTools AskUserQuestion` only** | **No** | One flag | Does not add the tool (probe) |

`defer` details: it is for integrations that run `claude -p` as a subprocess and read JSON, and it only works in non-interactive mode with `-p` when Claude makes a single tool call in the turn. It ends the turn; the caller resumes later. That is a different product from a mid-turn card. ([Hooks §Defer a tool call for later](https://code.claude.com/docs/en/hooks#defer-a-tool-call-for-later), accessed 2026-12-05.)

## Recommended path

**Adopt the stdio control host behind a per-session `questions` flag.** It is the smallest change that uses the real tool, and it is the path the SDK itself uses. The MCP route is a fallback if the team prefers not to touch the control channel.

### Phase 1 — transport (2–3 days)

1. Add a `questions` option to session creation (`SessionRegistry.create` / `LiveSession.start`). When true, append `--permission-prompt-tool=stdio` and keep `--permission-prompts host`.
2. In `handleStdoutLine` (`app/server/live-session.mjs:607`), route `control_request` before `pushEvent`:
   - `request.subtype === "can_use_tool"` and `tool_name === "AskUserQuestion"` → emit a `question` event `{requestId, toolUseId, questions}`; do **not** put the raw frame in the transcript.
   - every other `can_use_tool` → return `{behavior:"deny",message:"…"}` immediately. This preserves today's no-approval posture; without it, Bash/WebFetch/ExitPlanMode will block the turn forever (`notes/FINDINGS.md:261-267`).
3. Add `POST /api/sessions/:id/question` (model it on `/send` at `sessions-http.mjs:364`): body `{requestId, answers, response?, annotations?}`; the registry writes the matching `control_response`.
4. Store pending questions per session; include them in the SSE `hello`/state so a reload can re-render them. Clear on `result`, `stop`, `interrupt`, `exit`, and timeout. Handle multiple concurrent requests (`notes/FINDINGS.md:252-259`).
5. On stop/dispose, reject or deny every pending question; never leave the CLI waiting.

### Phase 2 — UI (3–5 days)

- Render a question card in the **shared** transcript renderer (AGENTS.md: one transcript renderer). The assistant `tool_use` and the later `tool_result` already carry `tool_use_id`; the control event joins on the same id.
- Use the existing `brand/question-mode.html` study for the visual direction (centered modal, inline card, composer takeover, bottom sheet; Esc-to-skip; 1 of N). **Read-only:** its baseline now reflects the tool being absent, and it carries the transport note.
- Support single/multi, Other free text, Skip, a 1-of-N pager, and an answered state from `tool_use_result` so reloads show the answer.
- Previews: only if the UI sanitizes HTML (DOMPurify is already a dependency) and sandboxes it; otherwise leave `CLAUDE_CODE_QUESTION_PREVIEW_FORMAT` unset.
- Keep hover/focus reveals non-reflowing (AGENTS.md).

### Phase 3 — hardening (2–3 days)

- Queue/steer: what happens if the user sends a message while the card is open? The CLI has a "tool permission request held back for a queued message" state; decide whether the composer is disabled, the message queues, or the question is preempted.
- Reconnect: persist the pending question server-side; replay on `hello`. The SDK has `reinitialize()` and `processPendingPermissionRequests`; the raw CLI's redispatch behavior is unverified.
- Timeout/abort: host-owned timeout; deny on timeout with a message that tells Claude not to retry in a loop (`notes/FINDINGS.md:269-278`).
- Feature-detect: `system/init.tools` must include `AskUserQuestion`; if not, hide the feature and fall back to plain text. Do not assume the CLI version alone.

### Effort

| Slice | Engineer-days |
|---|---|
| Server control handling + answer endpoint + pending state + tests | 2–3 |
| Question card (single/multi/Other/Skip/pager/preview/answered state) | 3–5 |
| Concurrency, queue/steer, reconnect, timeout, abort | 2–3 |
| Flags, docs, verification | 1 |
| **MVP total** | **6–8** |
| **Polished** | **10–12** |
| Optional Agent SDK migration | +5–7 |

Assumes one engineer familiar with the codebase, reuse of the existing SSE/HTTP transport, and no design-system overhaul.

## Risks

| Risk | Why it matters | Mitigation |
|---|---|---|
| **Blocking turn** | The CLI waits forever for a `can_use_tool` answer; there is no CLI-side timeout (`notes/FINDINGS.md:261-267`). | Answer every request; host timeout; deny on stop/dispose. |
| **Stream ownership** | Inbound control frames are not transcript rows. Current `handleStdoutLine` would publish them as events and never answer. | Route `control_request` before `pushEvent`; keep a separate pending map. |
| **Queue / steer** | A user message sent while a question is open may be queued or held back; the turn may not progress. | Decide the composer policy; test the CLI's held-back state; show a clear "waiting on answer" state. |
| **Subagent scope** | `AskUserQuestion` is not available in subagents. A subagent cannot ask the user directly. | UI copy; subagent hands back to the parent; no fake question tool. |
| **Model/tool gating** | Host is the gate, but `--permission-prompts none`, `--tools`, bare mode, and provider/plan differences can remove it. | Feature-detect `system/init.tools`; fail closed; test the exact launch flags. |
| **Reconnect / reload** | A pending question can be lost on SSE reconnect or page reload. | Persist server-side; replay in `hello`; test. |
| **Previews** | HTML previews are model-generated; the CLI validates shape but not safety for your DOM. | Sanitize; sandbox; or use markdown only. |
| **Duplicate question text** | `answers` is keyed by question text; duplicates collide. | Internal index; map to text on send; warn. |
| **CLI drift** | `stdio` is a hidden `--permission-prompt-tool` value used by the SDK; it is not in the CLI reference. | Pin/test 2.1.327; feature-detect; keep the SDK source as the contract. |
| **Security** | Free text, labels, and previews are untrusted model/user content. | Escape, length-cap, sanitize, and never inject into raw HTML. |

## Open questions

1. **MCP prompt tool runtime routing** — the tool list includes `AskUserQuestion` when the MCP tool is configured, and the code path suggests it receives the call, but we did not live-test the MCP round trip. The stdio path is proven.
2. **Skip semantics** — we infer `allow` with empty answers plus optional `annotations[q].unanswered:"skipped"` from the binary's result mapper and the `ask_user_question_unanswered_v1` capability; we did not live-test a Skip.
3. **Initialize requirement** — the successful probe sent `initialize` before the user frame (matching the SDK); the earlier attempt without it was killed before any model output, so we cannot say it is required.
4. **Reconnect redispatch** — does the raw CLI re-send a pending `can_use_tool` after a client reconnect? The SDK has `reinitialize()` and `pending_permission_requests`; the raw behavior is untested.
5. **Plan mode** — `ExitPlanMode` is exposed when a host is present. If the app auto-denies it, plan mode cannot exit. Decide whether question mode includes plan-mode approval.
6. **`askUserQuestionTimeout` in print mode** — the setting is documented for the terminal dialog; a host-owned timeout may be the only reliable one.
7. **Provider/model coverage** — Haiku works with a host; other providers and org policies were not tested.
8. **Queue/steer** — the exact CLI behavior when a user message arrives during a pending question was not tested.

## Sources and evidence

**Docs (all accessed 2026-12-05):**

- [Agent SDK — Handle approvals and user input](https://code.claude.com/docs/en/agent-sdk/user-input): `AskUserQuestion` triggers `canUseTool`; question/answer schema; previews; limits; subagent limitation.
- [Agent SDK — TypeScript reference](https://code.claude.com/docs/en/agent-sdk/typescript#canusetool): `CanUseTool`, `PermissionResult`, `toolConfig`.
- [CLI reference](https://code.claude.com/docs/en/cli-reference#cli-flags): `--permission-prompt-tool`, `--permission-prompts`, `--tools`, `--allowedTools`.
- [Headless — Turn off permission prompts](https://code.claude.com/docs/en/headless#turn-off-permission-prompts-in-unattended-runs): `--permission-prompts none` removes `AskUserQuestion`.
- [Tools reference — AskUserQuestion](https://code.claude.com/docs/en/tools-reference#askuserquestion-tool-behavior): permission "No"; Other/free text; timeout.
- [Settings reference — askUserQuestionTimeout](https://code.claude.com/docs/en/settings-reference#askuserquestiontimeout).
- [Errors — Permission prompt tool returned an invalid result](https://code.claude.com/docs/en/errors#permission-prompt-tool-returned-an-invalid-result): one text block; allow/deny; `updatedInput`.
- [Hooks — Defer a tool call for later](https://code.claude.com/docs/en/hooks#defer-a-tool-call-for-later): `-p` + single tool call; ends the turn.

**Local code (read-only):**

- `app/server/live-session.mjs:232-243` — spawn args; no permission host.
- `app/server/live-session.mjs:403-438` — outbound control-request envelope and pending map.
- `app/server/live-session.mjs:452-478` — `initialize` handshake (already sent for per-task stop).
- `app/server/live-session.mjs:607-632` — only `control_response` is treated as control; everything else becomes an event.
- `app/server/session-registry.mjs:244-284`, `:300-359` — session creation/attach calls `live.start`.
- `app/server/sessions-http.mjs:364-391` — `send`/`interrupt`/`stop` endpoints to model the answer endpoint on.
- `scripts/permission-server.mjs:72-88` — MCP permission tool request/response shape.
- `notes/FINDINGS.md:195-211` — permission prompt tool is hidden but functional; allow/deny shape; `tool_use_id` join.
- `notes/FINDINGS.md:252-267` — concurrent requests; no CLI-side timeout.
- `brand/question-mode.html` — six-way UI study (read-only); its baseline now shows "tool not offered" and documents the stdio control path.

**SDK/binary inspection:**

- `@anthropic-ai/claude-agent-sdk@0.3.337`, `sdk.mjs` (npm tarball, inspected in `%TEMP%`): the SDK adds `--permission-prompt-tool=stdio` when `canUseTool` is supplied; `processControlRequest` handles `can_use_tool`; `handleControlRequest` writes the `control_response` envelope; `toolConfig.askUserQuestion.previewFormat` sets `CLAUDE_CODE_QUESTION_PREVIEW_FORMAT`.
- `C:\Users\dev\.local\bin\claude.exe` 2.1.327: read as latin1 and searched for ASCII strings (`AskUserQuestion`, `can_use_tool`, `permission-prompt-tool`, `requires_user_interaction`). Short quoted fragments: `requiresUserInteraction(){return!0}`, `The user did not answer the questions.`, `ask_user_question_unanswered_v1`. This is how the routing/result-mapper claims above were checked; the live probe is the authoritative runtime evidence.

**Probe artifacts:**

- `%TEMP%\ask-probe\stdout.jsonl` — full stream for the successful Haiku run.
- `%TEMP%\ask-probe\control.jsonl` — control request/response.
- `%TEMP%\ask-probe\summary.json` — cost/usage summary.
- Availability probes: invalid API key, killed after `system/init`; no model credits. The live run used Haiku only; cost **$0.007**.
