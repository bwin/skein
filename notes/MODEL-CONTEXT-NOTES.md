# Model & context telemetry — Claude Code 2.1.327 stream-json

Measured 2026-11-30 against `claude.exe` **2.1.327** (`claude-fable-5-2`) on Windows,
using the same spawn shape as the app:

```
claude -p --input-format stream-json --output-format stream-json --verbose
  --include-partial-messages --permission-mode acceptEdits --session-id <uuid>
```

Two-turn probe, no subagents, one `Read` of `HARVEST.md`:

- Turn A: “Open HARVEST.md and answer with its exact number of lines. Use no other tools.”
- Turn B: “Answer with exactly: next row. Use no tools.”

Raw capture: `%TEMP%\skein-model-probe\context-probe.jsonl` (37 events, 66,034 bytes,
SHA-256 `00000001…0000001`). Arrival times are in `context-probe.arrivals.jsonl`.

**Bottom line**

- `system/init.model` gives the model **ID** immediately; there is no display name or
  separate model-version field in the stream.
- The context **window** appears only on `result` (`modelUsage[model].contextWindow`), not
  on `init` and not during streaming.
- **Context used** is the **prompt tokens of the last API request**:
  `input_tokens + cache_read_input_tokens + cache_creation_input_tokens`.
  In this probe that is exactly what Claude Code’s own `/context` reports: **40,000**.
- Do **not** use `result.usage` totals or `result.modelUsage` for context. The former sums
  every API call in the result segment; the latter is cumulative and includes subagents.
- Adding the last response’s `output_tokens` gives the projected next-request context
  (40,005 at turn B), but Claude Code’s `/context` excludes it (40,000). The difference is
  the assistant’s last reply (5 tokens here).
- `/context` is a **$0 local command** and exposes a structured `context_usage` object, but
  it is **not read-only**: it appends a report (~2-3k tokens) to the transcript, which the
  next `/context` can count. Use it on demand, not as a polling meter.

---

## 1. What was measured

### 1.1 Event timing (ms from spawn)

| Event | Arrival | Notes |
|---|---:|---|
| `system/init` | 2,205 | model, CLI version, session ID, tools |
| `stream_event` `message_start` | 3,170 | first request; prompt tokens present |
| `assistant` | 3,513 | `message.usage.output_tokens` was **16**, not final 70 |
| `stream_event` `message_delta` | 3,617 | final usage for request A1 (70 output) |
| `user` (tool result) | 3,695 | `Read` result |
| `stream_event` `message_start` | 4,479 | request A2 after tool result |
| `stream_event` `message_delta` | 4,485 | final usage A2 (10 output) |
| `result` index 0 | 4,503 | turn A complete; `modelUsage` first appears |
| `system/init` (again) | 5,355 | init is re-emitted at the next turn |
| `stream_event` `message_start` | 6,003 | request B1 |
| `stream_event` `message_delta` | 6,011 | final usage B1 (5 output) |
| `result` index 1 | 6,024 | turn B complete |

`system/init` is not a once-per-process event in streaming-input mode; it repeats at turn
boundaries. Treat it as a snapshot refresh, not a new session.

### 1.2 Request-level token accounting

| Request | `input` (uncached) | `cache_read` | `cache_creation` | prompt = sum | `output` | prompt + output |
|---|---:|---:|---:|---:|---:|---:|
| A1 (planning / tool_use) | 2 | 15,000 | 17,998 | **33,000** | 70 | 33,070 |
| A2 (end_turn, after Read) | 2 | 32,998 | 6,940 | **39,940** | 10 | 39,950 |
| B1 (end_turn) | 2 | 39,938 | 60 | **40,000** | 5 | 40,005 |

Growth is explainable and confirms what is in context:

- A1 → A2: **+6,940** = A1’s 70 output tokens + 6,870 tokens of `Read` tool result.
- A2 → B1: **+60** = A2’s 10 output tokens + 50 tokens for the new user message.

The tool result and the assistant’s reply are therefore both in the next request’s prompt.
The deltas are derived by subtraction; the API does not expose a separate “tool result
tokens” field.

### 1.3 Result-level values (and why they mislead for context)

| Value | Turn A result | Turn B result |
|---|---:|---:|
| `usage.input_tokens` | 4 | 2 |
| `usage.cache_read_input_tokens` | 47,998 | 39,938 |
| `usage.cache_creation_input_tokens` | 24,938 | 60 |
| `usage.output_tokens` | 80 | 5 |
| naive `usage` prompt sum | **72,940** | **40,000** |
| `usage.iterations.length` | 1 | 1 |
| last iteration prompt | **39,940** | **40,000** |
| last iteration + output | 39,950 | 40,005 |
| `modelUsage[model].contextWindow` | 1,000,000 | 1,000,000 |
| `modelUsage[model].maxOutputTokens` | 128,000 | 128,000 |
| `total_cost_usd` (cumulative) | 0.4900000 | 0.5000000 |
| per-result cost delta | 0.4900000 | 0.0100000 |
| `num_turns` | 2 | 1 |

The Turn A top-level `usage` is **72,940** because it is the sum of both API calls’
prompts (33,000 + 39,940; each already includes its 2 uncached input tokens). It is not
a context size. In Turn B there is only one API call, so the top-level sum happens to
equal the prompt.

`usage.iterations` is the **last request’s** per-iteration usage, not a list of all
requests in the turn. In all 17 result events across the captured fixtures and both fresh
results it had exactly one entry, and that entry matched the last `message_delta.usage`.
Treat it as a fallback for the last request, not as a turn total.

### 1.4 Every `modelUsage` field observed

| Field | Turn A result | Turn B result |
|---|---:|---:|
| `inputTokens` | 4 | 6 |
| `outputTokens` | 80 | 85 |
| `cacheReadInputTokens` | 47,998 | 87,936 |
| `cacheCreationInputTokens` | 24,938 | 24,998 |
| `webSearchRequests` | 0 | 0 |
| `costUSD` | 0.4900000 | 0.5000000 |
| `contextWindow` | 1,000,000 | 1,000,000 |
| `maxOutputTokens` | 128,000 | 128,000 |
| `thinkingTokens` | 0 | 0 |
| `cacheCreationEphemeral5mInputTokens` | 0 | 0 |
| `cacheCreationEphemeral1hInputTokens` | 24,938 | 24,998 |
| `canonicalModel` | `claude-fable-5-2` | `claude-fable-5-2` |
| `provider` | `firstParty` | `firstParty` |
| `costBasis` | `list` | `list` |

`model_usage_since_last_result` for Turn B is the per-result delta:
`inputTokens:2, outputTokens:5, cacheReadInputTokens:39938,
cacheCreationInputTokens:60, costUSD:0.0100000`, with the same
`contextWindow`/`maxOutputTokens`/`canonicalModel`/`provider`/`costBasis`.
For Turn A (first result) it equals the cumulative `modelUsage` above.

`usage.iterations` entries carry the same prompt/output/cache fields as the request
table, plus `cache_creation.{ephemeral_5m_input_tokens,ephemeral_1h_input_tokens}` and
`type:"message"` in this session.

---

## 2. Field table — stream-json

| Field | Where | Meaning | Reliability |
|---|---|---|---|
| `model` | `system/init` | Model ID used by the session (`claude-fable-5-2`) | High. Available at startup and each turn. No display name. |
| `claude_code_version` | `system/init` | CLI version (`2.1.327`) | High. This is **not** the model version. |
| `session_id` | `system/init`, every event | Session UUID | High. |
| `message.model` | `assistant` | Model that served that message; `<synthetic>` for local commands | High. Ignore `<synthetic>` for the model label. |
| `parent_tool_use_id` | `assistant` / `user` | `null` for main thread; Task tool-use ID for subagent messages | High. Default stream forwards some subagent messages (tool use/results), not all. |
| `message.usage` | `assistant` | Per-message usage snapshot | Prompt fields correct; **`output_tokens` can be partial** (16 vs 70 in A1). Do not finalize output here. |
| `event.message.usage` | `stream_event` `message_start` | Per-request usage before content | Prompt fields correct; `output_tokens` may be partial. Earliest used-token signal. |
| `event.usage` | `stream_event` `message_delta` | Final usage for that API call | **High.** Use this for live context and output. |
| `event.usage.iterations` | `message_delta` / `result.usage` | Per-iteration usage; may include `advisor_message` / `compaction` | High, but filter those types (see §4.3). |
| `usage.input_tokens` | `result` | Sum of **uncached** input tokens for main-loop calls in this segment | High for accounting; **not** the whole prompt. |
| `usage.cache_read_input_tokens` | `result` | Sum of cache-read tokens | High; included in prompt. |
| `usage.cache_creation_input_tokens` | `result` | Sum of cache-write tokens | High; included in prompt. |
| `usage.output_tokens` | `result` | Sum of outputs in segment | High for accounting; not context. |
| `usage.iterations` | `result` | Last request’s per-iteration usage | High; usually one entry. Empty on local-command results. |
| `modelUsage[model].inputTokens` | `result` | Cumulative per-model **uncached** input (incl. subagents/sidechains/compaction) | High, but **cumulative**; not context. |
| `modelUsage[model].cacheReadInputTokens` | `result` | Cumulative cache reads | High; not context. |
| `modelUsage[model].cacheCreationInputTokens` | `result` | Cumulative cache writes | High; not context. |
| `modelUsage[model].outputTokens` | `result` | Cumulative outputs | High; not context. |
| `modelUsage[model].contextWindow` | `result` | Model context window (1,000,000 here) | **High; the only stream field for the window.** Not before the first result; present on every result. |
| `modelUsage[model].maxOutputTokens` | `result` | Max output per response (128,000 here) | High. Not part of the input window. |
| `modelUsage[model].canonicalModel` | `result` | Pricing canonical ID; may differ from key | High, but it is a pricing ID, not a display/semantic version. |
| `modelUsage[model].provider` | `result` | `firstParty`, `bedrock`, `vertex`, … | High. |
| `modelUsage[model].costBasis` | `result` | `list`, `managed`, `unknown` | High. |
| `model_usage_since_last_result[model]` | `result` | Per-result delta of the above, same shape | High. Use for per-turn cost; includes subagents. |
| `total_cost_usd` | `result` | Cumulative estimated session cost | High. **Diff successive results**; do not sum. |
| `num_turns` | `result` | Model round-trips within the turn | High, but not a user-turn count; can exceed the top-level `message_delta` count (e.g. 3 vs 2 in `concurrent-2.jsonl`). |
| `result_index` | `result` | Delivery sequence in this run (0, 1, …) | High. |
| `subagent_stats` | `result` | Counts only (`spawned`, `completed`, `by_type`, …) | High, but **no token/context values**. |
| `context_usage` | `assistant` (only after `/context`) | Structured `/context` report | High. `total_tokens`, `raw_max_tokens`, `percentage`, `categories`, … |
| `local_command` | `result` (after `/context`) | `"context"` | High. Marks a $0 local command; `usage` is zero and `num_turns` is 0. |
| `local_command_run` | `assistant` (after `/context`) | `{command:"context",args:""}` | High. |

`input_tokens` is the **uncached residual**, not the whole prompt. The prompt size is
`input_tokens + cache_read_input_tokens + cache_creation_input_tokens`; do not use
`input_tokens` alone as context.

`result.usage` and `result.usage.iterations` cover the **main loop only** (schema:
“MAIN AGENT LOOP ONLY — excludes Task subagent, sidechain, and auxiliary model calls”).
`modelUsage` and `model_usage_since_last_result` cover main loop + Task subagents +
sidechains + compaction (schema docs). In `subagent-forwarded.jsonl`,
`result.usage.output_tokens` is 330 while `modelUsage.outputTokens` is 1,100; the
difference is subagent usage.

---

## 3. Field table — on-disk session

Path: `C:\Users\dev\.claude\projects\C--work-orchard\<session>.jsonl`.
The probe session is `f0e1d2c3-0000-4000-8000-000000000014` (62 lines after the
`/context` probes).

| Entry / field | Meaning | Reliability |
|---|---|---|
| `assistant.message.usage` | Final per-API-call usage (same token fields as `message_delta`) | High. Best disk fallback if stdout was missed. |
| `assistant.requestedModel` | Requested model (`claude-fable-5-2`) | High. |
| `assistant.promptCacheRequested` | Cache TTL requested (`"1h"`) | High. |
| `assistant.version` | CLI version (`2.1.327`) | High. |
| `api-request.params.model` | Model sent to the API | High. |
| `api-request.params.max_tokens` | `128000` | High. |
| `api-request.params.context_management` | API edit config (`clear_thinking_20251015`) | High, but this is **not** context usage. |
| `api-request.base` / `keep` / `tail` | Previous request ID, retained count, message-hash tail | High for request lineage; **no token counts**. |
| `api-request.cacheControl` / `requestDigest` / `shapeHash` | Cache breakpoints, digest, shape hash | High; no token counts. |
| `api-request-shape.shape` | Full `system` (3 blocks) and `tools` (16) definitions | High; no token counts. |
| `api-request-blob.message` | Message content by hash | High; no token counts. |
| `cost-state.modelUsage` | Cumulative per-model usage/cost | High; **no `contextWindow`, `maxOutputTokens`, or `canonicalModel`**. |
| `cost-state.totalCostUSD` | Cumulative cost | High. |
| `attachment` type `model` | `{identity:{modelId, marketingName:"Fable 5.2", knowledgeCutoff:"June 2026"}}` | High, but **disk only**; not in stream-json. |
| `attachment` type `prompt_snapshot` | `systemPrompt`, `tools`, `systemTurns`, … | High; large; no token counts. |
| `attachment` type `budget_usd` | `{used,total,remaining}` for `--max-budget-usd` | High. |
| `system/local_command` (`subtype:"local_command"`) | `/context` result, with `contextUsage` | High; **only after `/context`**. |
| `contextUsage.total_tokens` | Context used (40,000 first run) | See §4. Labeled “Estimated tokens in use”. |
| `contextUsage.raw_max_tokens` | Window the usage is measured against (1,000,000) | High. This is the **resolved autocompact window**, not necessarily the hard model limit. |
| `contextUsage.percentage` | Rounded `total_tokens / raw_max_tokens` (4) | High; integer, 0–100+. |
| `contextUsage.categories` | `[{name,tokens,kind}]`; kinds `used`, `deferred`, `buffer`, `free` | High. Only `used` rows sum to `total_tokens`. |
| `contextUsage.over_limit` | Optional `{tokens_over,kind}` | High when present. |
| `data-flow-records` | **Absent** in this session/version | No such entries found. |
| `tokenUsageMirror` / `contextUsageMirror` | Internal binary fields | **Not present** in session files. |

### 3.1 Exact entry keys observed

- `api-request`: `type, sessionId, id, timestamp, version, querySource, shapeHash,
  params, base, keep, tail, cacheControl, requestDigest`. (`base` is absent on the first
  request; `params` keys are `model, betas, max_tokens, thinking, context_management,
  output_config`.)
- `api-request-shape`: `type, sessionId, shapeHash, timestamp, version, shape`.
  `shape` keys: `system, tools`.
- `api-request-blob`: `type, sessionId, hash, message`.
- `cost-state`: `type, sessionId, totalCostUSD, totalAPIDuration,
  totalAPIDurationWithoutRetries, totalToolDuration, totalLinesAdded, totalLinesRemoved,
  totalDuration, startTime, modelUsage, hasUnknownModelCost`.
- `cost-state.modelUsage[model]`: `inputTokens, outputTokens, thinkingTokens,
  cacheReadInputTokens, cacheCreationInputTokens, cacheCreationEphemeral5mInputTokens,
  cacheCreationEphemeral1hInputTokens, webSearchRequests, costUSD`. No window fields.
- `assistant` (disk): `parentUuid, isSidechain, message, toolInputStreamMs,
  wireToolInputs, apiBlockIndex, requestId, requestRef, requestedModel,
  promptCacheRequested, type, uuid, timestamp, advisorModel, effort, perTurnEffort,
  madeBy, userType, entrypoint, cwd, sessionId, version, gitBranch`. Some optional keys
  are absent on some messages.
- `system/local_command` (after `/context`): `parentUuid, isSidechain, type, subtype,
  content, level, timestamp, uuid, isMeta, contextUsage, commandRun, userType,
  entrypoint, cwd, sessionId, version, gitBranch`.
- `contextUsage`: `model, total_tokens, raw_max_tokens, percentage, categories,
  mcp_tools, memory_files, agents, skills` (plus optional `over_limit`).
- `attachment` types observed: `environment, model, deferred_tools_delta,
  agent_listing_delta, skill_listing, budget_usd, instructions, session_context, date,
  credential_org, remote_session_change, advisor_tool, prompt_snapshot`.
- `data-flow-records`: **none found**.

Important: `api-request`, `api-request-shape`, and `api-request-blob` contain **no token
counts**. `cost-state` has cumulative token/cost totals, but **no context window**. The
only explicit context report on disk is `contextUsage`, written by `/context`.

---

## 4. How to compute “context used”

### 4.1 Recommended formula (CLI parity)

```js
function promptTokens(usage) {
  if (!usage) return null;
  const base = (usage.input_tokens ?? 0)
             + (usage.cache_read_input_tokens ?? 0)
             + (usage.cache_creation_input_tokens ?? 0);
  // The CLI returns the top-level shape when it has no prompt tokens or no iterations.
  if (base === 0 || !Array.isArray(usage.iterations)) return base;
  for (let i = usage.iterations.length - 1; i >= 0; i--) {
    const u = usage.iterations[i];
    if (!u || u.type === "advisor_message" || u.type === "compaction") continue;
    if (typeof u.input_tokens !== "number") break;
    return (u.input_tokens ?? 0)
         + (u.cache_read_input_tokens ?? 0)
         + (u.cache_creation_input_tokens ?? 0);
  }
  return base;
}

// Live: use message_delta.usage (or message_start.message.usage for the earliest value).
// Final: use result.usage.iterations, or the last message_delta before the result.
// Do NOT pass result.usage itself as a fallback: its top level sums every request.
const used = promptTokens(lastMessageDelta.usage);
```

This is exactly the CLI’s low-level `used_tokens` computation. In the 2.1.327 binary:

```js
// dn({messages,...}) — context-window state
let y = Hat(messages);                       // last assistant usage
let b = y ? y.input_tokens
          + y.cache_creation_input_tokens
          + y.cache_read_input_tokens : 0;    // no output tokens
```

`Mhe(usage)` (used by `Hat`) picks the **last non-advisor/non-compaction iteration** when
`iterations` is present, otherwise the usage object itself. That is why the filter above
matters if a request runs several sampling iterations.

### 4.2 Evidence and margins

| Candidate | Turn A | Turn B | Verdict |
|---|---:|---:|---|
| (a) last iteration prompt | **39,940** | **40,000** | **Recommended. Exactly matches `/context` (40,000).** |
| (b) (a) + `output_tokens` | 39,950 | 40,005 | Full transcript after the reply; +5 at B over `/context`. |
| (c) top-level `result.usage` prompt sum | 72,940 | 40,000 | Wrong at A (double counts two requests); only looks right at B because B has one request. |
| (d) cumulative `modelUsage` prompt sum | 72,940 | 112,940 | Grows every turn; includes subagents; not context. |

`/context` on the same session, after turn B:

```json
{
  "model": "claude-fable-5-2",
  "total_tokens": 40000,
  "raw_max_tokens": 1000000,
  "percentage": 4,
  "categories": [
    {"name":"System prompt","tokens":3600,"kind":"used"},
    {"name":"System tools","tokens":7200,"kind":"used"},
    {"name":"MCP tools","tokens":1200,"kind":"used"},
    {"name":"MCP server instructions","tokens":800,"kind":"used"},
    {"name":"MCP tools (deferred)","tokens":11000,"kind":"deferred"},
    {"name":"System tools (deferred)","tokens":14000,"kind":"deferred"},
    {"name":"Custom agents","tokens":1200,"kind":"used"},
    {"name":"Memory files","tokens":1000,"kind":"used"},
    {"name":"Skills","tokens":9600,"kind":"used"},
    {"name":"Messages","tokens":15400,"kind":"used"},
    {"name":"Autocompact buffer","tokens":33000,"kind":"buffer"},
    {"name":"Free space","tokens":927000,"kind":"free"}
  ]
}
```

`contextUsage.total_tokens` is 40,000 = the sum of the `used` rows, and equals (a)
exactly. The markdown report says “40.0k / 1m (4%)”; `percentage` is rounded to an
integer. The `Messages` row is 15,400; the rest of the used total is the system/tool/skill
prefix. The `Skills` row is the skills listing: 96 entries, 28 of them name-only, 28,800
characters.

Margins:

- (a) vs `/context`: **0 tokens** at B. In this session, exact.
- (b) vs `/context`: **+5 tokens** at B (0.0005% of 1M), **+10** at A (0.0010%).
- (b) vs the next request’s prompt: **−50 tokens** at B, because the next request also
  contains the new user message (“Answer with exactly: next row…”).
- (a) vs the next request’s prompt: **−60** at B (10 assistant output + 50 user message);
  at A, **−6,940** (70 assistant output + 6,870 tool result).

So (a) is the context **the last request saw**. (b) is the context **after the assistant
finished** (before the next user message). At a normal turn end, `/context` reported
exactly (a) (40,000). Once extra messages are added (for example a prior `/context`
report), `/context`’s `total_tokens` can grow beyond the last prompt, while the CLI’s
low-level `used_tokens` tracker still uses the last assistant request’s prompt.

### 4.3 Edge cases

- **Multiple sampling iterations.** If `usage.iterations` contains `advisor_message` or
  `compaction`, skip them and take the last real iteration, as the CLI’s `Mhe` does. If
  `iterations` is absent/empty on a single request’s usage, use that request’s top-level
  usage. For `result.usage`, an empty `iterations` means keep the last `message_delta`
  (or read the last `assistant.message.usage` from disk); never use `result.usage`’s
  top-level sum for a multi-call turn.
- **Multiple models / fallback.** `result.modelUsage` can contain several entries; it is
  cumulative and includes subagents. Use the model from the last non-synthetic
  `assistant.message.model` (or `init.model` before the first reply) and that model’s
  `contextWindow`. If a fallback served the last request, the window may change; do not
  use a single hardcoded window.
- **Subagents.** `result.usage`/`iterations` are main-loop only. `modelUsage` includes
  subagent calls, so it is larger and not a context measure. `subagent_stats` has no
  tokens. See §6.
- **Compaction.** A compaction can reset/shrink the context. The usage of the next request
  reflects it. `/context` can report `over_limit` with kind `compaction_window`. No
  compaction occurred in this probe, so this was not exercised.
- **Local commands.** A `/context` result has `usage` zeros, `iterations: []`,
  `num_turns: 0`, and a cumulative `total_cost_usd`. Do not update token/cost telemetry
  from it as if it were a paid turn.

### 4.4 Is it exact or an estimate?

- **Exact** for “prompt tokens of the last API request”: the API-reported
  `input + cache_read + cache_creation` is exact token accounting for that request.
- **An estimate** for “the whole conversation right now”: it excludes the assistant
  reply that request produced, any unsent user text, and client-side-only/local-command
  messages not sent in that request. Add `output_tokens` for a projected next-request
  value, and accept that the next user message will add more.
- `contextUsage.total_tokens` is explicitly described by the CLI schema as “Estimated
  tokens in use, unclamped”; in this test it matched the API prompt exactly. Treat it as
  the CLI’s own estimate, not a billing measurement.

---

## 5. What to show in the UI

| UI element | Source | Suggested label / behavior |
|---|---|---|
| Model | `init.model`, then last non-synthetic `assistant.message.model` | `claude-fable-5-2` honestly. `Fable 5.2` only if you add a mapping or read the disk `attachment` type `model`. |
| Model version | — | No separate semantic version in stream. Do **not** show `claude_code_version` as the model version. Show “Claude Code 2.1.327” separately if useful. |
| Context window | `result.modelUsage[model].contextWindow`; or `/context` `raw_max_tokens` | `1,000,000 tokens` here. Label it “model window”; if using `raw_max_tokens`, “autocompact window”. They were both 1M here but can differ. |
| Used tokens | (a) from `message_start` / `message_delta` / `result.usage.iterations` | `40,000` here. Show “as of last request”; the assistant’s last reply is not included until the next request. |
| Percent | `used / window * 100`; or `/context` `percentage` | `4.0%` precise; the CLI rounds to `4%`. |
| Buffer / free space | `/context` `categories` only | `33,000` autocompact buffer, `927,000` free here. Not in the normal stream; do not fabricate. |
| Category breakdown | `/context` `context_usage.categories` | Optional “Show context” card; categories are available only when `/context` runs. |

**Availability timeline**

- **Before first turn:** model ID and CLI version from `system/init` (~2.2s). Context
  window is **not** available. Show used as “—”, or show a used-token count once the
  first request starts, without a percentage.
- **First request starts:** `message_start.message.usage` gives the prompt (33,000 at
  A1). Output is not final.
- **Each API call ends:** `message_delta.usage` gives final prompt + output for that call
  (39,940 at A2, 40,000 at B1). Update the used meter here.
- **First result:** `modelUsage[model].contextWindow` and `maxOutputTokens` appear
  (4,503ms). Now the percentage is computable. Reconcile used with
  `result.usage.iterations`.
- **Every later result:** same window (unless the model changed); cost is cumulative.
- **Only if `/context` is run:** `context_usage.total_tokens` / `raw_max_tokens` /
  `percentage` / `categories` are available on the synthetic `assistant` event and the
  `result` (`local_command:"context"`).

A reasonable UI state machine:

1. `init` → set model, CLI version, session ID; window = unknown.
2. `message_start` → set `used = promptTokens(event.message.usage)`; keep window unknown.
3. `message_delta` → update `used` and `output`; if `iterations` present, use the last
   real iteration.
4. `assistant` with `context_usage` → render the context card; do not treat
   `<synthetic>` as a model reply.
5. `result` → set `window = modelUsage[model].contextWindow`, `maxOutput =
   modelUsage[model].maxOutputTokens`; reconcile `used` with
   `usage.iterations`; update cumulative cost and per-turn cost.
6. If `model` changed, replace the model label and window.

---

## 6. What is unavailable or ambiguous

### 6.1 Per-subagent context

By default (the app’s spawn), **only partially available**:

- `subagent_stats` is counts only: `spawned`, `completed`, `failed`, `by_type`, etc.
- Some subagent messages do appear with `parent_tool_use_id`. In `subagent-plain.jsonl`
  (no `--forward-subagent-text`), the subagent’s `Read` tool_use assistant message
  carried `input 2`, `cache_creation 27,698`, `output 16` — a prompt of 27,700 — and its
  tool result was visible. But the subagent’s **final assistant text is not forwarded**,
  so you cannot compute its final context.
- `result.usage`/`iterations` cover the main loop; `modelUsage` aggregates subagent
  tokens and cost. You cannot split them by subagent.
- The `<usage>subagent_tokens: N` line in a Task tool result is a total token count from
  the subagent, not its context size, and it lives in tool-result text.

With `--forward-subagent-text` (not used by the app), the subagent’s text/thinking
assistant messages are also forwarded with `parent_tool_use_id` and `message.usage`
prompt tokens. In `subagent-forwarded.jsonl` the forwarded prompts were 27,900 then
36,200, so the last request’s per-subagent context can be approximated from the last
forwarded message. But there are no `message_delta` events for subagent calls and
`output_tokens` can be a snapshot, so it is not equivalent to the main-loop meter. Adding
the flag also substantially increases stream volume.

### 6.2 Model semantic version / marketing name

- Stream: `init.model` = `claude-fable-5-2`; `assistant.message.model` = the same;
  `modelUsage` key / `canonicalModel` = `claude-fable-5-2`. `canonicalModel` is a pricing
  canonical ID, not a display version.
- CLI version: `init.claude_code_version` = `2.1.327`; disk entry `version` =
  `2.1.327`; `api-request.version` = `2.1.327`.
- Marketing name: **disk only**, in `attachment` type `model`:
  `identity.modelId = "claude-fable-5-2"`, `identity.marketingName = "Fable 5.2"`,
  `identity.knowledgeCutoff = "June 2026"`. The system prompt text on disk also says
  “Claude Fable 5.2”, but that is prompt text, not telemetry.
- There is no `modelVersion`, `displayName`, or `semanticVersion` field in the stream.

### 6.3 Context during streaming

- Context is only measurable at request boundaries. Between the last `message_delta` and
  the next `message_start`, the assistant’s reply (and any local-command output) is not in
  the measured prompt. Add `output_tokens` for a projected value; the next user message is
  not known until it is sent.
- `message_start.message.usage.output_tokens` and the stdout `assistant.message.usage`
  can be partial (16 vs final 70 in A1). Prompt fields are reliable at `message_start`;
  output is reliable at `message_delta`.
- `assistant.message.usage` on disk is final, but the stdout `assistant` event is a
  snapshot; do not use stdout assistant output counts as final.

### 6.4 Window vs autocompact window

- `modelUsage.contextWindow` is the model’s context window (1,000,000 here).
- `contextUsage.raw_max_tokens` is “the window usage is measured against: the resolved
  autocompact window — the model’s believed limit, or a smaller compaction-policy window
  (a configured value, or e.g. the 200K boundary on 1M-window models).”
- In this session both are 1,000,000, and the report shows a 33,000 autocompact buffer.
  If the app ever sets `--autocompact` or inherits a smaller policy window, the
  denominator may be smaller than `contextWindow`. Prefer `raw_max_tokens` when available.

### 6.5 Other absent/ambiguous data

- `data-flow-records`: **no such entries** in this session or the other project
  transcripts. Do not depend on them.
- `api-request`, `api-request-shape`, `api-request-blob`: **no token counts**. The shape
  contains the full system prompt/tools but no usage.
- `init.capabilities` (`msg_lifecycle_v1`, `interrupt_receipt_v1`, …) and
  `api-request.params.context_management` are protocol/config fields, not token or
  context-usage data.
- `cost-state.modelUsage`: **no `contextWindow` / `maxOutputTokens` / `canonicalModel`**.
  Use the stdout `result.modelUsage` for the window.
- `total_cost_usd` is cumulative, not per-turn; `duration_api_ms` on a later result can
  also look cumulative (2,000 then 2,700). Use `model_usage_since_last_result` for
  per-turn cost and arrival timestamps for timing.
- A `/context` result’s `total_cost_usd` is the session cumulative (0.5000000), not a
  new charge; its `usage` is zero and `iterations` is empty.

---

## 7. `/context` — the explicit context report

`/context` is a **local command** in 2.1.327. It is listed in `init.slash_commands` and
works in `-p` mode. It does **not** call the model.

`claude --help` documents `--debug [filter]` only with examples (`hooks`, `mcp`); it
does not list a context/token category. `claude --debug=context -p "/context"
--output-format json` ran and produced no extra diagnostics (cost $0). `--help` also
exposes `--autocompact <auto|tokens>` (auto-compact window, at least 100k), which is the
setting behind the `/context` `raw_max_tokens` denominator.

### 7.1 Fresh session

```
claude -p "/context" --output-format json --max-budget-usd 0.25
```

Result: `local_command:"context"`, `num_turns:0`, `usage` all zero,
`total_cost_usd:0`, `modelUsage:{}`, and `result` is the markdown report:

```
## Context Usage

**Model:** claude-fable-5-2
**Tokens:** 24.6k / 1m (2%)
...
| Messages | 10 | 0.0% |
| Free space | 942.4k | 94.2% |
| Autocompact buffer | 33k | 3.3% |
```

Cost: **$0**. Fresh-session report was 24.6k because it had only the `/context` command
message (`Messages: 10`); the loaded MCP tools/instructions were included.

### 7.2 Existing session via `--resume`

```
claude -p "/context" --resume f0e1d2c3-0000-4000-8000-000000000014 \
  --output-format json --max-budget-usd 0.05
```

Result: `total_tokens: 40000`, `raw_max_tokens: 1000000`, `percentage: 4`,
`Messages: 15400`. Cost: **$0**. This exactly matched the computed prompt of turn B.

Side effect: it appended entries to the transcript, including a user message
`/context` (wrapped in `<local-command-caveat>` / `<command-name>`), a
`system/local_command` entry with `contextUsage`, a `last-prompt`, and a `cost-state`.
The raw stdout capture is unaffected.

### 7.3 Live over stream-json

Send a normal user turn with `content: "/context"` on stdin. The stream emits:

- `assistant` with `message.model:"<synthetic>"`, zero usage, plus:
  - `context_usage` — the structured object (`total_tokens`, `raw_max_tokens`,
    `percentage`, `categories`, `mcp_tools`, `memory_files`, `agents`, `skills`)
  - `local_command_run` — `{command:"context",args:""}`
  - `local_command_source` — the markdown wrapped in `<local-command-stdout>`
- `result` with `local_command:"context"`, `num_turns:0`, zero `usage`,
  `iterations:[]`, and the markdown in `result`.

On a resumed `/context` result, `modelUsage` is the restored cumulative session total
(it still has `contextWindow` / `maxOutputTokens` / `costUSD`, but no
`canonicalModel` / `provider` / `costBasis`). Do not treat it as a new turn.

Cost: **$0**. In the live probe, after one prior `/context` report, it reported
**43,000**, i.e. **+3,000** versus the first report. The prior report is now in
`Messages`, partly offset because this process had no MCP tools/instructions loaded; do
not read the net delta as the report’s exact token cost. Repeated `/context` calls do
grow the context, so do not poll it.

**Recommendation:** use the formula in §4.1 for the live meter. Offer `/context` as an
explicit “Show context” action only, when the session is idle, and render
`context_usage.categories` from the synthetic assistant event. Do not spawn
`claude -p "/context" --resume <id>` on every poll: it is a second process, it appends
to the session, and it can collide with an active session.

---

## 8. Costs

The probe used `--max-budget-usd 1.20` only as a guard; the app’s spawn does not include
it.

| Step | Cost |
|---|---:|
| Turn A (`result_index 0`, 2 API calls) | **$0.4900000** |
| Turn B (`result_index 1`, 1 API call) | **$0.0100000** |
| **Two-turn session total** | **$0.5000000** |
| `/context` fresh (`-p`, new session) | **$0.00** |
| `/context --resume` (existing session) | **$0.00** |
| Live `/context` over stream-json | **$0.00** |
| `--debug=context -p "/context"` | **$0.00** |
| **Probe total** | **$0.5000000** |

Per-result cost is the delta of `total_cost_usd`, or
`result.model_usage_since_last_result[model].costUSD`:

```js
const perTurn = result.model_usage_since_last_result?.[model]?.costUSD
  ?? (result.total_cost_usd - previousTotalCostUsd);
```

`model_usage_since_last_result` includes subagent calls; `result.usage` token counts do
not. Use the former for money, the latter (or `iterations`) for main-loop context.

The `/context` result’s `total_cost_usd` is the session cumulative (0.5000000) even
though its `duration_api_ms` is 0 and its `usage` is zero. Do not add it as a new charge.

---

## 9. Reproduction artifacts

All probe files are in `%TEMP%\skein-model-probe` (no app code changed):

| File | Size | SHA-256 |
|---|---:|---|
| `context-probe.jsonl` | 66,000 | `0000000100000001000000010000000100000001000000010000000100000001` |
| `context-probe.arrivals.jsonl` | 3,600 | `0000000200000002000000020000000200000002000000020000000200000002` |
| `context-probe.meta.json` | 970 | `0000000300000003000000030000000300000003000000030000000300000003` |
| `context-live.jsonl` | 48,000 | `0000000400000004000000040000000400000004000000040000000400000004` |
| `context-command-output.txt` | 9,900 | `0000000500000005000000050000000500000005000000050000000500000005` |
| `context-resume-output.txt` | 10,200 | `0000000600000006000000060000000600000006000000060000000600000006` |
| Session transcript | 416,000 | `0000000700000007000000070000000700000007000000070000000700000007` |

Commands:

```powershell
# Two-turn probe (repo capture harness; temp output only)
$dir = "$env:TEMP\skein-model-probe"
node C:\work\skein\scripts\capture.mjs `
  --name context-probe `
  --turns-file "$dir\turns.json" `
  --outdir "$dir" `
  --cwd C:\work\orchard `
  --mode acceptEdits `
  --session f0e1d2c3-0000-4000-8000-000000000014 `
  --timeout 180000 `
  --args-file "$dir\args.json"
# args.json = ["--max-budget-usd","1.20"]

# Explicit context report (both $0)
claude -p "/context" --output-format json --max-budget-usd 0.25
claude -p "/context" --resume f0e1d2c3-0000-4000-8000-000000000014 `
  --output-format json --max-budget-usd 0.05

# Live local command over stream-json ($0; appends a report to the transcript)
node C:\work\skein\scripts\capture.mjs `
  --name context-live --turns-file "$dir\turns-context.json" --outdir "$dir" `
  --cwd C:\work\orchard --mode acceptEdits `
  --resume f0e1d2c3-0000-4000-8000-000000000014 --timeout 60000
```

The session transcript was mutated by the `/context` probes (53 → 62 lines); the raw
stdout capture is the authoritative two-turn record.

No app code was edited and nothing was committed.
