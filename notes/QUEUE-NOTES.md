# Queued user messages — what Claude Code 2.1.327 actually does

**Date:** 2026-11-30 · **CLI:** `claude.exe` 2.1.327 · **Model:** `claude-fable-5-2`
**Scope:** TODO #4 exploration. Two real sessions, no app code changed, nothing committed.
**Cost:** **$1.0000** total (`$0.7000` + `$0.3000`), both sessions billed.

Method: a throwaway Node harness in `%TEMP%` spawned the CLI exactly as the app does:

```
claude.exe -p --input-format stream-json --output-format stream-json --verbose
  --include-partial-messages --permission-mode acceptEdits --session-id <uuid>
```

stdin held open, every stdout line timestamped, then the on-disk session file read back.
Raw captures and the harness are in `%TEMP%\skein-queue-exp\` — not in the repo.

---

## 1. TL;DR

1. **The CLI queues. It does not error and it does not interleave.** A user message written
   while a turn is `requesting` is accepted silently and runs as its **own turn** after the
   current `result`. A's answer completed in full, then B's answer arrived. No overlap.
2. **There is no acceptance ack on stdout, and the prompt is never echoed.** Nothing happens
   on the wire when B is written. The only positive signal is the second turn's
   `system/init` → `status requesting` → assistant → `result`, 20–40s later.
3. **`queued_turn_count` was `0` on every result**, including the result produced while B was
   known to be queued. It is not usable as a pending count for this path.
4. **On disk, the queue is visible but opaque.** A mid-turn message writes
   `queue-operation enqueue` at write time and `dequeue` at turn start; the records carry
   **no content and no uuid**. The adjacent `user` entry (written at dequeue) carries the text.
5. **Interrupt does not clear the queue — it drains it.** `interrupt` aborted A, emitted
   `[Request interrupted by user]` plus an `error_during_execution` result, then immediately
   ran B. `still_queued` came back `[]` even though B survived (B had no client uuid).
6. **An interrupted turn's result reports `total_cost_usd: 0`.** The real cumulative cost
   appears on the next result. A UI that overwrites cost with the latest `$0` loses the session
   total.

---

## 2. Experiment 1 — send B while A is requesting

Prompts:

- **A:** “Describe in about 600 words how an apple orchard is planted. Only running text,
  without tools or headings.”
- **B:** “Answer with exactly: second basket is ready. Use no tools.”

B was sent the moment `system/status` said `requesting` (2.2s in), i.e. while A was still
waiting on its first API response.

### Timeline (stdout arrival ms)

| t | event |
|---|---|
| 642ms | A written to stdin |
| 2193ms | `system/init` |
| 2202ms | `system/status requesting` (turn A) — **B written in the same tick** |
| 7154ms | first `stream_event` for A (`message_start`) |
| 21520ms | A's assistant message complete (3600 chars) |
| **21594ms** | **`result` #0** — `$0.620000`, `num_turns: 1`, `queued_turn_count: 0` |
| 21666ms | `system/init` #2 (next turn) |
| 21668ms | `system/status requesting` (turn B) |
| 43333ms | B's assistant message: `"second basket is ready"` |
| **43352ms** | **`result` #1** — `$0.7000000` cumulative, `num_turns: 1`, `queued_turn_count: 0` |
| 44863ms | harness ended stdin; 45524ms child exited 0 |

B was written at **t+2202ms** and its turn started at **t+21668ms** — 19.5s later. That is the
queue wait, and it matches A's remaining turn time.

### Result snippets (trimmed)

```jsonc
// #0
{"type":"result","subtype":"success","is_error":false,"num_turns":1,
 "total_cost_usd":0.620000,"stop_reason":"end_turn","queued_turn_count":0,
 "result":"An apple orchard begins long before the first tree is planted, …"}

// #1
{"type":"result","subtype":"success","is_error":false,"num_turns":1,
 "total_cost_usd":0.7000000,"stop_reason":"end_turn","queued_turn_count":0,
 "result":"second basket is ready"}
```

### What this proves

- **Ordering is strict:** A's full answer, then B's. `assistant` message order was
  `A (3600 chars) → B (22 chars)`; there is no interleaving of text blocks.
- **B is a real separate turn:** a second `system/init`, a second `status requesting`, a
  second assistant message id, a second `result`.
- **B joins the conversation after A:** B's result usage shows `cache_read_input_tokens:
  37000` (A's prefix) plus `cache_creation_input_tokens: 4600`. The model saw A's answer and
  then B's prompt, as a normal follow-up turn.
- **No ack:** between the B write at 2202ms and A's result at 21594ms there is no event that
  could be attributed to B. The `requesting` event at 2202ms is A's, not B's.

---

## 3. Experiment 2 — queue B, then interrupt

Same setup; interrupt sent 2.0s after B (`{"type":"control_request","request_id":"…",
"request":{"subtype":"interrupt"}}`), i.e. ~4s into A.

### Timeline

| t | event |
|---|---|
| 631ms | A written |
| 1933ms | `system/init` |
| 1942ms | `system/status requesting`; **B written at 1943ms** |
| 3954ms | **interrupt written** |
| 3983ms | `control_response`: `success`, `response: { "still_queued": [] }` |
| 3983ms | `user` event: `[Request interrupted by user]` |
| **5817ms** | **`result` #0** — `error_during_execution`, `is_error: true`, **`$0`**, `num_turns: 2`, `queued_turn_count: 0` |
| 5877ms | `system/init` #2 |
| 5879ms | `system/status requesting` (B's turn) |
| 6937ms | B's assistant message |
| **6980ms** | **`result` #1** — `$0.3000000` cumulative, `"second basket is ready"` |
| 18985ms | harness finish; 19625ms child exited 0 |

### Snippets

```jsonc
// interrupt receipt
{"type":"control_response","response":{"subtype":"success","request_id":"f0e1d2c3-…",
 "response":{"still_queued":[]}}}

// aborted turn's result
{"type":"result","subtype":"error_during_execution","is_error":true,
 "total_cost_usd":0,"num_turns":2,"stop_reason":null,"queued_turn_count":0,
 "terminal_reason":"aborted_streaming",
 "errors":["[ede_diagnostic] result_type=user last_content_type=n/a stop_reason=null"]}

// queued turn's result
{"type":"result","subtype":"success","is_error":false,"num_turns":1,
 "total_cost_usd":0.3000000,"result":"second basket is ready"}
```

### What this proves

- **Interrupt stops only the running turn.** B was not dropped. It ran immediately after the
  aborted result, with no further input.
- **`still_queued` was empty despite B surviving.** Do not read it as “your pending message
  was lost” in this path. The CLI does advertise `interrupt_receipt_v1` on `system/init`, so
  this is a real receipt, not an old-CLI stub. Most likely explanation: B carried no
  client-supplied uuid, and the protocol omits uuid-less members — see §7.
- **The cost trap is real:** the aborted result says `$0`; only result #1 has the true
  cumulative cost (`$0.3000000`, which includes A's partial usage).
- **UI must treat this `is_error` as a stop, not a failure.** `terminal_reason:
  "aborted_streaming"` is the discriminator; `[Request interrupted by user]` also arrives as
  an ordinary `user` event and is already recognised by the app's loaders.

---

## 4. Experiment 3 — the on-disk queue

Session `…000000000016` (Experiment 1), `.claude/projects/C--work-orchard/<id>.jsonl`:

```jsonc
{"type":"queue-operation","operation":"enqueue","timestamp":"2026-11-30T12:35:20.855Z","sessionId":"…000000000016"}
{"type":"queue-operation","operation":"dequeue","timestamp":"2026-11-30T12:35:40.225Z","sessionId":"…000000000016"}
```

Correlation:

| write | enqueue | dequeue | `user` entry written | enqueue→dequeue |
|---|---|---|---|---|
| A (idle) | 12:35:20.514Z | 12:35:20.516Z | 12:35:20.726Z | 2ms |
| **B (mid-turn)** | **12:35:20.855Z** | **12:35:40.225Z** | **12:35:40.275Z** | **19.37s** |

B's `user` entry:

```jsonc
{"type":"user","message":{"role":"user","content":[{"type":"text",
  "text":"Answer with exactly: second basket is ready. Use no tools."}]},
 "timestamp":"2026-11-30T12:35:40.275Z","promptSource":"sdk","turnOrigin":"sdk",
 "turnPosition":{"promptIndex":0,"turnIndex":2},"uuid":"f0e1d2c4-…"}
```

So:

- `queue-operation` records have **only** `type`, `operation`, `timestamp`, `sessionId` for
  stdin user messages. No text, no uuid, no prompt id.
- `enqueue` lands ~30–200ms after the stdin write (stdin read-loop latency), even though the
  turn is still running.
- `dequeue` lands at the end of the previous turn, ~50ms before the `user` entry is persisted.
- An idle message also gets an enqueue/dequeue pair, 2ms apart. **Presence of queue ops does
  not prove a message waited** — the gap does.
- Other sessions show that the schema *can* carry `content`, `commandUuid`, `deliveryId`,
  `reason`, and a `remove` operation. Those are **system-generated** entries: background
  task notifications (`reason: "absorbed_mid_turn"`) and the old argv-prompt `"hello"` probe.
  They are a different lane from stdin user turns.
- After the interrupt (session `…000000000017`): B enqueued at `12:39:50.964Z`;
  `[Request interrupted by user]` at `12:39:54.787Z`; B `dequeue` at `12:39:54.813Z`;
  B `user` entry at `12:39:54.856Z`. This confirms the drain happens at interrupt time —
  before the aborted result reaches stdout (~1.8s later). **Do not merge disk timestamps and
  stdout order**; render stdout order.

---

## 5. What the app can and cannot observe

| Signal | Observed? | Verdict |
|---|---|---|
| Prompt echoed on stdout | **No** | `type:"user"` events did not appear for either prompt. The app's synthetic local event is required. |
| Acceptance ack for a mid-turn write | **No** | Nothing on the wire at B's write time. |
| `queued_turn_count` on `result` | **Always 0** | 0 on A's result (B queued), 0 on B's result, 0 on the aborted result. Not a pending count here. |
| `still_queued` on interrupt receipt | `[]` | Empty although B survived. Untrustworthy for uuid-less messages. |
| Next turn's start | Yes, but late | `system/init` → `system/status requesting` after the prior `result`. 72–74ms after A's result in Experiment 1. |
| Next turn's answer | Yes | Normal assistant message + `result`. This is the only *positive* evidence B ran. |
| `command_lifecycle` frames | **None seen** | The CLI advertises `msg_lifecycle_v1`, but this raw invocation never emitted a lifecycle frame. Likely opt-in via an `initialize` handshake or requires a client `uuid`; **not tested**. |
| On-disk `queue-operation` | Yes, post-hoc | Enqueue/dequeue only; no content/uuid. Live-tailing it is possible but couples the app to an internal format. |
| Error for mid-turn write | **None** | Process stayed healthy; both writes succeeded. |

The practical consequence: **the app knows what it wrote; the CLI only tells it when that
message starts running.** “Queued” is therefore a local inference (“written while a turn was
running and no result has arrived since”), not a provider-confirmed state — unless the app
opts into lifecycle/uuid features that were not exercised here.

---

## 6. Interrupt and stop

| Action | Effect on the running turn | Effect on the queue | Evidence |
|---|---|---|---|
| `interrupt` (`subtype:"interrupt"`, no options) | Aborts it: `[Request interrupted by user]` + `error_during_execution`, `$0` | **Drains it.** Queued B runs immediately as the next turn. | Experiment 2 |
| `interrupt` + `cancel_queued:true` | Same abort | **Clears queued messages** (protocol doc; not tested this run) | CLI 2.1.327 embedded schema |
| `interrupt` + `send_now:true` | Stops the turn so the queued message runs now | Queued message wins the race | CLI 2.1.327 embedded schema; not tested |
| End stdin / kill the process | Turn ends with the process | **Backlog is lost** — it only existed in memory. On disk you get an `enqueue` with no `dequeue`/`user`. | Inferred; not tested this run |

The app currently sends a plain `interrupt`, so today **Stop does not clear queued messages**.
If the user hits Stop expecting “stop everything”, the queued prompt will still run and bill.
That is a UI-policy decision the app must make explicit.

---

## 7. Protocol details worth knowing (from the 2.1.327 binary)

The installed CLI embeds its own wire-protocol docs. This is documentation, not behaviour
observed in these two runs; it explains the gaps above.

- `system/init` advertises `interrupt_receipt_v1`, `interrupt_cancel_queued_v1`,
  `interrupt_send_now_v1`, `interrupt_requeue_taken_v1`, and `msg_lifecycle_v1`.
- `queued_turn_count` is documented as *“User-initiated sends still waiting in the command
  queue when this result was produced… System-generated queue entries are not counted.”*
  The next turn is dequeued within milliseconds of the result (or earlier), so the count is
  naturally 0 by then; the messages also carry `promptSource:"sdk"`, not a user-driven origin.
  Either way: **do not use it as the app's queue count.**
- `still_queued` lists *uuids* of surviving commands. The message schema says uuid-less
  members are omitted, and `requeue_if_interrupted_within_ms` is explicitly ignored for
  messages with no uuid. The app currently sends **no uuid**, which fits the empty
  `still_queued`.
- Two control requests exist for the queue, both advertised but **untested here**:
  - `cancel_async_message` with `message_uuid` — drops one pending message by uuid.
  - interrupt with `cancel_queued:true` — cancels every survivor.
  `send_now:true` (with optional `for_user_message_uuids`) stops the current turn so the
  named/queued message runs immediately.
- `SDKUserMessage` also accepts `requeue_if_interrupted_within_ms`, for the race where the
  user sends and immediately stops: it puts the prompt back instead of losing it with the
  aborted turn.

---

## 8. Recommendation for the app

**The CLI queues, so immediate writes are functionally safe — but keep the app-side queue as
the source of truth.** The provider cannot currently give the app a confirmed “queued” state,
a reliable pending count, or a per-message retraction in the wire shape the app uses.

1. **State model.** Keep `draft → sending → queued → sent` per message, app-side. Write the
   prompt (the app already does), keep its synthetic local `user` event, and mark it
   `queued` while `state.requesting` is true. Promote it to `sent`/`running` when the *next*
   `system/status requesting` arrives **after the previous result** — not on the first
   `requesting` event, which belongs to the turn already running.
2. **Ordering.** The CLI preserves order and runs one queued message per turn. The app can
   rely on that, and should map results to pending messages by order, since results carry no
   prompt id.
3. **Cancel-before-run.** For v1, hold at most one message in flight and **keep further
   messages app-side until the current `result`**. That makes cancel deterministic and
   provider-neutral. If early-writing several is desired, first spike
   `cancel_async_message` with a client-generated `uuid` on each user message; without a uuid
   there is no way to retract one queued message specifically. `interrupt` is not a cancel:
   it stops the current turn too, and `cancel_queued:true` clears *all* pending.
4. **Stop semantics.** Separate the two actions in the UI:
   - **Stop turn** → plain `interrupt`; queued messages stay and will run. Say so.
   - **Stop all / end session** → `interrupt` with `cancel_queued:true`, then clear the local
     queue (and on process stop, mark every pending item dropped — the CLI's backlog dies
     with the process).
   Label pending items so a Stop does not look like it discarded them when it did not.
5. **Cost.** Treat an interrupted result (`is_error:true`, `subtype:error_during_execution`,
   `terminal_reason:"aborted_streaming"`, `$0`) as non-terminal for cost. Keep the last
   non-zero cumulative total; the next result restates it. The app's existing “last result”
   rule is right, but it must not overwrite with `$0`.
6. **Provider-neutral split.**
   - App owns: text, order, state, cancel, count, stop policy.
   - Provider owns: whether mid-turn input is accepted (Claude: yes), whether a queued
     message survives an interrupt (Claude: yes, it drains), whether a queued message can be
     retracted (Claude: only with a uuid + `cancel_async_message`), and cost/lifecycle
     reporting.
   A capability flag per provider (`acceptsMidTurnInput`, `queuedSurvivesInterrupt`,
   `canCancelSingleQueued`) is enough; do not model the CLI's queue in the UI.

**Bottom line:** keep writing immediately only if “queued” can stay a soft local state and
cancel is coarse. If the product promise is “this message is queued and I can cancel it
before it runs”, hold it app-side until the previous result. That is the only path that is
both deterministic today and portable to providers that reject mid-turn input.

---

## 9. Costs

| Run | Session | Prompt A result | Final `total_cost_usd` | Notes |
|---|---|---|---|---|
| 1 — queue | `f0e1d2c3-0000-4000-8000-000000000016` | `$0.620000` | **`$0.7000000`** | 2 turns, 44.9s |
| 2 — interrupt | `f0e1d2c3-0000-4000-8000-000000000017` | aborted (`$0`) | **`$0.3000000`** | 1 aborted + 1 queued turn, 19.6s |
| **Total** | | | **`$1.0000000`** | two sessions, under the $1.50 cap |

Both figures are the **last** result per session (cumulative), not the sum of results.
Marginal cost of the queued B in run 1 was `$0.0800`; in run 2 the aborted A's partial usage
is folded into B's final result.

## 10. Commands and artifacts

```powershell
node "$env:TEMP\skein-queue-exp\queue-exp.mjs" --mode queue --timeout 180000
node "$env:TEMP\skein-queue-exp\queue-exp.mjs" --mode interrupt --timeout 120000
node "$env:TEMP\skein-queue-exp\analyze-exp.mjs" --capture "$env:TEMP\skein-queue-exp\queue.jsonl" --name queue
```

Artifacts (all outside the repo):

```
%TEMP%\skein-queue-exp\queue-exp.mjs        harness (modes: queue, interrupt)
%TEMP%\skein-queue-exp\analyze-exp.mjs      offline summary + on-disk correlation
%TEMP%\skein-queue-exp\queue.jsonl          288 stdout events, run 1
%TEMP%\skein-queue-exp\queue.arrivals.jsonl per-line arrival times
%TEMP%\skein-queue-exp\queue.analysis.txt   generated summary, run 1
%TEMP%\skein-queue-exp\interrupt.jsonl      run 2
%TEMP%\skein-queue-exp\interrupt.summary.txt
```

Run 1's in-process report crashed on a shadowed variable **after both results had arrived**;
`analyze-exp.mjs` rebuilt the summary offline from the raw capture. No extra model calls, no
behavioural impact. On-disk sessions left in place for inspection.

### Still untested (cheap follow-ups)

- Add a client `uuid` to each user message: does `still_queued` list it, and do
  `command_lifecycle` frames appear? (The lifecycle route is the only plausible real ack.)
- Does `cancel_async_message` retract one queued message in `-p` stream-json?
- Does `interrupt` + `cancel_queued:true` clear the queue, and what does the receipt list?
- Does `send_now` jump the queue as documented?
- Stop-with-queue: confirm the disk leaves an `enqueue` with no `dequeue`.

A single ~30s session should answer all of these for well under `$0.40`.
