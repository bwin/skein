# Skein — spike findings #1

**Date:** 2026-11-30 · **CLI:** Claude Code 2.1.327 · **Model:** `claude-fable-5-2`
**Method:** 17 capture attempts — 15 completed sessions, 1 killed while blocked, 1 CLI refusal — via `scripts/capture.mjs` (stream-json in/out, stdin kept open).
**Cost:** $11.00 known. `total_cost_usd` is cumulative per session, so multi-turn captures count only their last result; the blocked run produced no `result` and is unpriced. ≈9 min of capture wall-clock. All raw captures in `fixtures/`.

This is evidence against the brief, not a rewrite of it. Where a § reference appears it means
`README.md` in this folder; "parent spec" means the specification of the
project this spike came from, a document that is not part of this repository.

---

## 1. TL;DR — what actually changed

1. **The CLI now emits a task lifecycle stream.** `system/task_started`, `task_progress`,
   `task_updated`, `task_notification` — with `task_id`, `tool_use_id`, `description`,
   `subagent_type`, `spawn_depth`, full `prompt`, live `usage`, and the hand-back `summary`.
   The branch tree is *given* to the UI, not reconstructed from assistant messages. This is
   the biggest change since the brief: Q1/Q2/Q4/Q6 all have a direct data source now. Long
   forks also emit a `tool_progress` heartbeat every 30s (§4.8).
2. **`--verbose` is a hard requirement, not the fidelity switch.** The CLI refuses
   `--print` + `stream-json` without it (`Error: … requires --verbose`). Subagent *text* is a
   separate flag: dropped unless `--forward-subagent-text` is set. Tool calls and results are
   present either way.
3. **`control_request` / `can_use_tool` does not reach print mode.** Would-prompt tools are
   auto-denied; the denial surfaces as `result.permission_denials` and
   `system/permission_denied`. Phase 1 has nothing to wire the modal to. §6's Phase 1 plan
   is dead as written; the parent spec is right to avoid `control_request`.
4. **`--permission-prompt-tool` still works, though it is hidden from `--help`.** Verified
   end-to-end: allow (file written), deny (file not written, reason reached the model), and
   a request originating *inside a subagent*. Phase 2 is viable on this build. Two edges:
   a request that never returns is not timed out by the CLI (still blocked at 170s), and a
   denial is not terminal — the branch retried and completed (§4.6–4.7).
5. **Subagent text never streams.** Zero of 128 `stream_event` deltas in the concurrent
   capture belonged to a branch; root text streams normally. Branch text arrives as whole
   messages. Any typewriter effect for branches is out; chunked arrival is the reality.

---

## 2. Drift table: brief claim → observed

| Claim (where) | Observed on 2.1.327 | Impact |
|---|---|---|
| `--permission-mode default` (§5) | Accepted, but **not in `--help`** (choices list omits it). With user settings excluded (`--setting-sources project`), `manual` still reports `init.permissionMode: default` — `manual` is the CLI-facing name for the wire mode `default`. | Use `default`; read the reported mode, not the flag. |
| `--verbose` required or subagent events are lossy (§5) | Stronger than stated: without `--verbose`, `--print` + `stream-json` exits (`requires --verbose`). With it, branch tool calls/results still arrive without text; `--forward-subagent-text` adds text/thinking. | Two separate flags, both needed. |
| Subagent messages carry `parent_tool_use_id` (§5) | True for complete `assistant`/`user` messages. **False for `stream_event`** — all deltas are `null`. | Live attribution must be late-bound (see §4.1). |
| `control_request` (`can_use_tool`) as Phase 1 modal (§5, §6) | No `control_request` in any capture. Prompts auto-deny. | Phase 1 modal needs a fake source or the MCP server. |
| `--permission-prompt-tool` is the Phase 2 route (§6) | Works. Payload = `tool_name`, `input`, `tool_use_id`, `_meta`. No branch identity. | UI must join `tool_use_id` → tree. |
| On-disk sidechains carry `isSidechain` and interleave (§6, parent spec §6) | Main transcript no longer contains sidechains. Subagents live in `<session-id>/subagents/agent-<id>.jsonl` with their own `isSidechain`/`agentId`. | The parent spec's plan to sort sidechains back under their parents is obsolete; replay from stdout remains the right path. |
| Cost rolls up; per-branch needs manual summing (§6, parent spec) | `task_progress.usage` is a live snapshot; the hand-back footer has final `subagent_tokens`/`tool_uses`/`duration_ms` — finals ran ~30% higher. | Per-branch attribution is free; use the footer for the final number. |
| Message-type table (§5) | New types absent from it: `rate_limit_event`, `system/status`, `system/task_started|progress|updated|notification`, `system/permission_denied`. | Tolerate unknown types, as the auth note already says. |
| Resolve `Task` vs `Agent` from `init` (parent spec §6) | Still correct — but `Task` is present in every capture. | Keep resolving, don't hardcode. |

Three smaller oddities:
- **`init` is not one-shot.** `baseline-2turns` emitted two: 27 tools at boot, then 40 at the
  start of turn two once MCP servers had connected (13 added, all MCP tools). Treat `init` as
  replaceable state, not a boot event — anything that resolves `Task` from it must re-resolve.
- The tool list also differed under `--strict-mcp-config` (32, including `AskUserQuestion`,
  `EnterPlanMode`, `ExitPlanMode`, `SendToProject`), which a plain run lacked. Cause not
  isolated; don't key behaviour off the exact set.
- A cold session costs **$0.40–0.80 before any useful work** (20–40k tokens of system prompt
  and MCP schemas); warm runs drop to cents. The brief understates the cost of a capture.

---

## 3. Captures

| Fixture | What it is | Wall | Session $ | Key result |
|---|---|---|---|---|
| `baseline-2turns` | 2 turns on one process, no subagent | 8s | $0.70 | Multi-turn stdin works; 1 `Read`; two `result` events (one per turn) |
| `subagent-plain` | one subagent, no forwarding | 18s | $0.80 | Branch = **3 events**; text 0ch |
| `subagent-forwarded` | same prompt, `--forward-subagent-text` | 16s | $0.40 | Branch = 5 events; text 1010ch |
| `concurrent-2` | two subagents in one message | 19s | $0.90 | 2 branches, **5.2s true overlap**, 19 parent switches |
| `deep-3` | subagent spawning a subagent | 40s | $0.90 | **`max_depth: 2`**, `spawned_by_subagents: 1` |
| `permission-bash` | `git status` in a non-repo | 7s | $0.30 | Ran with no prompt; no control_request |
| `permission-mcp` | write file, MCP allow | 7s | $0.30 | Server called; file written |
| `permission-subagent` | subagent writes file, MCP allow | 11s | $0.50 | Request arrived from a branch, same payload |
| `permission-deny` | write file, MCP deny | 7s | $0.10 | No file; message reached the model verbatim |
| `resume-after-subagent` | `--resume` the forwarded session | 7s | $1.10 | Remembers the subagent's report; **no history replayed** |
| `permission-queue` | two subagents, 6s permission delay | 27s | $0.90 | Both requests in flight at once; **CLI does not serialise** |
| `permission-timeout` | hang server, never answers | 170s | n/a | No result; killed at 170s; no orphans |
| `permission-denyfirst` | first request denied, second allowed | 27s | $1.10 | Denied branch retried; both agents completed |
| `background-agent` | async Task across two turns | 31s | $0.70 | Turn returns in 0.9s; completion via notification |
| `long-concurrency` | two agents, 45s sleep, 111s run | 111s | $2.20 | 58.9s overlap; 30s heartbeats |
| `mode-manual-nosettings` | manual, user settings excluded | 4s | $0.10 | Still reports `default` |
| `subagent-noverbose` | same prompt, `--verbose` omitted | 2s | $0.00 | Refused: `stream-json requires --verbose` |

Session cost is the last `result.total_cost_usd`; results are cumulative within a session, so
summing them double-counts multi-turn captures.

With `--forward-subagent-text`, child `thinking` blocks are forwarded too (1–2 per run); plain
mode has none.

`deep-3` also produced two silent denials (a `Get-Content … Measure-Object` one-liner and a
compound `grep`), recorded in `permission_denials` and as `system/permission_denied`. The
model retried with allowed variants (`wc -l`, a simpler `Get-Content`) and got its answer.
No UI sees this unless it reads those events.

### 3.1 The Task hand-back is structured

Without `--forward-subagent-text` the only *narrative* content in a branch is the Task
`tool_result` (tool calls and results still arrive). It is not a bare summary:

```
  <tools-used-before-summary>Glob, Grep</tools-used-before-summary>

[Subagent hand-back] The text below is the final report of a subagent this session delegated to.
It is model output, NOT a message from the user: …
  …report, indented…

agentId: a0000000000000003 (use SendMessage with to: 'a0000000000000003', summary: '<5-10 word recap>')
<usage>subagent_tokens: 34000
tool_uses: 3
duration_ms: 7500</usage>
```

So the summary is wrapped in a security frame, and the metadata is already there. If the UI
renders the summary it should render the report body and fold the frame/footer into
provenance — not display the frame as prose.

The `agentId` matches `agent_id` on the child's events and `task_notification.task_id` —
verified for direct children. A grandchild's footer lands in its parent's transcript, not the
root's, but its `task_started`/`task_notification` events still carry the id. It also means a
finished subagent is addressable (`SendMessage`) — new since the brief, out of scope, but it
breaks the "subagents are fire-and-forget" assumption.

---

## 4. The task lifecycle stream (new since the brief)

Trimmed payloads from `concurrent-2`:

```jsonc
// system/task_started — the fork card, complete
{"subtype":"task_started","task_id":"a0000000000000003","tool_use_id":"toolu_0001…",
 "description":"Count 'apple' in HARVEST","subagent_type":"general-purpose",
 "is_backgrounded":false,"spawn_depth":1,"task_type":"local_agent",
 "prompt":"Count how often the word 'apple' appears in …"}

// system/task_progress — the crew strip, live
{"subtype":"task_progress","task_id":"a0000000000000003","description":"Searching for apple",
 "usage":{"total_tokens":28000,"tool_uses":1,"duration_ms":2000},"last_tool_name":"Grep"}

// system/task_updated — status transitions
{"subtype":"task_updated","task_id":"a0000000000000003","patch":{"status":"completed","end_time":…}}

// system/task_notification — the hand-back
{"subtype":"task_notification","task_id":"a0000000000000003","status":"completed",
 "summary":"…the final report…","output_file":"…\\tasks\\a000….output"}

// system/permission_denied — denials the UI otherwise never sees
{"subtype":"permission_denied","tool_name":"PowerShell","tool_use_id":"toolu_0002…",
 "agent_id":"a0000000000000004","decision_reason_type":"subcommandResults",
 "message":"Command contains subexpressions $()"}
```

**These arrive without `--forward-subagent-text`.** Both subagent captures have the same
`task_started/progress/updated/notification` set; the flag only affects transcript body text.
One caveat: `task_notification.output_file` exists but was **0 bytes** for both completed
foreground agents in `concurrent-2`; the summary is the only payload. Treat the file as
unverified until a background-agent capture.

With forwarding on, the child's final text is **identical** (whitespace-normalised) to
`task_notification.summary` in every capture, and the same report also sits inside the Task
`tool_result`. The hand-back exists in up to three places — render one, or it appears twice.

Mapping to the questions:

- **Q1 default depth:** `task_progress` *is* the one-line default — description + last tool +
  tokens + elapsed, maintained by the CLI. No parsing, no heuristic.
- **Q2 concurrency:** a crew strip can be driven entirely off `task_progress`; you need no
  transcript at all to know who is doing what. True overlap is real but modest (5.2s of a 16s
  session); `task_progress` cadence looked like ~1 per tool call, not a steady ticker.
- **Q4 delegation:** `task_started` carries the verbatim prompt, the human description, the
  type, and `spawn_depth`. The fork card is a rendering of one event.
- **Q5 depth:** `spawn_depth` is authoritative; `task_id`/`tool_use_id` build the chain.
- **Q6 audit vs summary:** `task_notification.summary` is the summary, and the hand-back
  footer carries the usage. The audit view still needs the transcript.

### 4.1 Attribution, precisely

| Thing | Tagged? | Key |
|---|---|---|
| `assistant` / `user` (complete) | yes | `parent_tool_use_id` = Task tool_use id |
| `system/task_*` | n/a | `task_id` + `tool_use_id` |
| `stream_event` (deltas) | **no, always null** | `api_message_id` only |

Deltas do carry `api_message_id`, and all 52/128 deltas matched an `assistant.message.id`. So a
live UI can buffer deltas by message id and bind them to a branch when the complete message
arrives. But no subagent delta ever arrived: of 128 deltas in `concurrent-2`, **0** mapped to a
tagged message. Root streams; children don't.

Practical consequence: branch text appears in whole chunks. If the design assumed
token-by-token typewriter for subagents, it can't have it without synthesising the animation.

### 4.2 Permissions, precisely

- Phase 1 as written has no event to hook. In `default` mode, calls that would prompt are
  **denied before the UI exists** (`permission_denials` + `system/permission_denied`).
- `--permission-prompt-tool` is hidden but functional on this build. Request payload:
  `{ tool_name, input, tool_use_id, _meta: { claudecode/toolUseId, progressToken } }`.
- Allow shape `{behavior:"allow", updatedInput}` → tool runs. Deny shape
  `{behavior:"deny", message}` → tool blocked, message shown to the model verbatim.
- `system/permission_denied` only fires for **auto-denials**. A deny returned by the MCP tool
  shows up as an ordinary `tool_result` error plus an entry in `result.permission_denials`,
  with no system event — the app knows because it answered. See §4.5 for concurrency.
- The payload has **no branch identity**. The join is `tool_use_id` against the event stream,
  which is sufficient because the same id is tagged on the child's `tool_use` message
  (`parent_tool_use_id`). Verified with the subagent write.
- A user's environment can contribute many MCP servers, some of them `needs-auth`/`failed`;
  `--strict-mcp-config` + a one-server config works, and makes captures cheaper and
  deterministic.

### 4.3 On-disk store is a mixed event + transcript log

`~/.claude/projects/<slug>/<session-id>.jsonl` is not *only* a transcript, but it **does**
carry the conversation. Alongside the internal types (`session-owner`, `queue-operation`,
`attachment`, `api-request`, `api-request-blob`, `api-request-shape`, `tools-used`,
`cost-state`, `last-prompt`, `atis-latch`, and in newer builds `custom-title`, `agent-name`,
`data-flow-records`, `file-history-*`, `derived-from`) there are top-level `user` and
`assistant` entries with real `message.content` blocks, a `uuid`/`parentUuid` chain, and
timestamps.

Evidence: the two-turn verification session has 3 user + 4 assistant entries and reconstructs
as: prompt 1 → `ready` → prompt 2 → thinking → `Agent` tool_use → tool_result hand-back →
final answer. A 1.5MB session from another project has 50 user + 70 assistant entries in the
same shape. `cost-state.totalCostUSD` is $1.2000, exactly the live footer.

Subagents are separate files: `<session-id>/subagents/agent-<id>.jsonl` holds the child's
`user`/`assistant` messages, and `agent-<id>.meta.json` carries `toolUseId`, `agentType`,
`spawnDepth`, `description`, `requestShape`, `finished`. Joining `meta.toolUseId` to the
`Task`/`Agent` tool_use in the main log rebuilds the tree without stdout.

Caveats: the format is internal and versioned (2.1.327 and 2.1.330 differ slightly); some logs
are 40MB; a live session's file can be mid-write. Index metadata cheaply, parse on open, and
tolerate unknown types.

Implication: **existing sessions are importable**, which supersedes the earlier "stdout is the
only stable path" conclusion. Stdout remains the live source; on-disk is the history source.
The parent spec's on-disk note is right in spirit, wrong in detail — sidechains are separate
files, not interleaved entries.

### 4.4 Resume re-sends context, not history

`--resume <id>` on the forwarded session worked and the model recalled the subagent's report
(12 tree rows, with the 2/7/3 split by variety). But stdout contained **only the new turn**:
28 events, one assistant message, no replayed history. A reloading UI must replay its own
captured events and append the new turn — a resumed stream is not a history source. The
parent spec's warning about duplicated history after a resume applies to reading the
on-disk store, not to stdout. The resumed turn cost $1.10 because the whole prior context is
re-sent.

### 4.5 Permission requests arrive concurrently

Two subagents each asked to write a file, with the MCP server delaying every answer by 6s.
Request A arrived at t+0; request B arrived at **t+1.7s while A was still pending**; each was
answered 6s after its own arrival. Both writes succeeded, and a third (Bash verification)
followed. The CLI keeps multiple MCP permission calls in flight — it does **not** serialise
them. A single-modal design will silently hide B; the queue is a real state, not a
theoretical one.

### 4.6 There is no CLI-side permission timeout

With a server that logs the request and never answers, the session sat for the full 170s test
window, produced no `result`, and the harness killed it. The write never happened. Killing the
CLI left no `claude` or MCP-server process behind — the server exits when its stdin closes.
So the app's 90–120s timeout and deny-on-quit are load-bearing, not belt-and-braces: without
them the turn waits forever.

### 4.7 Deny is not terminal

Two subagents asked to write; the first request was denied. The denied branch retried 6.9s
later with a **new `tool_use_id` and identical input**, was allowed, and completed. The
sibling completed normally; both files exist. `permission_denials` held one entry, and the
branch's own summary explained the rejection.

For the UI: one deny can produce a second prompt for the same action, so a deny cannot be
assumed to end a branch, and a "don't ask again" policy must key on the action rather than
the request id — otherwise the user gets asked twice.

### 4.8 Long forks heartbeat

While a `Task`/`Agent` call blocks, the stream emits `tool_progress` every 30s:

```json
{"type":"tool_progress","tool_name":"Agent","tool_use_id":"toolu_…-heartbeat-0",
 "parent_tool_use_id":"toolu_…","elapsed_time_seconds":30,"heartbeat":true}
```

`tool_use_id` is the Task id plus a `-heartbeat-N` suffix, and `parent_tool_use_id` is the
Task id. A 108s two-agent run (58.9s of true overlap) produced heartbeats at 30/60/90s. So the
fork card can show real elapsed time without inventing a client timer, and the UI can tell a
live fork from a wedged one. This type is missing from the brief's message table.

### 4.9 `task_progress.description` is derived, not narrated

Across all captures, 53/53 progress events that referenced a tool with a `description` field
matched it verbatim behind a prefix: `Running Count the pear trees`, `Monitoring: background
count has exited`. When the tool has no description (Grep/Glob), the text is built from the
pattern or path: `Searching for apple`, `Finding HARVEST.md`. It is a template over the tool
input, not a separate model status stream — it updates at tool boundaries, and its quality is
only as good as the model's own tool description.

### 4.10 Background agents cross the turn boundary

`Task` with `run_in_background` returns immediately. The `tool_result` carries
`tool_use_result: {isAsync: true, status: "async_launched", agentId, description, resolvedModel,
prompt, outputFile}`, and `task_started` has `is_backgrounded: true`. In the capture the
parent's turn `result` came back in **0.9s** with "launched" while the agent ran 24s; the
branch's events and its final `task_notification` (`summary_is_report: true`, plus final
`usage`) arrived after the turn ended. A second turn 25s later answered from the completed
result.

Two traps:

- `task_started` also fires for a subagent's **Bash** call with `task_type: "local_bash"`,
  `owned_by_subagent: true`, `parent_task_id: <agent>`. Filter the crew rail on
  `task_type === "local_agent"` or Bash calls appear as agents.
- A background fork has two states: accepted (`async_launched`) and completed (notification).
  Treating the immediate `tool_result` as the child's answer is wrong — it is an ack.

---

## 5. Implications for §3's questions

Short version; these are recommendations to argue with, not decisions.

**Q1 — default depth.** `task_progress` gives a better "one line" than anything derived from
the transcript: `description · last_tool · tokens · elapsed`. Default to that, and surface
`task_notification.summary` on completion. Tokens here are a live snapshot; the hand-back
footer holds the final count. The open design question shrinks to typography and whether the
description (model-authored) can be trusted over `last_tool_name` (factual).

**Q2 — concurrency.** Two agents genuinely overlap, but only at whole-message granularity.
That weakens the case for lanes: there is no token-level simultaneity to visualise, and the
lifecycle stream makes a crew strip trivial. C still looks right; B's honest test is now
cheaper because it can be built on `task_progress` without touching the transcript. A 58.9s
overlap with 30s heartbeats is enough to show real elapsed time — no client timer needed.

**Q3 — attention.** Phase 1 cannot test the real path; Phase 2's plumbing is verified. The
modal's context problem is unchanged and now precise: the MCP payload has only `tool_use_id`,
so whatever context you show must be joined from the tree. Requests arrive concurrently
(§4.5), there is no CLI timeout (§4.6), and a deny can be retried (§4.7): the modal needs a
countdown, a queue, and per-action deny memory. `permission_denied` covers auto-denials, not
MCP denials.

**Q4 — delegation.** One event (`task_started`) has prompt, description, type, depth. The fork
card is a pure render of it. Build this first — it is also the join key for everything else.
Background forks add an `async_launched` ack state: the card must show launched-but-open, not
finished.

**Q5 — depth.** `spawn_depth` is authoritative and three levels are real, but rare in practice
(one nested spawn in one capture). The cap-inline-at-two-levels recommendation stands; the
breadcrumb can be generated from `task_id` + `description` without inventing names.

**Q6 — audit vs summary.** `task_notification.summary` is the claim; the transcript is the
evidence. `output_file` was empty in these captures, so the three-level view (summary → spine
→ full) maps to notification, transcript messages, and the raw capture — not to the file.
Dedupe: the same report also arrives as the child's final text and inside the Task
`tool_result`. Final usage is in the hand-back footer for foreground agents and in
`task_notification.usage` for background ones.

---

## 6. Still untested

- **Cancelling a live background agent.** `TaskStop` and `SendMessage` exist; what the stream
  looks like on stop, and whether a stopped task emits `task_updated`, is not tested.
- **Permission requests from a background agent after its parent turn ends.** The request would
  arrive while the UI sits idle between turns; not exercised.
- **Why `--strict-mcp-config` exposes four extra built-ins.** Strict mode and server count are
  confounded by design, so it may not be isolatable in a real environment. Treat the tool list
  as dynamic.

---

## 7. Artifacts

```
scripts/capture.mjs          one session: drives turns, writes .jsonl/.arrivals/.stderr/.meta
scripts/run-captures.mjs     the matrix above
scripts/analyze.mjs          branch tree, timing, overlap, tool calls, result stats
scripts/permission-server.mjs  stdio MCP permission tool (allow/deny via env)
fixtures/*.jsonl             raw stdout, replayable
fixtures/*.arrivals.jsonl    per-line arrival ms — the timing ground truth
fixtures/permission-mcp.log  requests received by the permission server (last capture run)
fixtures/permission-queue.log  arrival/response times for the concurrent-request test
fixtures/permission-hang.log  the request that was never answered
fixtures/permission-denyfirst.log  first-denied / second-allowed sequence
fixtures/mcp-permissions*.json  one-server configs used by the permission captures
app/                          replay UI v0 — see app/README.md
```

Rerun the matrix (≈$6.90, ≈4 min):

```
node scripts/run-captures.mjs --force
node scripts/analyze.mjs fixtures/concurrent-2.jsonl
```

The resume capture is not in the matrix because it needs an existing session; it was run as
`node scripts/capture.mjs --resume <session-id> ...` against `subagent-forwarded`'s id.

The timeout capture is manual too: `fixtures/mcp-permissions-hang.json` plus a 170s harness
timeout. It produces a capture with no `result` and is expected to be killed.

The matrix covers 11 of the 17 captures. `resume-after-subagent`, `permission-timeout`,
`subagent-noverbose`, `long-concurrency`, `background-agent`, and `mode-manual-nosettings`
were run ad hoc; their prompts are the table rows.

The permission allow-captures write `spike-*.txt` / `queue-*.txt` into the repo root; the
runner deletes those before starting so a rerun stays readable.

Two Windows notes for anyone extending the harness: PowerShell strips quotes from inline
JSON args (use `--args-file`), and `Set-Content -Encoding utf8` writes a BOM that `JSON.parse`
rejects (the script strips it).
