<!-- report: {"title":"Session status: on disk, loaded, ready, busy","blurb":"A proposal for one session lifecycle: on disk vs loaded, a real starting state, ready only after Claude initializes, busy/error, auto-spawn off, warm-on-first-keystroke, and explicit turn vs process stops. Includes measured resume/memory costs and the loaded-state caveat.","tags":["session-status","lifecycle","auto-spawn","composer","proposal","new"]} -->
# Session status: on disk, loaded, ready, busy

Date: 2026-12-06

Status: **proposal / discussion only**. No production UI or server change yet.

## Short version

The app has one word for four different things. `active` means a process exists,
not that the transcript is loaded. `exited` covers both a requested stop and a
crash. `starting` and `working` share one amber pulse, and the draft borrows
`active`, so the composer can look green before a session exists.

Proposal:

- **Auto-spawn off.** Selecting a session loads its transcript; it does not
  spawn Claude.
- **Warm on first input.** The first non-whitespace keystroke or attachment
  starts Claude after ~250–400 ms. Selection, focus, click and restore do not.
- **No idle close.** A live process stays until an explicit stop or app exit.
- **Ladder:** on disk → loaded → starting → ready → busy → error. `ready` means
  the CLI answered initialize, not that Windows spawned a child.
- **Two stops.** Turn stops stay in the composer split; “Stop Claude” is a
  separate process action returning to loaded.
- **Loaded is cache.** An on-disk session has no server record until attach;
  loaded means this client has the transcript this run.

The measured gap from process creation to the first post-init event is 2.16–2.43
s: today’s UI turns green about two seconds early.

## Why the current model is ambiguous

### `active` is not “loaded from disk”

`app/src/sessions.ts` defines `idle | starting | active | working | exited |
error` (13–19); disk-only sessions are `idle`, and `normalizeStatus` falls back
to `idle` (283–287). `selectSession` loads the transcript and attaches
unconditionally (1593–1665), even if already loaded (1601–1606); URL restore
does the same (`App.tsx`, 451–464). Both spawn today. A send also attaches when
no process exists (`session-registry.mjs`, 399–417), so auto-spawn off must keep
send as an explicit start.

The cache is client-only (`LoadedSession`, 76–85; `loaded`, 198 and 1528). A
server record exists only after create or attach (`session-registry.mjs`,
303–397); a missing record is `idle` (132–140). “On disk” and “loaded” have no
separate words.

### `exited` hides stop versus crash

`LiveSession.stop()` ends stdin and kills the child after a two-second grace
period (`live-session.mjs`, 566–589). `handleClose` maps every non-error exit to
`exited` (678–698). It records `exitCode` but not whether the stop was
requested, so a crash and a deliberate stop both become “stopped”. `statusOf`
maps `exited` through, `requesting || stopping` to `working`, else `active`
(132–140). The registry routes are separate (448–453, 474–479); the vocabulary
is not.

### `starting`, `busy` and the draft look alike

The sidebar renders `.is-working` and `.is-starting` as the same amber pulse
(`styles.css`, 3112–3117). `Composer` maps `starting`, `stopping`, `requesting`
and `working` to one amber dot (261–268); `ContextStatus` repeats it (38–63).

`DraftView.tsx` builds a synthetic `SessionMeta` with `status: 'active'`
(81–95); `SessionView` passes it to the composer (1141), which maps `active` to
green. The draft looks ready before any session exists.

### The words disagree, and readiness is the OS spawn

The sidebar says `idle`→“on disk”, `active`→“active”, `working`→“working”,
`exited`→“stopped” (`SessionSidebar.tsx`, 24–31). `SessionView` repeats it
(125–132) and resolves status as `state?.status ?? session.status` (481–485);
`statusFor` does the same in the rail (33–35). The popover says
“active”/“exited” (51–63), and the sidebar header says “N on disk” while counting
live sessions too (104–106).

`start()` sets `starting` (266–274), but `child.on('spawn')` flips to `running`
(315–321), which becomes `active` in tens of milliseconds; initialization is
~2.2 s away. The existing `initialize` request (462–488) is the natural
readiness signal, but it only sets `perTaskStop`.

`Composer` defines `busy = starting || stopping` (239), disables the textarea
(861) and blocks send (247–254). Warm-on-first-keystroke cannot keep that: it
would disable the field the user just started typing in.

## Proposed states

The ladder is a display model: `loaded` is client cache, the rest are process
states (or their absence). Draft is outside it, shown for completeness.

| State | UI word | Our / Electron end | Claude / CLI end | Dot | Enters when | Leaves when |
|---|---|---|---|---|---|---|
| **on disk** | `on disk` | No record; not loaded | No process | Hollow gray ring, 7 px | App start; reload | Transcript load completes |
| **loaded / open** | `loaded` | Transcript in this client’s memory | No process | Filled gray dot | Select or `?session=` restore | First input; another client’s process; reload |
| **starting** | `starting` | Attach/spawn pending | Spawned, not initialized | Gray core + amber ring | First input, attachment, explicit send | Init ack / `system/init`; failure → error |
| **ready** | `ready` | Attach record live; composer usable | Initialized, waiting | Green filled dot | Init ack, or a turn result | Send → busy; Stop Claude → loaded; crash → error |
| **busy** | `busy` | Turn or turn stop in flight | `requesting` or `stopping` | Amber filled dot, pulse | Send; turn stop begins | Result/stopped → ready; crash → error |
| **error** | `error` | Failure retained | Exited or never started | Red filled dot | Spawn failure, init timeout, nonzero exit | Retry → starting; app exit |
| **draft** | `not started` | Renderer-only; no id or record | No process | Dashed blue `+` square | New session | First send creates and starts |

`starting` is the state the first sketch omitted. The gap to initialized is real
and fallible; consent, spawn errors and init timeouts live there. Showing green
during it is a lie the UI already tells. `ready` replaces `active`, which does
not say what is active and collides with “N active”. `busy` replaces `working`.
`stopped`/`exited` disappears as a UI state: a requested stop returns to
`loaded`, an unexpected nonzero exit is `error`.

## State transitions

```
                         select / ?session=
   on disk ───────────────────────────────────────▶ loaded
      ▲                                              │
      │                       first key / attachment │
      │                                              ▼
      │                                           starting
      │                                              │ init ack
      │                                              ▼
      │                                            ready ◀──────────────┐
      │                                              │  ▲               │
      │                                       send   │  │ result        │
      │                                              ▼  │  / stop turn  │
      │                                             busy ───────────────┘
      │                                              │
      │                    unexpected nonzero exit   │
      │                                              ▼
      │                                            error ── retry ──▶ starting
      │
      │                  Stop Claude (ready only):
      │                  ready ──closing──▶ loaded
      │
      └── app exit (no persistence) → every session on disk next launch

   starting / ready / busy ── unexpected nonzero exit ──▶ error
```

- **on disk → loaded (select).** Fetch history; do not attach or spawn.
- **loaded → starting (first key or attachment).** Resolve consent, attach;
  transcript stays visible.
- **starting → ready (initialize ack or `system/init`).** A refused capability
  still proves the channel answered; `perTaskStop: false`, not failure.
- **ready → busy (send).** `requesting` becomes true.
- **busy → ready (result).** The turn ends; the process stays.
- **busy → busy(stopping) → ready (stop turn).** Interrupt; queue policy decides
  whether the next prompt drains.
- **ready → busy(closing) → loaded (Stop Claude).** End stdin, kill after the
  grace period, remove the record; the client keeps the transcript.
- **starting/ready/busy → error (unexpected exit).** Nonzero exit, spawn error
  or init timeout, with exit code and stderr.
- **error → starting (retry).** Explicit retry or send; typing alone must not
  hammer the spawn.
- **Expected/clean stop → loaded; nonzero unexpected exit → error.** App exit
  returns everything to on disk next launch.
- **draft → session (first send).** Create starts the process; no pre-spawn.

## Auto-spawn and warm-on-input

**Setting.** A persisted “start Claude on select” setting defaults **off**,
including for existing installs. Select is a read.

**Triggers.** Start on the first non-whitespace character after IME composition
ends, the first attachment, or an explicit send. Do not start on selection, URL
restore, reload, focus, click, expand or hover; not from restored draft text
(trigger from `onChange`, not the initial value); not on whitespace alone; not on
dictation without text.

**Debounce.** A trailing 250–400 ms (300 ms suggested) from the last
non-whitespace change. Clear it when the composer empties. Cancel a pending warm
if the user deselects before it fires; a started process stays. Do not debounce
an explicit send.

**Failure and consent.** Text is cleared only after a successful send, as today
(`Composer.submit`, 652–677). A failed spawn leaves text, focus and attachments
in place and enters `error`; send or Retry tries again. The attach gate can open
a modal MCP sheet mid-typing (`attachWithConsent`, 780–823). Recommendation:
warm without a sheet only when the project has no servers or a stored approval;
otherwise stay loaded, show a quiet “project MCP approval needed” hint and start
at send. A declined sheet must not reopen on every keystroke; record it and
require an explicit retry.

**Send while starting.** Keep send enabled, hold the prompt in a visible pending
state, write it once ready, and keep it if the start fails. The current composer
disables the field and send during `starting`; that must change.

**No idle close.** A ready process may own agents, shells or watchers; time alone
is not evidence it is unused. The cost is ~139 MB working set and ~400 MB private
commit per idle CLI. Show the live count and the process stop; do not silently
kill work.

## Two stops

The composer split actions are both **turn-level**:

| Action | Current label | Scope | Queue | Process |
|---|---|---|---|---|
| Interrupt, keep queue | `stop turn · keep queue` | Turn (+ running tasks) | Kept; drains on result | Stays live |
| Interrupt, drop queue | `stop all · drop queue` | Turn (+ running tasks) | Dropped app-side | Stays live |

They call `interrupt`/`stopAll` (`Composer.tsx`, 927–961; `SessionView.tsx`,
832–842). The process stop exists only in the command palette: “stop current
session” and “close current session” call `store.stop` and POST `/stop`
(`CommandPalette.tsx`, 136–145, 293–313). “Close” stops and deselects; that will
be wrong once selection no longer spawns.

Proposal:

- Rename “stop all” to **“stop turn · drop queue”**; the old label sounds like it
  stops Claude. Keep both turn actions in the composer split.
- Add **“Stop Claude”** as a separate process action in the session status
  popover and the command palette. Do not add a third split row or morph send.
- Enable only in `ready`. While `starting`, `busy` or `stopping`, show it
  disabled with “Stop the turn first”; while `loading`, there is nothing to stop.
- Confirm when background work may exist (agents, shells, non-empty queue):
  “Stop Claude? This ends the process and any running agents or shells. Queued
  prompts will be dropped.” Otherwise one click is enough.
- Show `busy(closing)` / “stopping…” for the grace period, then `loaded`, not
  `stopped`.

A button that becomes “Stop Claude” after the turn is risky: the pointer may
already be over it, its meaning changes without a click, and “stop” would
sometimes kill the turn and sometimes the process. Keep send a send.

## Palette and surfaces

One derived display status must feed the sidebar, title hint, composer and
context popover. `STATUS_LABEL`, `STATUS_COPY`, `statusTone` and `statusName` are
four copies of the same mapping (`SessionSidebar.tsx` 24–31, `SessionView.tsx`
125–132, `Composer.tsx` 261–268, `ContextStatus.tsx` 38–63) and must not drift
again.

| State | Dot | Word token |
|---|---|---|
| on disk | 1 px `#596576` ring, transparent fill | `#6f8296` |
| loaded | fill `#6f8296`, no glow | `#8298ad` |
| starting | fill `#627182` + 1.5 px `--run` ring, ring pulses | `--run` |
| ready | fill `--done` (`#59c98b`) + soft glow | `--done` |
| busy | fill `--run` (`#e5a84b`) + pulse | `--run` |
| error | fill `--fail` (`#f07171`) | `--fail` |
| draft | existing dashed blue `+` square | `#8fb4d6` |

Shape distinguishes starting from busy; color is not the only cue. Reduced
motion drops the pulse but keeps ring and words; the current rule only stops the
sidebar animation (`styles.css`, 4420–4424).

- **Sidebar:** dot plus word.
- **Header:** no new control; the title hint and popover use the same words.
- **Composer:** the dot is status; the ring arc is context. Do not mix them.
- **Footer:** “N live” counts starting/ready/busy, not loaded rows
  (`SessionSidebar.tsx` 76–83).

### The loaded-state caveat

`loaded` is “this client has this transcript in memory this run”, not server
state. A reload returns every row to on disk. Multi-window clients share
ready/busy/error through SSE but have separate loaded maps, so they can disagree
about open transcripts while agreeing about live processes.

The sidebar dot means “opened this run”. If another window warmed a session, this
window shows the shared process state even without the transcript; clicking
loads without spawning. That is truthful. The only local disagreement is loaded
versus on disk.

Alternative: show loaded only in the selected header/popover. That hides what
this window has cached. Default: sidebar dot, with this caveat documented.

## Implementation sketch

Conceptual, not a patch:

1. **One display selector.** `displayStatus(session, state, loaded)`: process
   state wins; else `loaded` if this client has the transcript; else `on disk`.
   Draft is a separate mode.
2. **Readiness bit.** Add `initialized` to the live state. Set it on the
   `initialize` response or `system/init`; keep `starting` until then. A refused
   capability is still an answered handshake. Timeout → `error` with stderr.
3. **Expected-stop flag.** Set it in `LiveSession.stop()` before ending stdin.
   `handleClose`: requested/clean stop → loaded/absent; nonzero unexpected exit
   → error. Do not map every exit to `exited`.
4. **Record cleanup.** On expected stop, remove the registry record and let the
   client’s loaded map supply gray; keep an error record until retry. SSE needs a
   state-removal or idle transition for other windows.
5. **Client `warmSession(id)`.** Resolve consent, attach once, share an in-flight
   promise per session, and never run from `selectSession`. `send` still
   attaches when no process exists, because send is explicit. The server dedupes
   attaches with `attachPromises` (303–315); the client should dedupe warm plus
   send too.
6. **Composer.** Remove `starting` from the busy lock, keep the textarea
   editable, and hold a send that arrives before ready. Keep text on every
   failure path. Update storybook/mock status fixtures when this lands.

## Acceptance tests

- Select a large session at `/` and `?session=…`: transcript loads, no new
  process, no ~140 MB working-set increase, filled gray dot.
- First non-whitespace key: `starting` within the debounce, then `ready` only
  after initialize; typing is not interrupted.
- Selection, focus, click, expand, hover, URL restore and restored draft text do
  not spawn. Clearing text before the debounce cancels; IME composition does not
  spawn until commit.
- Attachment upload alone warms. Enter while `starting` is held and sent once
  ready, never dropped. Start failure keeps text and attachments.
- MCP consent cancel: stays loaded, text intact, no process, no repeated sheet.
- Result: busy → ready. Stop turn: queue kept. Stop turn + drop: queue dropped.
  Process live in both cases.
- Stop Claude: ready → closing → loaded, process gone, gray dot; disabled while
  busy; confirmation names background work and queue loss.
- External nonzero kill: error, red, exit code/stderr available; retry recovers.
- Reload: every row returns to on disk, even sessions loaded before. Draft has
  no pre-spawn and the dashed blue mark; first send creates and starts.
- Multiple sessions: only typed/sent ones live; “N live” matches the count.
- 1440, 800 and 480: no hover/focus reflow; starting and busy are
  distinguishable; reduced motion keeps the ring/word distinction. Check
  storybook and mock fixtures when implemented.

## Risks, tradeoffs and non-goals

- **Loaded is a cache.** Reload forgets which transcripts were open, and
  multi-window clients disagree on loaded while sharing process state. Durable
  “open” state is out of scope.
- **Warm may spawn for an abandoned prompt.** One character then leaving can
  start a process. Cancelling a pending warm on deselect reduces this; a started
  process remains. Accept ~139 MB rather than add a timer.
- **Consent can interrupt typing.** Deferring unapproved projects avoids a modal
  mid-keystroke at the cost of not warming them.
- **The 2.2 s remains.** Warm overlaps it with typing; a send before ready must
  wait or queue.
- **Stop Claude kills background work.** Agents, shells and watchers die; that is
  why it is explicit, confirmed and separate.
- **No auto-close means accumulation.** Eight live processes measured ~1.1 GB
  working set / 3.2 GB commit. Show the live count; bulk stop is not proposed.
- **Don’t conflate context and status.** The ring is context; only the dot is
  status. **Don’t morph send into stop.**
- **Non-goal:** changing the transcript renderer, composer structure, queue
  semantics or session shell.

## Open decisions

- Loaded dot in the sidebar (proposed) versus only in the selected header.
- Starting treatment: gray core + amber ring (proposed), spinner or half-filled
  dot; must work under reduced motion without relying on color.
- MCP consent timing: defer start when approval is missing (recommended) versus
  open the sheet on first keystroke.
- “Stop Claude” placement/confirmation: status popover + palette (recommended),
  header menu, or palette only; confirm always or only with background work.
- Footer wording: “N live” (recommended), “N running”, or “N open + N live”.
- Does “stop turn” keep the queue by default (current primary) or drop it? The
  split can still offer both.
- Does close/deselect keep the process (recommended) or keep today’s
  stop-and-deselect?
- Rename wire statuses now or only derive display names? The UI must not expose
  `active`/`working`/`exited` either way.
- Is warm-on-input fixed when auto-spawn is off, or its own setting?

## Measurements

Measured 2026-12-06 on Windows, `claude.exe 2.1.327.0`, no project `.mcp.json` in
the measured working directories:

| Session | Events / agents | Working set | Private commit | Handles / threads | CPU / age | Start → first post-init event |
|---|---:|---:|---:|---:|---:|---:|
| “Orchard row labels” | 800 / 6 | 140.3 MB | 415.2 MB | 257 / 29 | 27 s / ~3 h | 2.43 s |
| “Harvest quiz questions” | 5 / 0 | 138.0 MB | 392.4 MB | 248 / 22 | 19 s / ~2 h | 2.16 s |

Method: process creation → the live `system/session_title_changed` event (its
`t` matched the delta). This is post-init, so it is an upper bound, not an
`initialize` stopwatch.

Idle CLI cost is roughly **139 MB working set / ~400 MB private commit**.
Transcript size and agent count did not move the baseline. At the time, 8 live
processes were ~1.1 GB working set / 3.2 GB commit. Idle CPU is negligible.

Caveats: two real sessions; no project MCP servers, so MCP connect time is
excluded; busy processes can grow. A baseline, not an SLA.

## Sources

- `app/src/sessions.ts`: status union (13–19), `normalizeStatus` (283–287),
  loaded cache (76–85, 198, 1528), `selectSession` (1593–1665), attach on send
  (1697–1700), busy/queue logic (1131–1137), `stopAll` (1807–1845), process
  `stop` (2023–2054).
- `app/server/live-session.mjs`: starting (266–274), spawn → running (315–321),
  initialize (462–488), `stop` (566–589), `handleClose` (678–698).
- `app/server/session-registry.mjs`: `statusOf` (132–140), attach dedupe
  (303–315), send auto-attach (399–417), `interrupt`/`stop` (448–453, 474–479).
- `app/server/sessions-http.mjs`: attach/send/interrupt/stop routes (401–437).
  `app/server/models-catalog.mjs`: `system/init` parsing (241–246).
- `app/src/components/SessionSidebar.tsx`: labels (24–31), `statusFor` (33–35),
  footer count (76–83, 252–253), “on disk” header (104–106).
  `SessionView.tsx`: `STATUS_COPY` (125–132), status (481–485), composer (1141).
- `app/src/components/Composer.tsx`: busy/canSend (239–254), dot tone (261–268),
  exited copy (270–273, 376), textarea (861), split stops (927–961).
  `ContextStatus.tsx`: tone/name (38–63), popover (444–451).
- `app/src/components/DraftView.tsx`: synthetic `active` (81–95).
  `CommandPalette.tsx`: close/stop (136–145, 293–313). `App.tsx`: URL restore
  (451–464). `styles.css`: dots (3096–3128), words (3200–3214), motion
  (4420–4424).

Suggested README bullet:

```md
- `session-status.md` - proposal for the on-disk/loaded/starting/ready/busy/error
  ladder, auto-spawn off with warm-on-first-keystroke, explicit turn vs process
  stops, and the loaded-state caveat. Includes measured resume/memory costs.
```
