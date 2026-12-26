# Queued prompts — app implementation (v1)

**Scope:** TODO #4, app-side queue. Committed with the app changes.
**Design input:** `QUEUE-NOTES.md` §8 — the CLI accepts mid-turn writes but cannot
confirm or retract one, so the renderer holds prompts until the previous
`result`.

## State model

`app/src/sessions.ts`:

```ts
interface QueuedMessage {
  id: string
  text: string
  createdAt: number
  state: 'queued' | 'sending' | 'failed'
  error?: string
}
```

- `queues: Record<sessionId, QueuedMessage[]>` — per session, ordered.
- `queueNotices: Record<sessionId, string>` — one-line status after a cancel or
  drop.
- `busySession()` is `requesting`, `working`, or `stopping`. A drain POST that
  has not resolved also counts as busy, so two prompts can never be in flight.
- `send()` appends to the queue when busy and returns `true` immediately; the
  composer clears. Otherwise it POSTs exactly as before.
- `drainQueue()` is called from the SSE `result` handler. It sends **one**
  item, marks it `sending`, and returns. The next item waits for the next
  result. Success removes the item and its optimistic event; failure marks it
  `failed`, shows the error, and stops draining.
- `cancelQueued()` removes one `queued` or `failed` item and its event. It is
  disabled for `sending`.
- `retryQueued()` re-queues a failed item and drains if the session is idle.

The optimistic transcript row is a local `user` event with
`uuid: "queued-<id>"`, `skein_local: true`, `skein_queued: true`, and
`skein_queue_state`. `model.ts` copies that state onto the text entry, and
`Transcript.tsx` renders a small badge. The server never sees these events.

## Stop semantics

| Action | Running turn | App queue |
|---|---|---|
| **stop turn** (composer) | plain `interrupt` | kept; drains on the aborted result |
| **stop all** (composer) | plain `interrupt` | cleared, notice `N queued messages dropped` |
| **process stop** (palette; the header control was removed) | `POST /stop` | kept; waiting, paused and failed prompts and their files wait, notice `Claude's process ended · N prompts wait…` (decision 75) |
| process exits/errors by itself | — | kept; waiting prompts (paused ones too) wait until the user sends or resumes one; notice `Claude's process ended · N prompts wait…` (decision 64, W2.17) |

`stop all` does not use CLI `cancel_queued`; v1 never writes the queued prompt
early, so the app-side clear is sufficient and provider-neutral. It drops the
queue **before** sending the interrupt: the aborted result can arrive while the
interrupt POST is in flight, and the result handler would otherwise drain the
next prompt. Process `stop` drops nothing: it holds the drain until the `POST /stop` answer is in, so a result racing the kill starts nothing (decision 75).

## Cost

An aborted turn reports `total_cost_usd: 0`. Three places now keep the maximum
known total instead of the latest:

- `SessionRegistry.wire` — `lastResultCost` only increases.
- `SessionRegistry.viewMeta` / `lastResultCost()` — fallback scans take the max,
  and a known `meta.costUsd` is never lowered.
- `session-index.mjs` — `cost-state` tail reads take the max, not the last.
- `summarizeSession` — `costUsd = max(meta.costUsd, all result costs)`.

## Files

- `app/src/sessions.ts` — queue state, send/drain/cancel/retry, stop semantics.
- `app/src/components/QueuePanel.tsx` — list above the composer, count, labels,
  cancel/retry.
- `app/src/components/Composer.tsx` — `stop turn` / `stop all`, queue count.
- `app/src/components/SessionView.tsx` — queue subscription and placement.
- `app/src/components/Transcript.tsx`, `app/src/model.ts` — queued/failed badge.
- `app/src/styles.css` — queue panel and badge styles.
- `app/server/session-registry.mjs`, `app/server/session-index.mjs` — cost
  preservation.
- `app/README.md` — behavior and caveats.

## Verification

- `npm run build` — passes (`tsc --noEmit` + Vite).
- Stubbed browser run at `http://localhost:5173/` (fake `EventSource`/`fetch`,
  store-driven results): 50/50 checks passed, including busy send makes 0
  POSTs, one-per-result drain in order, cancel removes one with no POST, stop
  turn keeps the queue, stop all/process stop/exit-state clear it, failed send
  blocks the queue and retries, background-session drain, aborted `$0` and a
  stale `$0` index keep the displayed cost, no console errors, no horizontal
  overflow at 800 px.
- Node registry check: 0.65 → aborted 0 → still 0.65; next real 0.9 → 0.9.
- Draft submit, mock composer states and `npm run build` rechecked; no errors.
- No real CLI/model calls were made for this implementation.
