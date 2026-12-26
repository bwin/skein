<!-- report: {"title":"Realtime session replay: export live timing, replay at 1×","blurb":"A proposed workflow for exporting a running Skein session with live event-arrival timing, then replaying it at recorded speed in a local mock against the real SessionView. Covers the versioned capture bundle, streaming cadence, fidelity checks, privacy and a minimal first slice.","tags":["session-replay","timing","export","mock","proposal"]} -->
# Realtime session replay: export live timing, replay at 1×

Date: 2026-12-07

Status: **idea / plan**. No exporter, replay route or production change exists;
the bundle below is proposed.

## The workflow

1. Create a fresh session and prompt a few turns, including one tool call and a
   deliberate idle gap.
2. Request the export while the session is still running. The bundle must be
   complete, arrival times above all. Export writes one local bundle.
3. Load the bundle in the mock replay card and press play at 1×.
4. Pause, restart, and compare the final transcript and header to the capture.

## Why realtime replay

- **Demos and design review.** Replay shows startup, first-token waits, bursts,
  quiet stretches and footer landings at real speed.
- **Regression checks.** Capture once, replay after a UI change, and compare
  order, structure, timings and final state without model spend.
- **Reproduction.** The bundle carries the arrival pattern behind a jump, stuck
  spinner or late footer.
- **What it is not.** Not a second model, Claude simulator or test oracle. It
  proves presentation, not correctness, and cannot branch or edit history.

## Export timing is the hard part

The disk JSONL is a transcript log, not a timing log. `session-loader.mjs`
keeps top-level `user` / `assistant` rows and `compact_boundary`, skips the
rest, and positions each row by its `timestamp`. The live buffer has more, but
`LiveSession.pushEvent` uses a process-relative `t`, disk rows use the first
disk timestamp, and `SessionRegistry.history()` merges them without a shared
clock, absolute receive time or `seq`.

| Signal | Disk JSONL | Live server |
|---|---|---|
| Completed user/assistant rows | Yes, one timestamp per row | Yes, with arrival `t` |
| Text/thinking deltas | No | Yes — `stream_event` frames stay in the buffer |
| Tool start / finish | `tool_use` / `tool_result`, timestamped when written | Exact use, `tool_progress` and result arrival |
| Status / requesting | Mostly absent | `system/status` plus the separate state channel |
| Compaction | Boundary only | Boundary plus surrounding events |
| Subagents | Separate child JSONL and meta, joined by `tool_use_id` | Forwarded events interleaved by arrival |
| Optimistic prompt | Only after disk write, different uuid | Yes — `skein_local` with a `local-` uuid |
| Queue / stop / settings actions | No | Commands, not events; capture separately |

Capture at the server's receipt point, before SSE fan-out. For every record,
store `seq`, absolute `receivedAt`, relative `t`, type/subtype, raw payload and
a source of `live-sse`, `disk`, `optimistic` or `local-action`. Capture:

- **Session metadata:** id, title, cwd, project, model, effort, permission mode,
  status, cost, context, app settings, created/updated, complete or running.
- **Streaming cadence:** text/thinking/tool-input deltas and message start,
  delta and stop — not only final frames.
- **Boundaries:** tool use/progress/result, status/requesting changes, turn
  results, compaction.
- **Subagents:** task started/updated/notification, branch text/tools, ids and
  real interleaving.
- **Actions:** sends, stops, queue edits/pauses, attachments, settings changes.
  These are not derivable from transcript events.
- **Snapshots:** initial/final meta, state and applied settings, plus the
  boundary marker.

Use two clocks: `receivedAt` wall time for display, `t` monotonic elapsed for
playback (`Date.now()` can jump). `t` is from `clock.t0`; `firstEventT` records
the first event offset, so `t0` may be process start or first event — use one
convention per bundle. For resumed sessions, record `runs[]` and `runId`;
process-relative `t` resets silently otherwise.

## Proposed bundle

Versioned JSON; raw records are authoritative, values illustrative.

```json
{
  "format": "skein.session-capture",
  "version": 1,
  "meta": { "sessionId": "ses_example", "title": "Example", "cwd": "C:\\work\\orchard",
    "model": "claude-example", "effort": "high", "permissionMode": "acceptEdits",
    "createdAt": "2026-12-07T10:00:00.000Z", "exportedAt": "2026-12-07T10:04:12.345Z",
    "complete": false },
  "clock": { "t0": "2026-12-07T10:00:02.000Z", "basis": "process-start",
    "firstEventT": 2098, "lastEventT": 248113 },
  "session": { "meta": { "costUsd": null, "agents": 0 },
    "stateInitial": { "status": "starting" }, "stateFinal": { "status": "working" },
    "settings": { "applied": { "effort": "high" } } },
  "records": [
    { "seq": 0, "kind": "state", "t": 0, "receivedAt": "2026-12-07T10:00:02.000Z",
      "source": "live-sse", "payload": { "status": "starting" } },
    { "seq": 1, "kind": "event", "t": 2098, "receivedAt": "2026-12-07T10:00:04.098Z",
      "source": "live-sse", "type": "system", "subtype": "init",
      "payload": { "type": "system", "subtype": "init" } },
    { "seq": 2, "kind": "event", "t": 2924, "receivedAt": "2026-12-07T10:00:04.924Z",
      "source": "live-sse", "type": "stream_event", "subtype": "content_block_delta",
      "payload": { "type": "stream_event" } }
  ],
  "chunks": [ { "seq": 2, "t": 2924, "messageId": "msg_example",
    "blockIndex": 0, "kind": "text", "text": "Example" } ],
  "timeline": { "turns": [], "tasks": [], "compactions": [], "queue": [], "attachments": [] },
  "assets": [],
  "redactions": []
}
```

`records` uses one counter across events, state and actions, so interleaving
survives; `payload` stays raw for the same `buildModel` path. `chunks` projects
`stream_event` frames and points back to source `seq`; `timeline` indexes turns,
tasks, seams, queue and attachments. Recompute both from raw records. `t` is
integer milliseconds from `clock.t0`.

Assets are local refs with a hash, small embeds, or explicit missing entries.
Missing assets render as recorded chips, never vanish. Embedding is portable
but larger and more private; paths break when moved.

Privacy: thinking may contain sensitive reasoning, tool output secrets, base64
anything. Support `full` (local-only warning) and `share` (keep presence and
timing, replace thinking, truncate tools, relativize paths, omit bytes). Write a
`redactions` manifest and mark redacted captures. Never auto-upload.

## Capture source and boundary

Export from the running server, not disk. `SessionRegistry` holds live events
and state; `history()` already merges disk and live for
`GET /api/sessions/:id`, so a local-only export variant is the natural source
(loopback-guarded). A CLI reading JSONL cannot see in-memory rows, queue
actions or deltas. No model calls.

The session keeps running. Freeze a boundary: copy records/state synchronously
at request start, record `{ seq, t, receivedAt, status, requesting }`, then
serialize. Later records are excluded/counted or kept in `tail`. Mid-turn
exports set `complete: false` and replay shows “captured while running”; export
again after the turn for a complete fixture.

For resumed sessions, merge the disk prefix and current live run under one
`t0`, label each source, and keep the optimistic prompt even when disk has it.
The live buffer caps at 5,000 events; keep captures short and report drops
later.

## Replay mock

Start in the mock gallery, not a production route. It loads one local bundle
and renders through the shared `SessionView` and `Transcript`; do not add a
second transcript.

`SessionView` takes `{ session, loaded, state, model }`, so replay can feed an
as-of prefix plus as-of metadata/state. It also reads queue, compaction, error,
settings and session settings from `useSessionsStore`, so replay needs a scoped
adapter or explicit props. It must not call live `send`, `interrupt`, `stop` or
queue actions: a mock must not POST, spawn or write storage.

Two header traps: pass as-of cost/agent counts, not final `SessionMeta` —
`summarizeSession` takes the max of meta and result costs, so final values
appear at `t = 0`. Pass the capture's `state.startedAt` so footers
(`startedAt + t`) show the recorded clock.

- **Controls:** first slice is play/pause/restart at 1× plus elapsed/total,
  source and export time. Add 0.5×/1×/2×/0.1×, scrub and step later.
  `Transport.tsx` has play/step/speed/scrub, but it is unused, not wired to
  `SessionView`, and subtracts the first arrival; borrow the shape, not the
  timing.
- **Clock:** `virtual = (now - playStartedAt) * speed + offset`. Pause freezes
  offset; resume restarts `playStartedAt`; restart resets to zero. Never use
  `Date.now()` for elapsed.
- **Scheduler:** emit records with `t <= virtual` in `seq` order, then wake at
  the next `t` (capped to a frame). No fixed tick. Same-ms bursts commit
  together; idle gaps do nothing. The current mock's `index * 900` spacing is
  the anti-pattern.
- **Rendering:** tools/results and thinking blocks at their frames; compaction
  on its boundary; queue/attachments on recorded actions; subagent branches as
  events arrive; header stats/context from the prefix.
- **Streaming:** the transcript builds from final assistant frames;
  `isModelEvent` excludes `stream_event` and `buildModel` does not render
  deltas. Capture deltas now, but do not fake typing in slice one. Replay the
  frames the app rendered.

Label it “local replay · no model calls”; controls work locally or are visibly
disabled.

## Fidelity rules and acceptance

| Rule | Check | Tolerance |
|---|---|---|
| Order | Emitted `seq` equals bundle `seq`; no skips, duplicates or reorder | Exact |
| Timing | At 1×, emitted virtual time is at/after `t` and within one frame | ≤ 16.7 ms |
| Gaps | Longest gap and pre-first-content gap match the bundle | ≤ 17 ms |
| Chunks | Order preserved; no cross-message coalescing; text concat equals final frame | Exact |
| Tools | Result never before use; duration equals `result.t - use.t` or recorded `duration_ms` | Exact |
| Final state | Canonical snapshot equals prefix render at `lastEventT`: entries, tasks, seams, context, cost, turns, queue | Exact |
| Controls | Pause freezes; restart repeats the sequence; 2×/0.5× scale; 0.1× does not skip | ±5% |
| No requests | Zero fetch/XHR/EventSource/socket after bundle load; no CLI child | Zero |

Comparison: build a pure `stateAt(bundle, t)` with the same prefix builder;
compare replay snapshots at checkpoints (first content, tool start/end, result,
compaction, final) and log emitted `{ seq, virtualMs, wallMs }`. Canonicalize
`revision`, `updatedAt`, `stderr` and UI flags. Verify the mock at 1440/800/480
plus storybook; no console errors or network.

## Risks and open questions

| Risk / question | Proposed handling |
|---|---|
| Live export race | Copy synchronously at the boundary; mark prefixes incomplete |
| Timestamp precision | Monotonic `t` plus wall `receivedAt`; never schedule from wall time |
| Missing deltas on disk | Prefer the live buffer; label disk-only prefixes |
| Bundle size | Cap deltas, project `chunks`, embed only small assets, report truncation |
| Thinking / privacy | `full` vs `share`, redaction manifest, local-only default |
| Attachments | Ref + hash by default, optional embed, explicit missing state |
| Concurrent subagents | One shared `seq`; test at least two children |
| Replay UI bounds | Mock card first; composer visible but inert; queue disabled |
| Fixture route vs dedicated route | Mock card first; `?replay=` only after format/privacy settle |
| Composer / queue fidelity | Replay recorded state only; decide later on ghost actions |
| Resumed sessions | `runs[]` and `runId`; never mix clocks |

## Minimal first slice

One fresh short session, one manual export, one replay card; prove fidelity
first.

- **Session:** about three turns, one tool call, one thinking block and a
  deliberate two-second idle gap. No compaction, subagent, attachment or resume.
- **Export:** manual — a local command or dev endpoint writing one
  `skein-capture` JSON file to a gitignored fixture.
- **Replay:** one mock card using the shared `SessionView` / `Transcript`.
  Play, pause and restart at 1×. Composer present but inert. Source and export
  timestamp visible.
- **Out of scope:** speed rail, scrub, picker, redaction UI, dedicated route,
  production integration.
- **Acceptance:** exact order, preserved gap, final transcript/header equality,
  deterministic pause/restart, zero requests, no console errors at three widths.

### Later-today checklist

- [ ] Freeze v1; hand-build a synthetic fixture and render it through
      `SessionView` before writing an exporter.
- [ ] Add replay controller/card: 1× play/pause/restart, virtual clock,
      emitted-record log.
- [ ] Export one fresh session with prompt, tool frames and idle gap; verify
      `seq`, `t`, `receivedAt` and `source`.
- [ ] Compare three checkpoints plus the end against `stateAt(bundle, t)`;
      record measured tolerance, not “perfect”.
- [ ] Do the privacy pass, verify 1440 / 800 / 480, and confirm no requests or
      child process; hand the README update to the docs owner.

The README bullet to add later:

```md
- `realtime-session-replay.md` — export a running session with live arrival
  timing, then replay it at 1× in a local mock against the real SessionView:
  versioned capture bundle, fidelity checks, privacy and the first slice.
```
