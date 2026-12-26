# Skein — session shell (v3) · draft sessions · mock gallery · command palette

Skein is a browser-first prototype of an alternative chat interface for Claude
Code. v2 makes the **session list the home screen**. It reads every session
already on disk, opens one with its full transcript, and keeps a live `claude`
process per session so several conversations can be active at once.

v3 is the Electron shell around that app. The renderer is unchanged and still
talks to the session API over HTTP, so the same UI runs in a normal browser.
There is no IPC, preload script or custom titlebar; the desktop window is just
a browser for the local server.

The mock gallery is a separate design surface at `?mock=1`. It renders the real
transcript, fork, crew, focus, composer, context indicator, effort and minimap
components from typed fixtures, with no server, session store, child process or
model call. Its scenarios mount the production session shell rather than a copied
header.

The live session shell uses the v08 header and the v09 glass composer (design
families, not new app versions). The header is the compact title/agent band with
five right-aligned metrics in the order **cost, tokens, turns, msgs, agents** and
a fixed 22×22 rail toggle at each edge. The main header has no context ring or
status dot and no stop split; the branch header keeps its per-task stop and has no
ring, because a branch has no composer. The prompt, queue, model, effort,
the 18×18 context ring around the status dot and the icon-only 24×24 dictation
mic live in the floating composer. The rail toggles and the agent selector are
flat at rest; only hover, press or open adds the family-10 tint. The session
footer is gone, and only turn footers remain in the transcript.
Consecutive tool calls group and start collapsed; failed/denied calls stay
pinned.

`SessionFooter` was removed from the live app, gallery and storybook. The
storybook SessionView story renders the production `SessionView` in main, branch
and loading variants, and the mock gallery now shares that shell (see § Mock UI
gallery and § Storybook).

The command palette is the keyboard surface over the shell. **Ctrl+K** opens a
fuzzy command list; type `@` to search every session on disk. Holding **Ctrl**
turns the rail into a numeric picker: type a row number, release Ctrl to open
it, or use **Ctrl+↑/↓** to step through the visible order. Both reuse the
existing open/stop/create flows and the mock route; the draft below is the
only new-session surface.

Starting a session is immediate but local: **+ new** (or the palette's **new
session** command) opens one selected draft with an empty transcript. Nothing
spawns and no API call is made until the first prompt. The rail row reads
**New session · draft · not started**; selecting any real session keeps the
draft as it was, and **+ new** or browser back to `/` shows it again.

Prompts sent while a turn is running are held in the renderer, not written to
the CLI. They appear in the transcript and in the queue header inside the v09
composer card, then go out one at a time when the current turn's `result`
arrives.

The target product is a cross-provider chat client; this version is still
Claude-only and runs against the local CLI.

```
┌────────────────┬──────────────────────────────────────────────┬───────────┐
│ session rail   │ session header (final v08)                   │ crew      │
│ 300px          │ ◧ · title · agents · cost tokens turns       │ agents    │
│ filter         │ msgs agents · ◧                              │           │
│ all projects   ├──────────────────────────────────────────────┤           │
│ status dots    │ transcript (disk + live, 50vh reserve)       │           │
│ + new draft    ├──────────────────────────────────────────────┤           │
│                │ v09 glass composer (context ring + queue)    │           │
└────────────────┴──────────────────────────────────────────────┴───────────┘
```

## Run

```powershell
cd app
npm install
```

There are three ways to run the same app. All of them use the same
`SessionRegistry` and HTTP/SSE transport; none of them forks session behavior.

### Browser with HMR — `npm run dev`

```powershell
npm run dev
```

Open <http://localhost:5173/>. Vite serves the renderer with HMR and mounts the
session API at `/api/sessions` through a thin dev-server adapter. This is the
normal development loop.

### Standalone browser build — `npm run serve`

```powershell
npm run serve
```

This runs `npm run build` and then `node server/standalone.mjs`. Open
<http://127.0.0.1:4173/>. The server serves `app/dist` plus the same session
API, so a production build can be tested in a normal browser without Vite or
Electron. `SKEIN_PORT` or `PORT` overrides the port; the default is 4173. The
build step is intentional: `serve` always tests the current source.

### Electron — `npm run electron`

```powershell
npm run electron
```

This runs `npm run build` and then `electron .`. Electron starts the same
standalone server on the fixed port 29417 (`electron/server-port.mjs`) bound to
`127.0.0.1`. If another program holds that port, this run uses a free port and
the saved browser data (settings, drafts, waiting prompts) is not visible until
the next normal start with 29417 free. The window loads that URL at 1440×900 and
`dist` is the static root. Set
`SKEIN_DEVTOOLS=1` to open DevTools on launch.

For HMR inside the Electron shell, start `npm run dev` in another terminal and
launch with `SKEIN_DEV_URL=http://localhost:5173/`:

```powershell
$env:SKEIN_DEV_URL = 'http://localhost:5173/'
npm run electron
```

`SKEIN_DEV_URL` skips the embedded server and loads the given URL with the same
window settings and navigation policy.

`npm run build` alone still runs `tsc --noEmit` and Vite. The v0 fixtures are
still served from `../fixtures` through Vite's `publicDir`; replay code and
fixtures remain in the repository even though the home shell no longer switches
modes. `vite preview` still serves only the shell with no session API; use
`npm run serve` for a static build with session data.

## What v2 does

### Session list

- Scans every `~/.claude/projects/*` directory, not just sessions this app
  created. `CLAUDE_PROJECTS_DIR` overrides the root.
- Sorted by updated time, with sessions from the current repo pinned first.
  The current repo is the app's parent directory (`C:\work\skein` for a checkout
  there). Arrow keys are not wired; the filter is a plain text match
  over title, project, cwd, slug and id.
- Each row shows a status dot, a two-line title, project and cwd, relative
  update time, cost and subagent count.
- Metadata is cached by `path + mtime + size`. The head of the file supplies the
  first real user prompt (or `custom-title`) and cwd; the tail supplies the last
  `cost-state.totalCostUSD`. A 40 MB session is not parsed for the list.
- Disk-only sessions are `on disk`: a hollow gray dot. Running processes are
  `active` (solid green with a halo), turns in flight are `working` (blue pulse),
  stopped processes are dim gray and errors are a red diamond. The words and
  dots come from `src/status.ts` and `components/ui/StatusDot`.

### Opening a session, and the first message

Opening, selecting or reloading a session never starts or resumes its Claude
process and never opens the MCP consent sheet (decision 39). A session on disk
stays `on disk`; a stopped session stays `stopped`. Verification records
further down that mention a session being attached on opening predate this
change. Clicking a row:

1. If its transcript is not loaded, `GET /api/sessions/:id` reconstructs events
   from disk and the client seeds the transcript. Nothing else is posted.
2. If it is already loaded, switching is client-side and instant. Every loaded
   session keeps its event buffer, so switching away does not lose history.
3. The first message (`POST /api/sessions/:id/send`) starts the process. With no
   live process the client first runs the project consent gate, then the
   server spawns one long-lived process before writing the prompt:

   ```text
   claude.exe -p --input-format stream-json --output-format stream-json --verbose
     --include-partial-messages --forward-subagent-text
     --permission-mode <mode> --resume <session-id>
   ```

   A new session created from a draft uses `--session-id` and appends
   `--effort <level>` when the draft has a non-blank effort. A resume takes
   its mode, model and effort from `resolveStartSettings`
   (`server/session-settings.mjs`): what the send names, else what the last process
   of this session applied in this run of Skein, else what the transcript records
   (§ Effort, "Remembered choice"). The recorded **mode is the one of the last
   prompt**, not of the first (decision 88; `server/last-mode.mjs`). Claude Code
   writes the mode with each prompt only, so a mode change after which no prompt was
   sent is not in the transcript: such a session resumes in the mode of its last
   prompt. With nothing recorded the model and effort flags are left out (§ Effort).
   Concurrent sends to a session without a process start it once.

   The process stays alive; switching sessions does not kill it. One process per
   session, many sessions per server. A page reload shows a running session's
   status from the event stream without posting anything.
4. Sending a prompt writes one stream-json user message into that session's
   stdin. The CLI does not echo the prompt, so the server also appends a local
   `user` event with a `local-<uuid>` and `skein_local: true`.

**Stop** is no longer a main-header control. The header stop split was removed
in the final shell-parity pass, so the visible header/composer surface offers
stop turn (keep the queue) and stop all (drop the queue) but no process kill.
Process stop still exists as a store action and is reachable from the command
palette's **stop current session** and **close current session** commands: it
closes stdin and, after a 2s grace period, ends the child **and everything it
started** (see "Ending a process" under Server). Waiting, paused and
failed prompts and their files stay and wait until the user sends or resumes one
(decision 75). The session stays in the list and resumes on its next message. There is no
idle timeout or sleep policy yet; that is deliberately deferred.

### Session loading from disk

While `GET /api/sessions/:id` is still reading, the main transcript pane shows
the app-spool loader instead of an empty transcript: a 32px inline SVG with the
S/spool mark, a 1.6s linear cyan thread, and a label/note naming the session
being read. Under `prefers-reduced-motion` the thread and spool pause at the
same point in the cycle. The final transcript replaces the loader in place; no
composer or header geometry changes.

The same component is the `SessionLoader` story in Foundations and the
`loading` variant of the SessionView story. It is not a generic page spinner.

### New session draft

`+ new` — or the palette's **new session** command — opens one **draft** session
immediately. It is selected, has an empty transcript, and sits at the top of the
rail as “New session · draft · not started”. There is no dialog. Opening the
draft calls no session API, starts no process and writes no `?session=`.

- The working directory is a full-width field at the top of the draft. It
  defaults to the last cwd used in this browser (localStorage) or the repo root.
- The draft is the same shell as a live session. `ShellPane` renders a draft
  through `SessionView`, with the draft's data from `useDraftSession.ts` and its
  facts from `shown-session.ts`. The draft's composer is the composer of a live
  session: the same glass card, prompt, attachment tray, action row and
  persistence. The draft header, empty state and create-time settings are content
  around it, not a second card.
- Model, effort and permission mode are one shared group
  (`components/ui/SessionSettingsGroup.tsx`): above the composer card in the
  draft, and the same three choices on the Settings page "New sessions" (decisions
  68 and 70). `acceptEdits` is the default; blank model and blank effort keep
  the CLI defaults. Blank effort means no `--effort` flag at spawn.
- `bypassPermissions` can be chosen only before a process starts; in a running
  session it is disabled with an explanation (decision 69).
- **Send prompt** (the shared send split) stays disabled until both cwd and the
  first prompt are set; a missing cwd is the reason shown (`Set a working directory
  first`). While the session is created the draft has the `starting` status. Then
  the settings create the session, the prompt is sent, the draft clears, the new
  session is selected and `?session=<id>` is written. The session file appears on
  disk after the turn; the title changes from `New session` to the first prompt
  from the index.
- A create failure keeps the draft, prompt, cwd and settings visible and shows
  the server error. If creation succeeds but the send fails, the draft, prompt
  and attachment chips also stay visible; the created session is remembered and
  **send** retries to it instead of creating a duplicate. Changing a create-time
  value (cwd, model, effort or permissions) clears that link because the old
  session used the old values.
- The first accepted prompt promotes the session with a one-shot 960ms lift
  (`FirstTurn.tsx`): the inert draft pane exits upward while the real transcript
  rises from one pane below on the same progress value, so their edges stay
  locked. It only runs on that first successful send; reloads, session switches
  and later turns do not replay it. Reduced motion is a 360ms opacity crossfade
  with no travel.
- Navigating away — selecting a real session from the rail or palette, a Ctrl
  hotkey or `clearSelection` — keeps an unprompted draft as it was and creates
  nothing; **+ new**, or browser back to the address without `?session=`, shows
  that draft again with its fields. **Discard** drops it. There is only one
  draft: clicking `+ new` while it exists refocuses it and preserves its fields.

`NewSessionPanel.tsx` and its `newSessionOpen` store flags were removed. The draft
uses the same composer as a live session, and the static dialog is gone from the
gallery as well.

### Queued prompts

The app owns the queue. A prompt sent while a session is `requesting` or
`working` is **not** POSTed to the server; it is appended to
`queues[sessionId]` in the sessions store (`app/src/sessions/`) with `{ id, text, createdAt }` and
state `queued`. The composer clears immediately. An optimistic local `user`
event is added to the transcript with a `queued` badge, so the message appears
where it will run rather than at the server's later dequeue point.

- When the session's SSE `result` arrives, `drainQueue` sends exactly one
  queued prompt, in order, then stops. The next prompt waits for the next
  result. A send already in flight also blocks a second one.
- A successful drain removes the optimistic event; the server's normal local
  `user` event takes its place.
- **Cancel** removes one queued or failed item app-side and does not POST.
  Cancel is disabled while that item is `sending`.
- A failed drain leaves the item visible as `failed` with **retry**, **edit** and
  **cancel**. While a row is failed nothing is sent by itself: not on a result, and
  not after another row is cancelled or edited (decision 93). Retrying, editing or
  cancelling the last failed row lets the queue go on. Steer, resume and retry still
  send one prompt, during a turn when its result arrives. A typed message goes out
  directly, but its result does not start the queue.
- **Stop turn** sends the existing plain `interrupt` and keeps the queue; those
  messages run next. **Stop all** interrupts and drops every queued item. Both
  live in the composer send split menu, not in the header. Process stop keeps
  them too, with their files (decision 75): the CLI backlog dies with the process,
  but the prompts wait as below. When Claude's
  process ends by itself (exit or error), its waiting prompts, paused ones too,
  are kept and wait until the user sends something or resumes one; the queue
  notice says so (decision 64). With a failed row among them it asks to retry or
  cancel that one.
- While a process is being stopped nothing is sent (decision 87). The drain is held
  until the stop's answer is in; after that the session's `stopping` flag keeps it
  closed. A turn that ends inside the two seconds of the stop therefore cannot start
  the next prompt in the closing process; the rows wait as above.
- Queue groups are ordered queued/runnable → failed → paused. Failed rows are
  stable and cannot be reordered, have no drag grip or reorder drop target, and
  have no pause/steer; they keep edit, retry and cancel under the failed group
  reveal (decision 71).
  Paused rows never auto-run; resume moves one to the queued bottom above failed.
  Retry moves a failed row to the front of the queued group, so it runs next. With a
  failed row the queue head reads "waits for the failed prompt".
  **Edit** on a queued or failed row takes its text and files back into the composer (decision 71); a
  half-typed prompt in the composer (or files without text) is first saved as a
  paused item at the end of the queue (decision 61). Editing a paused or sending
  row is not offered.
  At rest every secondary action is hidden. The whole group area (including the
  4px row gaps) is an invisible hover/focus region that reveals that group’s
  grip, pause/resume, steer, edit, cancel and retry as applicable; steer precedes
  pause and uses the accent. The expanded body shows the configured visible-row
  count and then scrolls. The queue circle is the total item count; “N queued”
  counts only runnable queued-status rows, with paused separate. When
  failed/sending rows exist the total can exceed queued + paused, and those rows
  are never counted as queued.
- An aborted result reports `total_cost_usd: 0`. The UI and the server both
  keep the best non-zero cumulative cost, so the header does not fall to
  `$0.000` after an interrupt.

**Persistence.** Composer drafts and queues are saved per session in
`localStorage`:

- `skein.draft.v1.<session>` holds the prompt text; the draft composer uses
  `skein.draft.v1.__new__`.
- `skein.queues.v1.<session>` holds queued items with id, text, createdAt,
  state, error and attachment ids.

On reload the draft and queue are restored, and optimistic queued transcript
rows are re-added. A reload while a prompt is being sent cannot tell whether the
server took it, so the row comes back as **failed** with the note "May have been
sent before the reload · check the transcript before you retry" (decision 93). It
is not sent again by itself: the queue waits until the user retries or cancels it.
Any other failed item keeps its error. Restoring does not send anything: a restored queue
waits for the next result or a queue action (with a failed row in it, a result alone
does not start it), and opening the session does not
drain it. On a session on disk or stopped, the rows stay when it is selected; a
resume, retry or steer starts the process through the same consent-gated send
as the composer and runs the row. Cancel and edit never start a process; an
edited row returns to the composer and starts it when sent. A process that ends
by itself, or is stopped from the palette, keeps its waiting rows (decisions 64
and 75); only stop all drops them.
Storybook and mock fixture modes
(`?storybook=1`, `?mock=1`) never read or write these keys.

Caveats:

- The UI's "queued" is a local state, not a provider ack. See `notes/QUEUE-NOTES.md`
  for the CLI wire behavior and why v1 deliberately holds one prompt at a time.
- A prompt dropped by **stop all** is gone; there is no undo. Process stop keeps them (decision 75).
- The queue is per session and drains even when another session is selected.
- Attachment ids survive a page reload with the queue and, since W2.19, a server
  restart, because the server keeps the files (see "Lasting store and cleanup").
  An id whose file was swept or deleted is rejected by the send route with `400`.

`notes/QUEUE-IMPLEMENTATION.md` has the store/UI map and the checks run for this
change.

### Effort

Effort is offered as `default`/blank, `low`, `medium`, `high`, `xhigh` and
`max`, next to the model in the draft settings row and in the live-session
composer action row. Blank means no `--effort` flag; the CLI/user default decides.

- **New session:** the draft value is sent in the create body and becomes
  `--effort <level>` on the spawned process. No other spawn flag changes.
- **Running session:** the composer action row reads the **applied** model and
  effort with `get_settings` (`applied.effort`, `applied.model`, plus the
  `ultracode` keys) and displays that, not the level the app asked for. Model
  caps and org policy can downgrade it; a returned value outside the five levels
  is shown as `<value> (applied)` rather than rewritten.
- **Changing it:** the composer's effort rail POSTs the level and waits for the
  returned `applied` object before updating. `null` clears the process-level
  setting. On a refusal, timeout or malformed response the old applied value
  stays and a compact `effort error` marker appears in the action row. While a
  save is in flight the rail disables and reads `checking…`; `e33e899` includes
  `settings.saving` in the pending state.
- **Before the first message:** a session that is on disk, stopped or failed
  has no process. The rail then works as in a draft: it shows blank or the
  level just chosen, keeps that choice in memory as the session's start
  setting, and sends it as `effort` with the message that starts the process.
  An untouched rail sends nothing. Once the new process's applied settings are
  read, the start setting is dropped and the rail shows the applied value.
  Turn footers keep showing the applied value of the last process.
- **Remembered choice (decisions 73 and 74, W2.26):** a session without a running
  process starts its next process with, in this order: the model and effort chosen
  for it; else what its last process applied in this run of Skein; else the model
  and effort of the last answer in its transcript (Claude Code writes `effort` on
  each assistant entry); else the CLI default. The field shows that value before
  sending, and it can be changed. The effort reset is guarded while an effort is
  remembered. The 1M variant is not in the transcript and is not remembered.
  Verified live with Haiku on 2026-12-18.
- Both directions use the stdin control channel:
  `get_settings` and `apply_flag_settings {settings:{effortLevel}}`. Control
  responses are consumed by the process adapter and never enter the transcript,
  the local user echo or the SSE event stream. A control request times out after
  10s and is rejected on process exit.

The endpoints are deliberately small: `GET /api/sessions/:id/settings` returns
`{applied}` and `POST /api/sessions/:id/settings` accepts `{effort}` and returns
the applied object. Both return `409` when the id has no live process;
an unsupported level is `400`. `notes/MODEL-EFFORT-NOTES.md` has the CLI probe data
and `notes/EFFORT-IMPLEMENTATION.md` maps the code and checks.

### Settings (direction E)

Choice **E** is implemented: a fixed 660px dialog with a section rail
(General / New sessions / Dictation / About), an always-present content scrollbar and a
`scrollbar-gutter`. The topbar **settings** button or `Mod+,` (`⌘,` on macOS,
`Ctrl+,` elsewhere) opens it. `Esc`, cancel or a scrim click discards; **reset**
returns the form to defaults; **save** persists.

- New sessions: the default working directory and the three selectors (model,
  effort, permission mode) as one group; the "Permissions" page is gone and its
  notes moved here (decision 70). Model alias suggestions and full ids are allowed.
- General: **send with** (`Ctrl/Cmd+Enter`, the default, or
  `Enter`). In the default mode plain Enter adds a newline; `Shift+Enter`
  always adds a newline. `Enter` mode makes a plain Enter send. The choice
  applies to the shared `Composer` in session and draft modes after **Save**.
- General → layout: **Transcript width** and **Composer width** are rem sliders.
  The transcript range is 40–90rem (default **58.75rem · 940px**); the composer
  range is 30–70rem (default **47.5rem · 760px**). Both step by 0.25rem and the
  readout shows rem plus the rounded px value. `App` writes `--transcript-width`
  and `--composer-width`; `.transcript` max-width and the composer dock/card
  width consume them with 940px/760px fallbacks, never wider than the pane.
  **Visible queued items** is a 2–8 integer slider (default **5**); `App` writes
  `--queue-visible-rows` and the expanded queue body caps at exactly that many
  30px rows plus 4px gaps before scrolling. Values apply after **Save**, persist
  in `skein.settings`, and **reset** restores the defaults. 50rem/800px and
  40rem/640px were verified to change the rendered width visibly and to survive
  a reload.
- About: local-only/loopback/security facts; no fake switches or filler.
- Defaults are stored under `skein.settings` in localStorage and applied when a
  new draft is opened: cwd, permission mode, model and effort. Existing sessions
  are unchanged. Blank cwd falls back to the last-used cwd/server default; blank
  model/effort keep the CLI defaults. Wide minimap, minimap scale, map mode and
  the two width values are also part of this object.
- The dialog is deliberately inert while a draft is already open: saving new
  defaults affects the next draft, not the one being edited. Shell width values
  still apply to the current shell after Save.

### Attachments

The composer accepts files from three entry points: the **attach** button
(hidden multi-select picker), a drag/drop on the composer, and **Ctrl+V** on the
prompt textarea only (paste in the session filter is untouched). Raster images
get an object-URL thumbnail; every other file gets a name/size chip. The picker
has no accept filter because generic files are allowed too.

- **Upload on add**, not at send. The browser POSTs raw `File` bytes to
  `POST /api/sessions/attachments` with the file MIME in `Content-Type` and the
  percent-encoded name in `X-Skein-Filename`. Nothing is base64-encoded in the
  renderer.
- **Limits:** 10 MB per image, 25 MB per generic file, 8 files and 40 MB total
  per message. Empty files and oversize files are rejected before upload with
  an inline error. Files are deduplicated by name + size + lastModified.
- Send is disabled while an upload is in flight and while a chip is in an error
  state; remove the failed chip before sending. A successful send clears the
  tray and revokes its object URLs. A failed send keeps both the text and the
  chips.
- Image previews are `<img>` tags only for `image/png`, `image/jpeg`,
  `image/gif` and `image/webp`. SVG, HTML and everything else is a generic
  chip, never an inline preview.

At send time the server resolves ids **before** the turn is written:

- Verified raster images become inline base64 blocks:
  `{type:"image", source:{type:"base64", media_type, data}}`. The decoded total
  is capped at **4 MB per message** (checked before base64; over that is a 413).
  The transport cap is 10 MB per image, so a 4–10 MB image uploads but fails at
  send with a clear message.
- Generic files stay on disk; the turn gets a text block
  `[Attached file: <name> at <absolute path>]` so the agent's `Read` tool can
  open it. There is no generic `file` content block on the CLI wire, and the app
  does not claim one exists.
- The user's text is the first block and is preserved exactly. Attachment blocks
  follow in the composer's order. An attachment-only turn is accepted by the
  server, and the composer sends one too (decision 83). Claude then decides itself
  what to do with the file: instructions in it may simply be followed.
- Unknown, non-string or foreign ids are rejected with `400` before a process is
  started or any stdin write happens. More than 8 ids is also `400`.

**Queue.** A prompt queued during a running turn carries its attachment ids in
`QueuedMessage.attachments`. The queue panel shows a small `N files` marker, and
`drainQueue` includes `attachments: [...]` in the eventual `/send` body. The
optimistic transcript row carries `skein_attachment_count` only, not the bytes.

**Lasting store and cleanup (W2.19).** The server keeps uploaded files in a lasting
root (`SKEIN_ATTACHMENTS_DIR`, else the app data folder), not in a temp folder per
run: `<root>/staging/<id>/` until a message is sent, then
`<root>/sessions/<session id>/<id>/`, plus `title.json` there when a first prompt of
files only named the session. A file is deleted when the user removes it
from the tray, discards the draft, cancels a waiting prompt or drops the queue, and
never while it is still named elsewhere or may have been sent. A file unused for
30 days is swept (decision 67). Drafts and unsent prompts keep their files across
a reload (record under `skein.unsent.v1.<scope>`). Details, and the remaining
limits, are in `notes/ATTACHMENTS-IMPLEMENTATION.md` ("Lasting store"). The draft
first prompt uses the same shared `Composer` and `tray.readyIds`; its `onSend`
calls `submitDraft` and accepts attachments.

**Root and transport recovery.** `AttachmentStore` creates the folder it writes
into (staging or the session's folder) before each write, so a replaced dev
transport or an external cleanup cannot produce a raw ENOENT. A closed store
returns a clear `LiveError` (`500`). The Vite plugin keeps one
live transport per server object in a `WeakMap`, closes the previous transport
once, and a closed transport answers `503`; middleware left over from an older
transport falls through to the current one. A live
`POST /api/sessions/attachments` with `README.md` returned 200 and the chip
rendered. `server/attachments.test.mjs` covers root recreation, the closed-store
refusal, an uncreatable root and empty/oversize bodies.

**Security.** The upload route is exempt from the JSON content-type rule because
its body is raw bytes, but it uses the same `assertLocalRequest` guard as every
other route: loopback `Host` only, same-origin `Origin`/`Sec-Fetch-Site` only.
Filenames are decoded, reduced to a basename, stripped of control/bidi
characters and hostile punctuation, and capped at 120 characters; only the
display name is kept. Storage paths are server-generated UUIDs and extensions
come from the sniffed/allowlisted type, never from the client name. Raster MIME
types are validated by magic bytes, so an SVG/HTML/text body declared
`image/png` is rejected; SVG/HTML are stored as generic files and are never
served back or inlined. Upload and delete responses are JSON with `nosniff` and
`Cross-Origin-Resource-Policy: same-origin`. Attachment bytes are never served
by the app. There is no per-run token yet; the guard keeps the endpoint
same-origin and loopback-only.

Attachments in the transcript are not rendered after reload in v1; the existing
loader keeps only text blocks. The live local echo is text-only too.

`notes/ATTACHMENTS-IMPLEMENTATION.md` has the store/UI map and the checks run for this
change.

### Dictation (Electron only)

Hold the **mic** button or `Ctrl+Space` in an attached session's composer or the
first-message draft to dictate; release inserts, `Esc` restores the
pre-dictation text. Partials replace the current selection live, and nothing
auto-sends. The feature is hidden in a browser because `window.skeinStt` only
exists in the Electron preload.

- The mic is icon-only: a fixed **24×24** button with a **14px** glyph and no
  text. Idle is flat. Recording is a red fill, border and glyph with a 4px
  corner dot and glow; loading/finalizing is amber with an amber dot; error is
  red with a static dot so it cannot read as recording. `prefers-reduced-motion`
  stops the dot pulse. `DictationControl` renders `MicButton`; the shared
  `Composer` mounts it in both draft and session modes, and the old text “mic”
  button is gone. At idle the control is the icon alone: the “hold to dictate ·
  Ctrl+Space” row is not rendered, and the instruction stays in the shared
  `Tooltip` and the `aria-label`. Live phases add the status row.
- Inference runs in a lazy `utilityProcess` with `sherpa-onnx-node` and the Kroko
  128-L English model; audio never leaves the machine and no cloud call is made.
- The model lives under `<userData>/models/stt/kroko-en-128/`
  (`encoder.onnx`, `decoder.onnx`, `joiner.onnx`, `tokens.txt`).
  `SKEIN_STT_MODEL` remains a development override. The first-use panel
  downloads the pinned archive (~55 MB) with Range resume and live progress,
  verifies the pinned SHA-256, extracts it, and can cancel; a missing model shows
  that panel instead of a dead mic. First launch migrates an existing PoC copy
  into `userData` atomically.
- `Ctrl+Space` suppresses the numeric session-picker HUD while dictating.
- The draft uses the same shared `Composer` in draft mode, so it gets the same
  control, first-use panel and local model bridge as the live composer.

`notes/STT-SPIKE-NOTES.md` has run steps, measured timings, limitations and the
production checklist.

### Command palette — Ctrl+K

**Ctrl+K** toggles a centered overlay above the normal shell, the session rail
and focus mode (z-index 100). The input is focused on open. **Esc**,
**Ctrl+K** or a backdrop click closes it; **↑/↓** move the active row, **Enter**
runs it, and clicking a row runs it too. Opening the palette while a draft is
open leaves the draft behind it; Escape closes only the palette, and the draft
is still there.

Command mode (the default):

| Command | Effect |
|---|---|
| new session | Opens the draft, or refocuses it if one is already open. Nothing is created. |
| close current session | Stops the current process if attached, then clears the selection. The session stays on disk and in the rail. |
| stop current session | Stops the process only; the selection and `?session=` stay. A stopped session reports “not attached — nothing to stop” instead of doing nothing silently. |
| copy current session id | Copies the full session id to the clipboard (with an `execCommand` fallback). |
| open mock gallery | Navigates to `?mock=1`. |

Commands that need a current session are hidden when nothing is selected.
Command mode shows no session rows. Session mode shows no commands.

Session mode is entered with `@sess <query>` or a bare `@<query>`; `@` alone
lists every session.

- Rows show the same status dot as the rail, title, project, cost and relative
  update time. The short id sits on the right.
- **Enter** calls the existing `selectSession(id)`, so the transcript load and
  `?session=<id>` URL sync are exactly the rail's; nothing is started.
- With an empty query, sessions use the rail's order: current repo first, then
  most recently updated. The rail's text filter is ignored. With a query, score
  wins and the rail order breaks ties.

Fuzzy matching lives in `src/commands/fuzzy.ts` as a pure function. Matching is
case-insensitive and ordered, so `fbr` matches `foo bar` and `sow` matches
`Say only these words: rows ok…`.

- A contiguous literal substring always outranks a scattered subsequence.
- Within the literal tier, a match at the start of a word (index 0, after a
  separator, or at a camelCase boundary) ranks above a mid-word match.
- Scattered matches earn points for consecutive runs and word-prefix starts,
  lose points for long gaps, and get an early-match bonus.
- Commands use the same scorer over their label plus a short keyword string.
  Sessions score over title, project, cwd, slug and id.

Accessibility uses a labelled modal dialog, a combobox input, a listbox with
`option` rows, `aria-activedescendant` for the active row and `aria-selected`
on every option. Tab stays in the input while the modal is open, the active row
is scrolled into view, and focus returns to the previously focused element when
the palette closes.

**Browser caveat.** The renderer handles Ctrl+K in the capture phase and
prevents the browser default when the event reaches the page. Chrome may claim
Ctrl+K for its address bar before the page sees it. The renderer behavior is
verified in Chromium via Playwright; Electron would need
`webContents.on('before-input-event')` for a guaranteed app-wide shortcut. That
main-process change is deferred, not required for the renderer test.

### Session hotkeys — hold Ctrl

Holding **Ctrl** turns the session rail into a numeric picker. Every visible row
gets a badge with its position (`1..N`), and a strip above the list shows the
typed prefix plus `press 1–… then release`. The strip renders `⌃` until a digit
is typed.

- Positions are the rail's current filtered and sorted order. Filtering the
  list renumbers the badges. `SessionSidebar` and `App` both call the exported
  `visibleSessions(sessions, filter)` helper in `src/sessions/rail-order.ts`, so hotkeys
  and the rendered rows cannot drift apart.
- Digits are **collected**, not acted on immediately. `1` highlights position 1
  while Ctrl stays held; `1` then `2` collects `12`. A prefix is kept only while
  it is an exact position or a prefix of one; otherwise it resets to empty. No
  leading zero and no session 0, but `0` is valid later: `10`, `20`, `101`.
- Releasing **Ctrl** opens the exact match. An empty or incomplete prefix does
  nothing.
- A non-digit key clears the prefix but leaves the overlay up. **Esc** cancels
  the overlay and ignores digits until Ctrl is released and pressed again.
- **Ctrl+↑ / Ctrl+↓** immediately selects the previous/next session in the same
  visible order and clears the prefix. Window blur and Ctrl release both reset
  the overlay.
- The command palette wins. While the palette is open no badges or strip appear
  and no digits are collected. The hotkeys still work while the composer or
  filter input is focused; normal typing is untouched and no Ctrl+letter
  shortcut is swallowed.
- At 1100px and below, pressing Ctrl also opens the closed rail overlay so the
  badges are visible.
- **Alt** (**Option** on macOS, shown as `⌥`) holds the crew picker instead:
  main and every agent get a number, and digits/arrows target the right rail.
  Releasing Alt commits the exact crew position and closes the HUD/peek, so the
  chord never needs Ctrl. The **Ctrl session picker above is unchanged**; Shift
  is no longer part of either chord. While Alt is held, Ctrl cannot start or
  revive the session picker: a Ctrl press that arrives before or during the Alt
  hold stays inert until Ctrl is released and pressed again afterwards. Pressing
  Alt while a Ctrl session pick is active cancels the session HUD and prefix and
  hands over to the crew picker; the following Ctrl release commits nothing.

**Browser caveat.** Ctrl+1–8 are browser tab shortcuts. The page calls
`preventDefault()` on digits and arrows, but a browser may switch tabs before
the renderer sees the key. Chromium delivered them in the Playwright pass, yet
normal browser mode is not guaranteed. Electron should intercept Ctrl+digits,
Ctrl+↑/↓ and Ctrl+K in `before-input-event`; that main-process work is deferred.

### Session header (final v08)

The live session header is one compact band. On the left it starts with a fixed
22×22 `SidebarToggle` for the session list, then the session title, then the
title-adjacent agent selector. On the right are five right-aligned metrics in
this exact order: **cost, tokens, turns, msgs, agents**, followed by the second
fixed 22×22 `SidebarToggle` for the crew pane. Both toggles are flat: a
transparent border and background at rest, including `aria-pressed=true`, where
only the icon/bar turn accent. The family-10 tint appears on hover and press
only. Model, applied effort, cwd and project are not header chrome. There is no
second line in any header (draft, session or subagent): the title's tooltip
carries title, status, session id, cwd and project (decision 57); the session rail
carries cwd/project too. Model and effort live in the composer action row
(§ Composer (v09)).

The band stays one row at desktop and wraps to two rows at 900px and below. On
that second row the stats group is right-flushed to the same right edge as the
identity row. With the 9px type floor the rendered band is **40px at 1440, 70px
at 800 and 68px at 480**; the five metrics remain one right-aligned row at all
three widths and no measured width produced horizontal overflow. The 22px
toggles keep their geometry at every width and in both open/closed states. The
left toggle stays first; at 480px the crew toggle moves from the end of the
stats row to the identity row's reserved right slot.

- **Tokens** are the sum of result-event usage (input + cache read + cache
  creation + output) across every result that carried usage. If no result has
  usage, the header falls back to `model.context.used`; unknown renders an em
  dash. The branch header uses `getTaskUsage(task)?.total_tokens`, then the task
  context meter, instead of inventing a session total.
- **No header ring or stop.** The header has no context ring and no stop split.
  The branch header keeps a plain per-task stop button and no second line; its
  model, effort, calls and duration are in the title's tooltip (decision 57),
  because a branch has no composer. Context
  usage is shown only in the composer: `ContextStatus`, an 18px ring that
  `useContextRing` moves between the compact bar and the action row. The composer
  also carries the stop turn / stop all menu.
- **Titlebar.** `AppTitlebar` is presentational. It shows the session list toggle
  only where no session header is on screen (home, opening and offline states). A
  draft and a loaded session keep that toggle in their header, so the session list
  is always reachable.
- **Agent selector.** `HeaderAgentSelect` lists main plus every crew task, marks
  the current one, supports arrow/Home/End/Escape, returns focus to the trigger,
  and flips or clamps a fixed 300px panel at the viewport edge. Its trigger is
  flat: transparent at rest, with the accent tint only on hover or while open.
  The panel is the same flat 10d style as the split menu — `#1b242e`, no border,
  no shadow, light rows.

The live session has no bottom footer or status bar, on main or branch. Turn
footers stay inside the transcript. `SessionFooter.tsx` was removed from the
live shell, the `?mock=1` gallery and storybook; there is no standalone footer
story.

The header has no context ring. The composer's `ContextStatus` popover is the only
context tooltip for the session.

### Floating shell

The session composer is an absolute overlay inside the main session pane, not a
flex sibling. The transcript keeps a fixed `padding-bottom: 50vh` behind it (450px at
a 900px viewport, 600px at 1200px), independent of queue or card height, so
folding, expanding or queueing never changes transcript geometry. The dock is
`left: 0`, `right: calc(minimap width + 16px)`, `bottom: 0`, z-index 28. Its tint
is flush with the pane bottom (0 gap) and stops 16px before the minimap and its
scrollbar; measured 16px to both at 1440, 800 and 480. The dock's bottom padding
is **7px**, matching the minimap's 7px, so the card border lands on the minimap
track border; the card bottom and track bottom were passing at 1000×700 and
aligned at 1440/800/480. The transcript reading
column is capped by `--transcript-width` (Settings → Transcript width; default
58.75rem/940px) and the dock/card by `--composer-width` (default 47.5rem/760px);
both have px fallbacks and never exceed the available pane. There is no bottom
session footer or status bar in the live shell.

### Transcript

The transcript is the same `buildModel` used by v0/v1, so Markdown, tool rows,
fork cards, focus mode and the crew rail are reused. Imported and live events
are merged by `uuid`; local user prompts are additionally deduped by text
because the disk log stores the same prompt under a different uuid.

One **ASSISTANT** divider is rendered per user-bounded AI turn, independent of
whether a turn footer exists. A user entry opens a new run; tools, tasks and
further assistant text between do not add another divider.

### Tool groups

A run of two or more consecutive `kind === 'tool'` entries in the same turn
becomes one `tool-group`. A single tool, a task card, text or a turn footer
breaks the run and stays a plain row. Groups **start collapsed**. The head shows
the call count, a short tool-type summary and failed/denied pills, and is a real
button with `aria-expanded`. While collapsed, every failed or denied call stays
visible in a pinned failure area and cannot be hidden by the disclosure. An open
group hides the pinned area and renders the unchanged tool rows in a 4px stack.

Sticky order is task 24–27, task-toggle 19–22, group 14–17, hand-back 10–13 and
tool 6–9. Every transcript header stays below the minimap legend (30) and the
1100px rail overlay (50); the minimap preview is 80. Measured with two groups of
3 and 2 calls: group head 38px, tool head 28px, direct tool rows 0, collapsed
group 40px.

The minimap maps an open group as one band per tool. A collapsed group maps one
band per visible pinned failure row; with no pinned failures it maps one
representative header band, so the call run never disappears. Turns-only
(`minimapMap='turns'`) suppresses bands, the hover preview, the preview tooltip
and the legend; click/drag/wheel still scroll.

### User messages

User entries use the 05 compact label gutter, mirrored right: a content column
plus a 72px gutter (58px at 900 and below), left-aligned prose and attachments,
and a 2px right rule spanning the prompt body and the attachment strip. The
gutter holds the unchanged **USER** label, any queue badge and the fold control.
Measured 644 + 72 = 728 at 1440, 633 + 58 = 700 at 800 and 323 + 58 = 390 at
480; none overflowed the document.

A user message longer than four rendered lines clamps to three lines. The
gutter gets an `expand` / `collapse` control (rendered uppercase) that stays
sticky at 8px from the scrollport top while the message is clamped. Measured:
a 12-line prompt was 70px collapsed / 374px full with 3 visible lines; a 4-line
prompt did not clamp.

### Task cards

A TaskCard kicker is one line of stats separated by middots: `agent`, status,
`depth`, subagent type, task id, tokens, calls, elapsed and `last <tool>` while
active; the old separate meta rows are gone. The task prompt is a disclosure
placed **before** the branch-transcript toggle. The hand-back is **last**, labelled
`hand-back` (or `background report` for a backgrounded agent), collapsed by default,
with its line count right-aligned before the chevron.

When a task is active, the live `task_progress.description` renders inline next
to the title. That text is the CLI heartbeat/progress line for the running task,
not a message and not a transcript entry. Measured: no separate progress row,
and the progress baseline sat on the title baseline (372.234 / 372.656 at 1440).
The fixture kicker read `AGENT · DONE · DEPTH 1 · Explore · task_sb · 34k
tok · 3 calls · 13.4s`.

### Tool rows

When a shell tool's header command is truncated (formatter cap or rendered
overflow), expanding the row shows a full `COMMAND` section before `RESULT`.
Short commands show only `RESULT`. The command body wraps (`pre-wrap`) and does
not overflow horizontally. Measured long Bash: header overflowed, both headings
present, `scrollWidth === clientWidth`; short Bash: only `RESULT`.

A running call shows a small animated spinner in a fixed 12px status slot before
the chevron; the spinner itself is 10px, the row exposes `aria-busy` and
`prefers-reduced-motion` stops the rotation. The header stays 28px when the
result state replaces the spinner.

### Buttons and split controls

The global `.btn` family is 10 flat: transparent secondary, solid accent
primary, transparent red danger and a 5px radius. Heights are unchanged at 25px,
or 20px for `.btn-small`. `main.tsx` imports `styles/index.css` once; that index imports one
list per lane from `styles/lanes/`. `components/buttons.css` is imported by `lanes/overlays.css`
(first part), and `lanes/overlays-last.css` loads `components/split-button.css` last. The
stylesheets under `components/ui/` load before `styles/index.css` through the glob in `main.tsx`.
Component files do not fork the family.

`SplitButton` keeps the 10g main+chevron shape: one primary fill across both
halves with a 1px divider. Its attached menu is the **10d** panel: fixed 300px,
flat grey `#1b242e`, no border and no shadow, light rows and a red danger row.
The menu flips above when there is no room below and clamps to 8px viewport
margins. Arrow/Home/End/Escape/Tab, outside click and focus return are wired.
`mainDisabled` dims only the main action to 0.36 while the chevron stays
available; fully disabled dims the control once.

The composer send uses this control. Its main half sends; its menu is stop turn
(keep queue) and stop all (drop queue). The old visible stop text buttons and
the header stop split are gone; the actions and their disabled reasons remain
in the menu and in the main button's title. The branch header's per-task stop is
a plain danger button, not a split.

`SidebarToggle` is the same flat family: a transparent border/background at rest
and while pressed, with the two-state accent icon/bar carrying the state and the
family-10 tint only on hover/press. `HeaderAgentSelect` uses the same flat
treatment for its trigger and the same 10d panel for its 300px menu.

### Type floor

Production app CSS and components use a **9px minimum**. The scan found **0**
declarations and **0** rendered text nodes below 9px at runtime. Mock-specific
CSS was raised to the same floor (67 declarations). The storybook chrome itself
still uses smaller reference labels; the floor statement covers the production
app and the mock gallery.

### Composer (v09)

The shared composer card is the v09 glass queue card
(`brand/composer-styles.html#v09`), used by the live session and the draft. In
session mode it is a 44px single-line bar at rest. Focus, click or a file drop
expands it; the textarea auto-sizes from 1 to 8 lines and then scrolls
internally. The card follows Settings → Composer width: the default
is 47.5rem (760px), and the card shrinks with the dock below that. Measured
cards: 760×44 at the default and at a 1000×700 live app (inside a 920px dock
with 80px side slack) and at the 1440/800 composer harness; 692×44 at an 800px
production story canvas and 384×44 at a 480px one (64px minimap).
The 480 composer harness expanded to 464×183 with two rows; at 1440/800 it was
760×186 with two rows. Compact stays 44px; expanded height follows content, not
a fixed shelf. A 50rem/800px and 40rem/640px setting were verified to change the
rendered card width.

When the prompt is longer than the compact bar, the bar shows its **tail**: a
leading ellipsis plus as many trailing code points as fit the measured host
width. Short prompts render unchanged; the text is never reversed, reordered or
cut from the end. The full prompt stays in the expanded textarea.

**Context indicator.** An 18×18 usage ring (`ContextStatus`) sits around the status
dot. One instance moves between the compact bar and the start of the expanded action
row; `useContextRing` positions it, so it is never mounted twice. Hover, focus or
click opens a portalled, fixed popover with status, used / window / percent,
session title, model, effort and a **compact** action. Tones are accent normal,
amber above 150k used, red at 95% or more, muted when unknown. Measured
272×183 at desktop and 252×183 at 480. `compact` inserts `/compact` into the
composer (unless a caller supplies `onCompact`) and never auto-sends.

The queue lives **inside** the card. Its header is a collapsible row: chevron,
`queue`, count, summary and `held locally`. Rows are 30px. Each row renders the
full prompt text; CSS ellipsis and flex truncation fit it to the available width
— to the row end at rest, and to the revealed actions on hover/focus. Measured
at a 760px card: row 734×30 with the text 660px at rest and 563px with actions;
at 480: row 458×30 with the text 384px / 287px. Hovering the queue reveals grip,
steer, edit and cancel for every pending row at once, not per row; keyboard
focus still reveals them. Each group (runnable, failed, paused) has its own
whole-group reveal, see "Queued prompts". A failed row shows `edit`, `retry` and `cancel` (decision 71). Grip drag reorders live in
place: the row moves under the pointer, with no blue insertion line. Internal
drags carry `application/x-skein-queue`; the attachment tray ignores that type,
so a queue reorder never raises “folders are not supported”. A real folder drop
still does. Arrow Up/Down/Home/End reorder from the keyboard. **Steer** moves a
pending row to the front; it is a local move-to-front, not a mid-turn provider
write, so the row still runs after the current result. **Edit** removes the row
and puts its text back in the composer. **Cancel** removes it. The list caps at
104px, so more than three 30px rows scroll inside the card. There is no separate
queue shelf above the card.

The session action row is, left to right: context ring, attach icon, the compact
model / effort / permission group (`SessionSettingsGroup`, decision 68), a spacer,
the icon-only 24×24 dictation mic and the send split. There is no separator line above the row (`border-top: 0`), no
colored-dot legend, no “enter sends…” hint and no separate status row. The send
main is the 10g split; the chevron opens the 10d panel described above. Measured
action rows: 690×32 at 1440, 666×32 at 800 and 364×109 at 480 (the narrow row
wraps to two lines).

The draft at `/` uses the same card, expanded on mount. Its send is the shared send
split, and the cwd gate blocks it until a working directory is set. The send shortcut
is the same as in a session. The prompt uses the shared autosize (8 lines, 19.375px
fallback) and persists under the draft scope `skein.draft.v1.__new__`. Create-time
settings stay above the card.

**Send shortcut.** `AppSettings.sendShortcut` is `ctrl-enter` (the default;
Cmd+Enter on macOS) or `enter`. In the default mode plain Enter adds a newline,
Ctrl/Cmd+Enter sends, and Shift+Enter always adds a newline. In `enter` mode a
plain Enter sends; Ctrl/Cmd+Enter still sends and Shift+Enter still adds a line.
The setting applies to the composer in a draft and in a session, lives
in Settings → General, and applies after **Save**.

The composer always belongs to the open draft or the selected session. The send main
is disabled with a reason title when it cannot send (no text and no file, upload in
flight, blocked attachment, starting or stopping); the split menu stays available
for the stop actions. While an effort change is in flight the rail disables and reads
`checking…`; `SessionView` passes `effortPending || settings.saving`, so a slow
save is visible (`e33e899`). On a live session the applied model and effort come
from `get_settings`; a stopped session shows the readout disabled with
`not live`, and the old applied value stays on a refusal or timeout.

### Final shell parity gaps

These are current, known limits — not deferred design decisions:

- The main-header stop split was removed by request. That removes the visible
  header process-kill control; stop turn (keep queue) and stop all (drop queue)
  remain in the composer, and process stop is still reachable from the command
  palette's stop/close commands.
- The composer's `compact` action inserts `/compact`; it never sends it.
- Queue **steer** is still a local move-to-front. It is not a mid-turn provider
  write.
- Real project MCP server execution remains unexercised. The gate is covered by
  node tests, fixtures and a stub CLI only.
- The gallery's agent selector and crew rail open the real subagent pane; the gallery
  has no separate focus overlay.
- The queue list is capped at 104px; more than three 30px rows scroll.
- Attachment ids survive a page reload and a server restart with the queue (W2.19);
  an id whose file is gone is rejected at send.

### Project MCP consent

`claude -p` skips the interactive project-MCP trust prompt, so the app is the
gate. `server/mcp-consent.mjs` reads only `<cwd>/.mcp.json` and never starts a
server. It returns a sanitized server list, a SHA-256 of the raw bytes and a
BOM-tolerant parse (the hash still covers the BOM); env values, header values,
URL userinfo/secret query parameters and secret-looking args are redacted.

Create is gated, and so is a send that would start or resume a stopped or
on-disk session. With project servers (or an unreadable/invalid file)
and no consent the API returns `428` / `mcp_consent_required`; a changed file
returns `409` / `mcp_consent_changed`; a selected name that is not defined is
`400`. Zero selected launches with `--strict-mcp-config` only. A selected subset
(or all) writes the raw definitions to a private temp config and launches with
`--strict-mcp-config --mcp-config <file>`. Any strict launch skips user and
local config-file servers for that session; the sheet says so.

Approvals are stored in `localStorage` under `skein.mcpConsent.v1`, keyed by a
stable project key and file hash, and re-prompt when the hash changes. “Start
without” is deliberately not persisted, so it prompts again next time. The
renderer opens the sheet before create and before a send that would start or
resume a session; opening a session never opens it. A stale answer (`428`/`409`
with a fresh inspection) re-opens the sheet once and retries once, for create
and send alike. Cancel makes no POST and leaves the draft, or the selected
transcript and the typed prompt, in place.

`GET /api/sessions/mcp-consent?cwd=...` returns the inspection. Create and send
bodies accept `mcpConsent`. `notes/UI-V08-NOTES.md` has the test/E2E map and
the known gaps.

### Layout

At 1100px and below the session rail becomes an overlay opened by the header's
left rail toggle (or the titlebar toggle when no session header is mounted). At
900px and below the crew rail moves above the transcript. Tested at 1360, 1000
and 800px with no horizontal overflow; with the 9px type floor the header was
measured at 40px (1440), 70px (800) and 68px (480), where the five stats wrap to
their own right-flushed row with no horizontal overflow.

## Electron shell (v3)

`electron/main.mjs` is the whole desktop layer:

- On `ready`, it starts `createSkeinServer({ port: 29417, staticDir: dist })` from
  `server/standalone.mjs` through `startDesktopServer` (`electron/server-port.mjs`).
  The server binds `127.0.0.1` only. The port is fixed because the saved browser
  data belongs to the origin; if it is taken, the run uses a free port (W2.20).
- The window is 1440×900 with a 480×400 minimum, `#0b1015` background,
  `autoHideMenuBar`, and no application menu. `nodeIntegration` is off,
  `contextIsolation` is on, `sandbox` is on, and there is no preload.
- The window is shown on `ready-to-show`. DevTools opens only when
  `SKEIN_DEVTOOLS=1`.
- `window.open` is denied; http(s) targets open in the system browser.
  Navigation away from the local origin is blocked the same way.
- A single-instance lock brings the existing window forward when a second copy
  is launched.
- If the server cannot start or `dist/index.html` is missing, a native error
  dialog shows the message and the app quits.

**Quit behavior.** Closing the window quits the app. `before-quit` intercepts
the first quit, awaits `server.close()` (which closes SSE clients, disposes the
registry and ends every `claude` child with the programs it started), and then quits. An 8-second force-exit
guard exists only so a wedged HTTP close cannot keep the app alive. The shell
does not leave `electron.exe`, `claude.exe` or the embedded server behind.

Scope is deliberately shell-only: no preload, contextBridge, IPC, installer,
code signing, auto-update, custom titlebar or packaging. Packaging and installers
are deferred to a later version.

## Shared shell and UI primitives

- **One shell for a draft and a session.** `ShellPane` chooses what the main pane shows
  from the store. A draft (`shell/useDraftSession.ts`) and an open session are both
  rendered by `SessionView` from data props; the draft's status and facts are built
  in `shell/shown-session.ts` and shown in the title's tooltip (no second line).
- **One context ring.** `ContextStatus` is the only context indicator, and
  `composer/useContextRing.ts` positions it between the compact bar and the action row.
- **One empty state.** `components/ui/EmptyState.tsx` renders the illustration, label,
  title, note and steps. The draft uses the `default` density; the crew rail and the
  session list use `compact`. `shell/empty-content.tsx` holds the texts of a draft, of a
  live session without messages and of the two other empty panes.
- **Status words and dots.** `src/status.ts` holds the words, tones and dot looks;
  `components/ui/StatusDot` draws the dot.
- **Primitives.** `components/ui/` holds `Modal`, `DisclosureHead`, `Chevron`, `icons`,
  `EmptyState`, `RangeField`, `Segmented`, `PickerHud`, `StatusDot`, `EffortControl` and
  `SessionSettingsGroup`. The last one is the model, effort and permission-mode group (decision 68);
  it is a domain component and its place is an open job in `TODO.md`. `src/ui/` holds the
  hooks and helpers they share, among them `usePopover`, `usePopoverHover`,
  `useRovingList`, `useOutsidePress`, `useTooltipHost`, `useStickToBottom`,
  `useHoldPicker`, `usePeekablePane`, `useAnchoredDisclosure` and
  `overlay-registry`. Window-level keys go through `src/hotkeys.ts`.
- **Offline and reconnect.** `src/sessions/connection.ts` owns the page's event stream.
  While the server does not answer, it tries again every 3 seconds; a server that accepts
  the connection but does not answer within 5 seconds counts as gone. `Try again` retries
  at once. After a reconnect, `src/sessions/missed-events.ts` reads the session again and
  adds what the stream missed. The titlebar shows `session api unavailable`
  (`shell/connection-label.ts`). In a draft the offline message appears above the composer
  and the typed text stays; an open conversation stays readable, and only the titlebar
  shows the state. `shell/useOfflineNotice.ts` turns the connection state into the notice.

## Mock UI gallery

Open <http://localhost:5173/?mock=1>, or click the small **mock** link in the
session rail footer. The route replaces the session shell instead of mounting
`useSessionsConnection`; it never reads a session, opens a process or calls the
API. The normal shell is still at `/`. The Ctrl+K palette is only mounted on the
live shell, so it is absent from this route.

The gallery mounts the production shell over seeded stores: the same `AppTitlebar`,
`SessionSidebar`, `CrewRail`, `SessionView` and composer as the app. Only data is
seeded (`src/fixture-kit`). Send and stop are stubbed, and the network guard refuses
every request that is not on its allow-list. The gallery's own scenario rail can be
hidden with the header's left toggle, matching the app's rail affordance.

The gallery shares the production **9px** type floor; the mock-specific CSS was
raised to 9px (67 declarations). The flat rail toggle, flat agent trigger/10d
menu and icon-only mic are the production controls. The draft scenario mounts the
real draft state: the same shell as `/`, seeded with a draft, in two views (`parity`
and `server gone`).

The storybook SessionView story renders the production `SessionView`; neither
the gallery nor storybook mounts `SessionFooter`; that component was removed.
The gallery runs the real agent selector and crew rail, so picking a subagent opens
the real subagent pane.

The gallery is a scenario list plus the scenario canvas; session scenarios keep
the real crew rail inside the canvas. A header exposes the scenario views and
reset/advance controls. The URL carries the scenario and view
(`?mock=1&scenario=<id>&view=<id>`). **17 scenarios** are registered in
`MOCK_SCENARIOS` (`src/fixture-kit/scenarios/index.ts`).

| Scenario (`id`) | Title | Views |
|---|---|---|
| `running` | Running subagent | `running`, `completed` |
| `completed` | Completed subagent | `completed` |
| `two-agents` | Two subagents | `two` |
| `background` | Background agent | `ack`, `notification` |
| `depth-2` | Depth 2 nested agent | `nested` |
| `session-states` | Session shell states | `rows`, `empty`, `no-results`, `offline` |
| `draft` | New session draft | `parity`, `offline` (labelled `server gone`) |
| `first-turn` | First-turn lift | `motion` |
| `crew-two-subagents` | Study: crew with two subagent sessions | `split` |
| `compaction` | Compaction | `requested`, `working`, `done`, `failed`, `auto`, `missing`, `reload` |
| `queue-playground` | Queue playground | `local` |
| `thinking-playground` | Thinking playground | `expanded`, `mixed`, `sticky`, `release`, `empty` |
| `attachment-playground` | Attachment playground | `local` |
| `tooltip-playground` | Tooltips | `local` |
| `minimap-turn-edges` | Minimap turn-label edges | `edges` |
| `minimap-combined` | Minimap combined treatments | `combined` |
| `replay` | Replay — recorded captures (study) | `captures` |

### Architecture

- `src/fixture-kit/scenarios/` — the scenario data: events, views and labels for each
  gallery scenario. `index.ts` holds `MOCK_SCENARIOS` and `MOCK_GROUPS`.
- `src/fixture-kit/` — seeds the real stores (`scenario.ts`, `store/`), installs the
  storage backend before the app loads (`fixture-page.ts`), and holds the network guard
  (`network-guard.ts`). `events.ts` has the event builders the scenarios use.
- `src/mock/MockGallery.tsx` — route shell, scenario and view state and the canvas,
  which is picked from the scenario's `kind`. `gallery-location.ts` reads and writes
  `scenario` and `view` in the URL. `MockRail.tsx` lists the scenarios by group.
  `MockHead.tsx` and `MockControls.tsx` are the gallery's own buttons; they act on the
  stores through `useMockRun.ts`.
- `src/mock/MockShell.tsx` — the session rail and titlebar around a scenario, built from
  the production `AppTitlebar` and `SessionSidebar`.
- `src/mock/MockCrewTwo.tsx` — the crew with two subagent sessions, labelled as a study.
- `src/mock/MockThinking.tsx`, `MockComposerPlaygrounds.tsx`, `MockTooltip.tsx`, and
  `MockInert.tsx`, which captures the composer's attach, paste and drop entry points so
  a mock composer cannot upload a file.
- `src/mock/replay/` — the replay study (transport, focus mode, store and captures),
  mounted as the `replay` scenario.
- `src/mock/mock.css` and `mock-crew.css` — namespaced `.mock-*` styles.
- `src/main.tsx` — `?mock=1` selects the gallery; otherwise the normal app.

No npm dependencies, Electron files, server files or API routes were added.

### Adding a scenario

1. In `src/fixture-kit/scenarios/`, add a file that exports a `MockScenario` with an
   `id`, a `group`, a `kind`, a `title`, a `blurb` and `views`. Each view has an `id`, a
   label, a hint and its cumulative events. The builders are in `src/fixture-kit/events.ts`.
2. Add it to `MOCK_SCENARIOS` in `scenarios/index.ts`, in the order the rail shows.
3. Set `kind` to one of the kinds in `types.ts`: `session` for a session, or the kind of
   the playground or study it is. The optional fields are in the same file: `advanceLabel`,
   `openFirstTask`, `openToolGroups` and `turnModeSwitch`. A new kind needs a case in
   `MockGallery.tsx`.
4. Reuse an existing `group` (`subagents`, `session shell`, `components`), or extend
   `MockGroup` and `MOCK_GROUPS` for a new section.

### Verification

`npm run build` passes. The final shell-parity pass ran its checks against
<http://127.0.0.1:4173/?mock=1> with **0** console errors, **0** page errors,
**0** `/api/` requests, **0** POSTs and **0** horizontal-overflow pages. The
checks covered the production five-stat header and both 22×22 toggles, the
absence of a main-header ring/stop, the composer context ring/popover, the
floating composer over the 50vh reserve, 30px queue rows with queue-level hover
actions and in-place reorder, and the tail preview.

The follow-up pass ran its scenario/view checks after the type-floor, flat
control and icon-mic changes: **0** overflow, **0** console/page errors, **0**
`/api/` requests, **0** POSTs. It covered the flat rail toggle and agent
trigger/menu, the draft's disabled 24×24 mic, 30px full-text queue rows, the 9px
floor, and all 19 registered scenarios.

The one-interface slice rechecked the mock draft at 1440/800/480: card
**760×122 / 760×122 / 464×141** with the seeded prompt and chips; action rows
**734 / 734 / 442×32**; disabled 24×24 mic; no overflow; local notices only, 0
console errors and 0 `/api` requests.

An earlier Playwright pass at 1440×900 and 800×900 visited all 17 scenarios that
existed at the time (before the message-block scenario). It also had
0 console/page errors, 0 failed requests, 0 `/api/` requests, 0 POSTs and 0
horizontal overflow, and covered the attachment rule, minimap geometry, the
k-only rings, effort rail, draft controls and the concept image. That pass
predates the shell parity and remains historical.

## Storybook

`?storybook=1` is the component reference surface. Its stories are in four
levels: foundations, controls, composites and views. Each story file registers its own
stories and coverage rows (`src/storybook/stories/index.ts` collects them with a glob), so the
sidebar is the count and no number is kept here. The file
`stories/coverage-parts.tsx` gives a `COVERAGE` row to each logic, hook and stylesheet
file under `components/`, each covered through the component that uses it. The
`SessionView` story (`#/views/session-view`) renders the production `SessionView` with
the floating v09 composer in **main, branch and loading** variants. The `Draft session`
story (`#/views/draft-view`) renders the same shell in the draft state. The old
standalone `SessionFooter` story is gone with the component.

The Forms story (`#/foundations/forms`) is the production form vocabulary on one
page: nine text/search/select/textarea inputs, three native ranges (minimap,
transcript width, composer width), the real `HeaderAgentSelect` dropdown, a
native checkbox, the Send with segmented group, the composer textarea,
attachment chips, a disabled input and an `aria-invalid` error field. Every
value is local; it makes no `/api` or external request.

The parity additions are `AppTitlebar`, `SidebarToggle`, `SessionLoader`,
`HeaderAgentSelect` (the real dropdown), `ContextStatus`, `DictationControl` and
`McpConsent`. The Buttons foundation uses the production `.btn` family, the 10g
split, the 10d flat grey menu (300px, `#1b242e`, no border, no shadow), the real
dropdown and the 22px rail toggles; its notes and measurements describe the flat
trigger/toggles. `MicButton` is a **parent** `COVERAGE` row covered by
`DictationControl` and the shared Composer action rows in draft and session
modes — it has no standalone story.
`DictationControl` now has **idle, recording, loading, error and first-use**
variants. Platform-aware stories (`Composer`, `ComposerDock`,
`DictationControl`) carry a web/app surface toggle: app mode renders the
Electron-only dictation control with a local fake `Dictation`, web mode hides it.
No bridge or network call is made.

The production app and mock gallery use a 9px type floor; the storybook chrome
itself still uses smaller reference labels.

### Brand studies

Three standalone studies are in [`brand/`](../brand/); none is mounted in the app.

- [`brand/button-styles.html#v10`](../brand/button-styles.html#v10) now includes
  the 24px icon-only mic states (idle, red recording dot, amber finalizing dot,
  disabled), a 30px family-size comparison and a live local mic toggle. The
  finalizing state uses the amber corner dot to match the app; toggling records
  only in the page, never the microphone.
- [`brand/metric-icons.html`](../brand/metric-icons.html) is a new study of four
  metric-icon families in the session header — 01 monoline technical, 02 filled
  geometric, 03 mono glyph and 04 tick/dot — in 12×12 slots, with a 48px desktop
  header and a 76px two-row header at 480. The recommendation is **01 monoline
  technical**.
- [`brand/bash-mode.html`](../brand/bash-mode.html) presents six bash-mode
  composer signals: 01 baseline (no signal), 02 status dot, 03 left rail, 04
  prefix block, 05 command strip and 06 full-card tint. The recommendation is
  **04 prefix block** — a structural terminal slot at the start of the prompt
  row plus a mode line, rather than a colour-only cue.

`brand/prototypes.js` lists **30 prototypes** after the metric-icons addition.

## Disk import

`~/.claude/projects/<slug>/<session-id>.jsonl` is a mixed log. Top-level `user`
and `assistant` entries are the transcript; the importer skips internal types
(`attachment`, `api-request*`, `session-owner`, `queue-operation`, `tools-used`,
`last-prompt`, `cost-state`, `custom-title`, `agent-name`, `data-flow-records`,
`file-history-*`, `derived-from`, `mode`, `atis-latch` and unknown types).

Main messages get `parent_tool_use_id: null`. Subagents live in
`<session-id>/subagents/agent-<agentId>.jsonl`. The importer joins
`agent-<id>.meta.json` `toolUseId` to the parent Task/Agent `tool_use` and
synthesizes:

- `system/task_started` with `task_id = agentId`, `tool_use_id`, description,
  subagent type, spawn depth, the child's first user text as prompt,
  `is_backgrounded` from `requestShape`, and `task_type: "local_agent"`;
- `system/task_notification` with `status: "completed"`,
  `summary_is_report: true`, and the child's last assistant text as summary.
  Usage comes from the parent hand-back's `<usage>` block when present;
- child messages with `parent_tool_use_id = meta.toolUseId` and their original
  timestamps.

All events are sorted by timestamp, and one final `result` is synthesized with
`total_cost_usd` from `cost-state`. `t` is milliseconds from the first imported
event. Import is capped at 20,000 events (the most recent are kept) and the UI
shows a truncation banner with the dropped count.

## Server

| File | Role |
|---|---|
| `server/session-index.mjs` | Scans project folders, caches metadata by mtime/size, reads head/tail only, counts subagent meta files. |
| `server/session-loader.mjs` | Reconstructs replay-shaped events from the main log and subagent files; synthesizes lifecycle events and the result. |
| `server/session-registry.mjs` | `Map<id, LiveSession>` plus create/send/interrupt/stop (send starts or resumes the process through an internal, deduplicated attach that receives the start effort), applied effort reads/writes, state revisions, cost base, index refresh, history merge. Send accepts resolved content blocks. The MCP launch plan is resolved before a record or process exists, so a 428/409 leaves no half-created session. |
| `server/sessions-http.mjs` | Shared HTTP/SSE transport for `/api/sessions`: request parsing, upload/delete routes, settings routes, MCP inspection, create/send consent bodies (send forwards a start `effort`), content resolution, one global event stream, 15s keep-alive, client cleanup, registry + attachment-store disposal. A closed transport returns `503`; a stale middleware layer falls through to the current one. Used by Vite and the standalone server. |
| `server/sessions-plugin.mjs` | Thin Vite adapter: one live transport per server object in a `WeakMap`, closes the previous transport once on re-mount and with the dev server. |
| `server/attachments.mjs` | Lasting attachment store (W2.19; files in `staging/` and `sessions/` under the attachments root, see `attachment-root.mjs`, `attachment-sweep.mjs`, `attachment-files.mjs`): creates its folder before each write, returns clear `LiveError`s instead of raw ENOENT, raw-body caps, magic-byte image validation, filename sanitization, inline image blocks vs. generic path notes, cleanup. `attachment-title.mjs` writes and reads the title of a files-only first prompt (`title.json`). |
| `server/attachments.test.mjs` | Attachment-store tests: missing-root recreation, closed-store refusal, uncreatable root and empty/oversize bodies (no HTTP/CLI). |
| `server/mcp-consent.mjs` | Read-only `<cwd>/.mcp.json` inspection: sanitized server list, SHA-256 of raw bytes, BOM-tolerant parse, secret redaction, and the private temp config + `--strict-mcp-config` launch plan. Never starts a server. |
| `server/local-guard.mjs` | Shared loopback Host / same-origin guard used by every API route, including raw uploads. |
| `server/standalone.mjs` | Standalone loopback server for `dist` plus the session API; SPA fallback, MIME types, path-traversal guard, no-store HTML/API. Exports `createSkeinServer()`. |
| `electron/main.mjs` | Electron main process: embedded standalone server, one BrowserWindow, single-instance lock, navigation policy and graceful shutdown. |
| `server/end-process.mjs` | How a process Skein started is ended when it does not end by itself: `endProcess` (without blocking, after the stop's grace period) and `endProcessNow` (finished on return, for a server that is about to exit). See "Ending a process" below. |
| `server/last-mode.mjs` | The permission mode of the last prompt of a transcript, read from the end of the file backwards. Used by the session index so a resumed session starts in that mode (decision 88). |
| `server/live-session.mjs` | Child-process wrapper, extended with `resumeSessionId`, a `requesting` flag, `get_settings`/`apply_flag_settings` control requests and an `mcpArgs` array appended to the spawn. Control responses never enter the event buffer. No Vite imports. |
| `src/sessions/` | Session store and transport, split in W2.10 from the former single `src/sessions.ts`: Zustand store (`store.ts`), SSE client (`connection.ts`), imported/live merge (`messages.ts`), command calls (`send.ts`), applied per-session settings (`session-settings.ts`), queue actions and persistence (`queue-actions.ts`, `queue-storage.ts`), rail order (`rail-order.ts`), draft state (`draft.ts`) and the MCP consent sheet, approvals and gates (`mcp-consent.ts`). |
| `src/commands/fuzzy.ts` | Pure ordered fuzzy scorer used by palette commands and session search. |
| `src/components/SessionSidebar.tsx` | Session rail, filter, dots, relative times, draft row and new-session trigger. |
| `src/components/AppTitlebar.tsx` | Presentational app titlebar: brand, session count, settings and connection; optional rail toggle, shown only where no session header is on screen (home, opening, offline). |
| `src/components/SessionView.tsx` | Final v08 header (five right-aligned stats, flat 22px rail/crew toggles and a per-task stop on a branch), shared transcript, crew rail and floating v09 composer dock; no session footer. |
| `src/components/CommandPalette.tsx` | Ctrl+K overlay, command/session modes, keyboard navigation, ARIA listbox; owns the remaining process stop/close commands. |
| `src/components/shell/ShellPane.tsx` | Picks the main pane from the store: a draft (`shell/useDraftSession.ts`), the open session, the offline screen, the opening state or home. A draft and its session are one `SessionView`, keyed by `instanceKey`. |
| `src/components/shell/AppStates.tsx` | Home, opening and offline states as components with data props. The offline block (message and `Try again`) is also shown above the composer of a draft. |
| `src/status.ts` | The status vocabulary: session and task words, tones and dot looks. Components take their words from here; `components/ui/StatusDot` draws the dot. |
| `src/components/Transcript.tsx` | Shared transcript renderer; stamps turns, starts tool groups collapsed, pins failed/denied rows, folds long user messages, adds one assistant divider per AI turn, renders TaskCard order, the full command section and the running-tool spinner slot. |
| `src/components/SessionMinimap.tsx` | Production message-block minimap; maps open/collapsed groups including pinned failures. In turns-only mode the bands and the legend are not mounted; the preview card stays. |
| `src/components/composer/useContextRing.ts` | Positions the one context ring over the visible layer's slot, so the ring is never re-parented. |
| `src/components/ContextStatus.tsx` | 18px composer usage ring around the status dot, compact/row variants and the portalled context popover with the `compact` action. |
| `src/components/SidebarToggle.tsx` | Flat fixed 22×22 two-state rail/crew icon button with `aria-pressed`; transparent border/background in every state, accent icon/bar for pressed. |
| `src/components/SessionLoader.tsx` | App-spool loading state: 32px inline SVG, 1.6s linear thread, paused under reduced motion. |
| `src/components/HeaderAgentSelect.tsx` | Title-adjacent main/crew selector with a flat trigger and a flat 300px 10d panel (`#1b242e`, no border, no shadow); focus, flip and clamp. |
| `src/components/MicButton.tsx` | 24×24 icon-only hold-to-talk mic with a 14px glyph; idle/recording/loading/finalizing/error phases, 4px corner dot and reduced-motion pause. Used by `DictationControl` inside the shared `Composer` in draft and session modes. |
| `src/components/SplitButton.tsx` | 10g main+chevron control with the attached 10d flat grey menu; used by the composer send. |
| `src/components/ComposerDock.tsx` | Floating overlay wrapper for the v09 card, tint layer and the store's queue. |
| `src/components/QueuePanel.tsx` | v09 queue inside the card: collapsible header, 30px full-prompt rows with CSS truncation, queue-level hover/focus grip/steer/edit/cancel, retry, live in-place drag and keyboard reorder. |
| `src/components/McpConsent.tsx` | App-level 05 project-MCP consent sheet; no network of its own. |
| `src/components/Composer.tsx` | Shared v09 glass card: session mode has the compact 44px bar, tail preview, expanded 1–8 line textarea, context ring/popover, queue header, model/effort, icon-only mic and send split; a draft opens it expanded. Both share prompt, attachments, action row, autosize, persistence and send shortcut. |
| `src/components/composer-autosize.ts` | Shared prompt sizing: 8-line cap with a 19.375px fallback; longer prompts scroll inside the card. |
| `src/components/SettingsModal.tsx` | Fixed 660px settings dialog: General/New sessions/Dictation/About rail, send shortcut, wide minimap, Transcript/Composer width rem sliders and minimap scale/map mode; reset/cancel/save. |
| `src/settings.ts` | `AppSettings` defaults under `skein.settings`, including `sendShortcut: 'ctrl-enter' | 'enter'`, the 58.75rem transcript / 47.5rem composer defaults and their 40–90 / 30–70 clamps. |
| `src/attachments.ts` | Browser upload/delete transport, raster allowlist, size limits, byte formatting and per-file validation. |

HTTP, same origin:

| Endpoint | Body | Response |
|---|---|---|
| `GET /api/sessions` | — | `{sessions, defaultCwd}` |
| `GET /api/sessions/:id` | — | `{session, events:[{t,event}], truncated, dropped, importedCount}` |
| `GET /api/sessions/mcp-consent` | query `cwd` | `{cwd, projectKey, filePath, hash, servers, error}` (`400` without a valid cwd) |
| `POST /api/sessions` | `{cwd, permissionMode, model?, effort?, mcpConsent?}` | `{session, state}` (`428`/`409` when project MCP needs consent) |
| `GET /api/sessions/:id/settings` | — | `{applied}` (`409` when not live) |
| `POST /api/sessions/:id/settings` | `{effort: "low"…"max" \| null}` | `{applied}` (`400`/`409`) |
| `POST /api/sessions/attachments` | raw file bytes; `Content-Type`, `X-Skein-Filename` | `{id, name, mime, size, kind}` (`200` after a missing-root recreate; `503` on a closed transport) |
| `DELETE /api/sessions/attachments/:id` | — | `{ok:true, id}` |
| `POST /api/sessions/:id/send` | `{text, attachments?: string[], mcpConsent?, effort?}` | `{ok:true, state}`; starts or resumes the process when none runs (`effort` applies only then); `428`/`409` if that start lacks consent |
| `POST /api/sessions/:id/interrupt` | — | `{ok:true, state}` |
| `POST /api/sessions/:id/stop` | — | `{ok:true, state}` |
| `GET /api/sessions/events` | — | SSE |

One SSE stream:

- `{kind:"hello", sessions:[state...], defaultCwd}` on connect
- `{kind:"event", sessionId, t, event}` while any session runs
- `{kind:"state", sessionId, state}` on status/busy changes
- `{kind:"index", sessions:[...]}` after create, exit and turn end

States carry a monotonic `revision`; command responses are snapshots, so the
client keeps the highest revision instead of letting a stale `starting` response
overwrite an `active` SSE update. A `: keep-alive` comment is sent every 15s.

Session ids are resolved through the index only. There is no path parameter and
no arbitrary file read. The API is mounted by the Vite dev server and by the
standalone/Electron server, both on loopback. There is no user login, but the
transport is **same-origin only**:

- the `Host` header must be `localhost`, `127.0.0.1` or `[::1]` (blocks DNS
  rebinding to loopback);
- an `Origin` header, when present, must equal the request's own origin, and
  `Sec-Fetch-Site` must be `same-origin` or `none` (blocks cross-site writes);
- JSON `POST` control bodies require `Content-Type: application/json`, so a
  `text/plain` form or `no-cors` body cannot be used for a blind write. The one
  exemption is `POST /api/sessions/attachments`, whose body is raw file bytes;
  it still passes the Host/Origin/Sec-Fetch-Site guard above.

A valid JSON request from another origin gets `403`; a non-JSON write gets
`415`. Do not expose the server with `--host` or bind it to `0.0.0.0`. If it is
ever moved off loopback, add a per-run bearer token as well.

The standalone server serves `app/dist`; `/api/sessions*` is handled by the
shared transport, `/api/*` otherwise returns JSON 404, and any other GET falls
back to `index.html`. Resolved paths must stay inside `dist`. HTML and API
responses use `Cache-Control: no-store`.

### Ending a process

`LiveSession.stop()` marks the session `stopping`, closes stdin and, after 2 seconds, calls
`endProcess` (`server/end-process.mjs`). `dispose()`, which runs for every live session when the
server or the desktop app closes, calls `endProcessNow` at once, before it closes stdin, so the
process cannot end by itself first. Both end the **whole process tree** (decision 94), because the
shells Claude runs its commands in, and what they started, went on after `child.kill()` (measured
with `claude.exe` on Windows, 2026-12-19; MCP servers did end). This also ends a program one might
want to keep, such as a dev server started by Claude.

- Windows only: `taskkill /PID <pid> /T /F`. On other systems only the one process is ended.
  If `taskkill` fails, the process alone is ended.
- `taskkill` finds the tree through parent ids, so the process must still run. A process that
  ended by itself within the two seconds of a stop, and left a program behind, can no longer be
  followed to it; that program goes on. This and the Windows-only limit are listed in `TODO.md`.
- A JSON body over 1 MB is read to the end and answered with `413`, so the client sees
  the answer and not a reset connection (decision 96). A send to a session whose CLI could not
  be started is answered `409` with the reason ("Could not start <binary>: …"). A process that is
  being stopped is listed as working, not active, while it stops.

### Stub CLI

Tests and the fixture page run `app/scripts/fixture-stub/stub.mjs` in place of `claude`;
`server/stub-cli.mjs` (`useStubCli`) makes a test's `spawn` of the CLI run it. Only calls that
carry `--input-format`, `--output-format` or `--version` are replaced; other programs stay real.
It answers every prompt with a canned reply and a result. Markers in the text of a user message
change that:

- `[stub:mode <mode>]` changes the stub's own permission mode, as the CLI does when a plan is
  accepted.
- `[stub:hold]` keeps the turn open: no answer and no result until an `interrupt` control request
  arrives or stdin closes. After stdin closed the stub still answers and ends the turn 400 ms
  later, and exits after the same time again. Only one turn is held at a time.
- `[stub:ignore-end]` makes the process stay alive when stdin closes, so the server has to end
  it. It exits by itself after 30 seconds, so a failed test leaves nothing behind.

Both of the last two can stand in one message. They give a test the order of a real stop (decision
91). The control requests it answers (`get_settings`, `set_model`, `set_permission_mode`,
`apply_flag_settings`, `interrupt`) are listed at the top of the file.

## Cost semantics

`result.total_cost_usd` is cumulative **for the current process**, not across
resumes. A resumed process starts its own counter. The app keeps
`baseCost` (the on-disk cost at attach time) and adds the live process total:
`displayed = baseCost + lastResultCost`. For a new session `baseCost` is 0, so
the first result is the displayed total.

The index refreshes after each turn end and prefers `cost-state.totalCostUSD`
when it exists. `cost-state` is written by the CLI at the end of a process; an
actively running process may not have one yet. The CLI overwrites the total with
the latest process counter, so a session resumed outside Skein may already have
lost earlier process costs before the app sees it. Skein adds the base it read at
attach, not history it never observed. If the dev server is restarted while a
process is still active, the child is killed and its last live result can be
lost; the on-disk `cost-state` is the fallback. This is a persistence gap, not a
billing statement.

## Checks — `npm run check`

Run from `app/`. `npm run check` (about 3 minutes) runs these steps in order, prints a PASS or FAIL
line for each and fails if any step fails:

1. typecheck (client): `tsc --noEmit`
2. eslint and the maintainability rules: `npm run lint`
3. unit tests: the same arguments as `npm test`
4. server type errors: `npm run check:server-types`
5. css ratchet: `npm run lint:css`
6. selectors in two stylesheets: `npm run check:selectors`
7. storybook coverage: `npm run check:coverage`
8. duplication: `npm run check:duplication`. `src`, `server`, `shared`, `electron`, `scripts` and all
   test files together each have a threshold in `scripts/baselines/jscpd.json`. It fails when the
   duplicated share of one of them is above its threshold.
9. size ratchet: `npm run check:size`, over the same folders and `tests`

Steps 2, 4, 5 and 9 count per file against `scripts/baselines/`: a listed file may not exceed its
count, any other file may have none. A baseline only goes down; each check's `--update` rewrites it
to the lower value and refuses while anything rose. A folder that the size or duplication check newly
covers is recorded once with `--seed <folder>`. The Playwright suite, `npm run test:ui`, is not a
step: the GitHub workflow runs it (see "Tests" below).

The pre-commit hook `.githooks/pre-commit` runs `npm run check` in the `app/` folder of the tree
being committed. It takes effect because
`core.hooksPath` points at the main checkout's `.githooks`.

## Tests

Run from `app/`. The rules for writing tests are in `AGENTS.md`, "Tests". The number of tests is
not kept here: see the run.

| Command | Runs | Where it runs |
|---|---|---|
| `npm test` | the unit tests, `*.test.mjs` under `server/`, `shared/`, `src/`, `scripts/` and `electron/` | step 3 of `npm run check`, so on every commit and in the GitHub workflow |
| `npm run test:ui` | the Playwright suite, `tests/*.test.mjs`, one file at a time in headless Chromium, with the stub CLI | the GitHub workflow, in four shards; by hand, about 30 minutes |
| `node --test <files>` | only the named files | by hand |

A new tree needs `npm ci`, and the Playwright suite needs Chromium:
`npx playwright install chromium`.

### GitHub workflow

`.github/workflows/tests.yml` (named "Tests") runs both suites on GitHub on a push to `main`, on
every pull request, and when it is started by hand. A newer run on the same branch or pull
request cancels the older one. Every job runs on `windows-latest` with Node 22.17.0:

- `check`: `npm run check`.
- `playwright 1/4` to `playwright 4/4`: `npm run test:ui`, each with a quarter of the test files.
  The shard is set through `NODE_OPTIONS=--test-shard=<i>/4`. `npm run test:ui -- --test-shard=1/4`
  does not work: Node ignores the option after the file pattern and runs every file.

Nothing runs the Playwright suite before a push: no git hook does. A commit that breaks it
reaches GitHub, and the run there turns red. To run it by hand first: `npm run test:ui` (about 30
minutes; 28 to 33 minutes measured), or one file with `node --test tests/<name>.test.mjs`.

- **Start it by hand:** on GitHub, "Actions" → "Tests" → "Run workflow", and choose the branch; or
  `gh workflow run tests.yml --ref <branch>`. Both work once the workflow file is on `main`.
- **Read the result:** the mark beside the commit or in the pull request, or "Actions" → "Tests" →
  the run → the job. With the GitHub CLI: `gh run list --workflow tests.yml`, then
  `gh run view <run id> --log-failed`.
- **On a red run:** find the failed test in the log of the failed job (a line that starts with
  `not ok`), run its file here, and push a repair or a revert before other work goes onto `main`.
  A test that fails only on GitHub, or passes on a second run, still has a cause to find: a
  runner has its own speed, installed fonts, time zone and temporary folder.

### Coverage

| Command | Takes | Measures |
|---|---|---|
| `npm run coverage:unit` | about 1.5 minutes | the unit tests: `server/` and `shared/` from Node's own coverage (test files, `server/stub-cli.mjs`, `server/temp-root.mjs` and `server/test-http.mjs` left out); `src/` from raw V8 data mapped through Vite's source maps, because `loadTs` runs TypeScript through Vite and Node's report does not see it |
| `npm run coverage:ui` | about 33 minutes | the Playwright tests: `src/` from Chromium's JS coverage of every page a test opens, merged per source file. A preload, `scripts/coverage/ui-preload.mjs`, records it; no test file changes |

Both run the files of `npm test` or `npm run test:ui`, or only the files or globs given after
`--` (`npm run coverage:ui -- tests/stop-queue.test.mjs`). Each prints the test output, then the
report, and writes `report.txt` and `summary.json` under `.reports/coverage/unit/` or
`.reports/coverage/ui/` (ignored by git: local working files that are not in the repository), with the raw data in `raw/`; `coverage:unit` also
writes `lcov.info`. The exit code is the tests'; when a test failed, a last line says the figures
are from that run. A failure seen only in the coverage run is a measurement effect until a
normal run shows it too. In `src/`, storybook, mock and fixture-kit files are not production
files.

The report begins and ends with the sentence that a called function or a run line is not a
checked one: coverage shows what ran, not what a test asserts. Then, per layer:

- **Functions never called**: the headline. Their count, then one line per file:
  `path (called/total): name:line …`, with `(anon)` for a function without a name.
- **Totals, over the loaded files**: `files loaded` (how many production files any test loaded,
  of all of them), then `lines`, `branches` (only for `server/` and `shared/`) and `functions`,
  each as a share with `(hit/total)`. The shares count only the loaded files.
- **Production files never loaded**: no test loaded these at all.
- A table of lines, branches and functions per file.

`coverage:ui` adds two things. "Never called" there is an upper bound: calls made in a page that
leaves its document other than by `page.goto`, `reload`, `goBack` or `goForward` are not seen
(the app reloads itself in `components/shell/useShellKeys.ts` and navigates in
`components/CommandPalette.tsx`). And a self-check line: `Self-check: all N test files left
coverage data, and no page failed to start or read its coverage.` Otherwise that line names the
test files that left no data, whose calls are then missing, and the pages that failed to start
or read their coverage; the figures of such a run are too low.

How `src/` is counted (both commands):

- A module is often loaded many times (per `loadTs` call, test process or page). "Run" is
  decided per load, then the loads are joined: a line or function counts once any load ran it.
- A line of the generated code ran when the innermost coverage range that holds the whole
  trimmed line has a count above zero. It counts for the source line the source map gives;
  source lines with no mapping (types, comments) do not count.
- A function is called when the count of its first range is above zero. The getters Vite
  generates for the export object and V8's synthetic functions are left out.
- Known limit (decision 109, answer a): the closing-brace line of a function that was never
  called counts as run in the `src/` line figures. The rule is kept so the figures compare with
  those of `TEST-COVERAGE-PLAN.md`.

### Test helpers

Use these; do not copy their set-up into a test. Paths are under `app/`.

| Helper | Gives | Use it when |
|---|---|---|
| `tests/helpers/fixture-browser.mjs`: `useFixtureBrowser()` | the fixture server (stub CLI, temporary copies of the fixture sessions, uploads in a temporary folder) and one headless Chromium per test file; `ui.fixture` has `url`, `tempDir`, `stubLogPath`, `sessions` and `mcpProject` | a Playwright test on the real route, `/` or `?session=…` |
| `tests/helpers/ui-harness.mjs`: `startUiHarness(t, label)` | an in-process Vite server on a free port with the real session API, an empty projects folder unless the test names one, a temporary attachments folder, and Chromium; `{ baseUrl, browser, close }` | a Playwright test of the mock gallery or storybook that needs no fixture session |
| `tests/helpers/page-watch.mjs`: `openPage`, `watchPage` | a page in a fresh browser context (1440×900 and reduced motion by default; `width`, `height`, `stored`, `ready`, `calls`, `allow`, `offline`), failing the test on any console error or page error | every Playwright page; `watchPage` only for a page the test makes itself |
| `tests/helpers/gallery.mjs`: `openMock`, `openStory` | a mock scenario or one story, watched, and failing on any API or outside request | a state the real route cannot reach, shown by the production component |
| `tests/helpers/api-calls.mjs`: `recordApiCalls(page)` (or `openPage(…, { calls: true })`) | the session API calls that are not reads, in order: `bodies`, `named`, `forget` | asserting what the page asked the server to do |
| `tests/helpers/page-probes.mjs` | `frames` (two animation frames), `settle` (a value that stays the same for some frames), `duplicateIds`, `countListeners` and `liveListeners`, `sessionStarts(fixture, id)` (the session processes the stub started) | measuring after a layout settles; listener leaks; whether a process started. `sessionStarts` is a snapshot: wait for the process's answer first. `countListeners` is added as an init script before the app loads |
| `tests/helpers/queue-head-page.mjs` | readers of the queue head and rows, `liveIdle`, `submit`, `stopTurn`, `queuePaused`, `holdNextSend`, `refuse` | queue tests on the real route |
| `tests/helpers/load-ts.mjs`: `loadTs`, `createTsServer` | TypeScript modules in a plain `node --test` file; modules of one call share a module graph, separate calls get fresh state | every unit test of `src/` TypeScript |
| `tests/helpers/seed-storage.mjs` | the app's storage on a memory backend seeded from `globalThis.__skeinSeed`; load it before the store in the same `loadTs` call | a unit test of a module that reads stored preferences when it loads |
| `tests/helpers/page-timers.mjs`: `endPageTimers()` | clears the timers started since the file was imported | a unit test that runs store code in Node and must not leave timers behind |
| `tests/helpers/attachments-dir.mjs`: `holdAttachmentsDir()` | `SKEIN_ATTACHMENTS_DIR` on a temporary folder until the returned function is called | any test whose process opens the attachment store |
| `src/sessions/store-harness.mjs`: `startStore`, `liveQueue` and builders (`meta`, `state`, `row`, `inspection`, `reply`, `RESULT`, `SEND`, `CONSENT`, `endedNotice`, `holdNextSend`, …) | the real session store in Node with a recording `localStorage`, a routed `fetch` (`reply(body, status, type)` also answers something that is not JSON) and an `EventSource` the test pushes frames into | client store tests under `src/sessions/` |
| `server/test-http.mjs` | `serverEnv`, `tempProject`, `writeTranscript`, `helloTranscript`, `fakeRequest`, `fakeResponse`, `call`, `replaceProcess`, `stopped`, `alive`, `exited`, `argOf`, `PNG` | server tests of the registry and the HTTP handler |
| `server/stub-cli.mjs`: `useStubCli(t)`, `once` | every spawn of the CLI in the test runs the stub (see "Stub CLI"); `once` fails after 15 s instead of hanging | server tests that start a real `LiveSession` process |
| `server/temp-root.mjs`: `tempRoot(prefix)` | a temporary folder removed when the test process ends | a server test's own folder (`serverEnv` uses it) |
| `scripts/serve-fixture.mjs`: `startFixtureServer()`, `npm run serve:fixture` | the fixture server that `useFixtureBrowser` starts | trying a state by hand in a browser against the fixture sessions |

The fixture sessions are in `fixtures/projects/` at the repository root. Each run copies them to
a temporary folder; the committed files are never touched. The workspace `harbor` has an
`.mcp.json` with two servers and no session (`fixture.mcpProject`). The files in `tests/` that
are not `*.test.mjs` (`*-page.mjs`, `composer-host.mjs`, `fixture-actions.mjs`,
`ui-picker-keyboard.mjs`, `ui-picker-pane.mjs`, `ui-picker-scroller.mjs`) hold names and steps
shared by the tests of one area.

## Verification (command palette)

Run from `app` on Windows. The existing `npm run dev` on port 5173 was reused;
the palette was exercised in headless Chrome through Playwright 1.65.1.

| Command / check | Result |
|---|---|
| `npm run build` | exit 0; `tsc --noEmit` plus Vite 6.4.6 production build |
| Pure scorer (`npx --yes tsx` in `%TEMP%`, no app dependency) | `fbr` matches `foo bar`; literal `bar` 1,000,136 vs scattered `bazaar` 97; word-prefix `bar code` 1,000,170 vs mid-word `foobar` 1,000,077; `sow` 111 vs literal `rows` 1,000,128; empty query 0; non-match and reversed order null |
| Browser pass, 1440×900 | checks; 102 rail rows; palette opens with Ctrl+K, input focused, centered, ARIA roles/active descendant/selected; `new` opens the shared dialog; `@sess rows` 50 matches and finds `…000000000021`; Enter opens it and sets `?session=f0e1d2c3-0000-4000-8000-000000000021`; `@sess sow` 80 matches and finds the same id via subsequence; ↑/↓ and Enter work; copy puts the full id on the clipboard; focus-mode overlay is below the palette (100 > 50) and Esc closes only the palette; stop keeps the selection and reports “not attached” on a second attempt; close clears to home and leaves the file on disk; mock opens `?mock=1` and makes 0 `/api/` requests |
| Extra layering pass | checks; palette sits above the new-session dialog (100 > 60), first Esc closes only the palette, close while attached stops the process (`exited`) and the session still indexes |
| Extra interaction pass | checks; bare `@rows` finds the same 50 matches, `@sess` alone lists all 102 sessions, clicking a row opens it and updates the URL, and close still clears selection |
| Narrow layout | 800×900; 0 horizontal overflow, palette fits the viewport |
| Console | no console or page errors in any pass |

Browser checks interacted only through the app: sessions were attached, stopped
and closed; no prompt was sent. Model spend was **$0**. `…000000000021` kept its
on-disk cost of `$1.2`. The palette run again stopped the session at the
end, so no `claude.exe` from this pass is left attached.

Screenshots are in `%TEMP%\skein-qa\palette-shots\` (`01-open.png` through
`11-palette-800.png`, plus `12-new-dialog-palette.png`). The QA scripts are in
`%TEMP%\skein-qa\palette-qa.cjs`, `palette-extra.cjs` and `palette-click.cjs`;
nothing was added to the app's dependencies.

## Verification (session hotkeys)

Run from `app` on Windows. The existing `npm run dev` on port 5173 was reused;
the pass used headless Chrome through Playwright 1.65.1.

| Command / check | Result |
|---|---|
| `npm run build` | exit 0; `tsc --noEmit` plus Vite 6.4.6 production build |
| Hold Ctrl | 105 badges for 105 visible rows; strip prefix `⌃`; no exact highlight |
| Ctrl+1, release | prefix `1`; row 1 highlighted; release selected row 1 and set `?session=` to that row's id |
| Ctrl+1, Ctrl+2, release | prefix `12`; row 12 highlighted; release selected row 12 and set `?session=` to that row's id |
| 9 then 9 | prefix `99`; row 99 highlighted and selected on release. With a contiguous 1..105 list `99` is a valid exact position, so the TODO's “9 then 9 resets” expectation cannot hold; `9,9,9` was used for the reset check instead |
| 9, 9, 9 | `999` is neither exact nor a prefix; prefix reset to empty; release kept the URL unchanged |
| Non-digit reset | Ctrl+1 then Ctrl+A cleared the prefix but left the strip and badges up |
| Esc | closed the overlay, cleared badges, ignored a following digit; release did not change the URL; a fresh Ctrl press restored the overlay |
| Ctrl+↓ / Ctrl+↑ | selected the next/previous row in the visible order and updated the URL; each cleared the prefix |
| 0 alone / 1 then 0 | `0` never started a prefix; `10` highlighted row 10 and selected it on release |
| Palette | Ctrl+K suppressed the strip and badges; `@sess rows` still returned 50 results; Esc closed it; Ctrl while already open showed no overlay |
| Window blur | cleared the overlay and did not select |
| Narrow layout | 1000×900; Ctrl opened the closed rail overlay and showed all 105 badges plus the strip |
| Composer focus | normal typing stayed in `.composer-input`; Ctrl+5 showed the overlay and selected row 5 on release |
| Filtered list | filter `rows` reduced the rail from 105 to 5 rows; badges renumbered `1..5`; Ctrl+1 selected filtered row 1 and kept the filter applied |
| Mock route | `?mock=1` rendered normally with no strip or badges |
| Console | no console or page errors |

checks passed in the main hotkey pass; the separate composer-focus and
filtered-list checks also passed. Six sessions were attached by the selection
checks and all were stopped through the app API afterwards; no prompt was sent.
Model spend was **$0**. Screenshots are in `%TEMP%\skein-qa\hotkey-shots\`
(`00-home.png` through `11-narrow-ctrl.png`). The QA scripts are `hotkey-qa.cjs`,
`hotkey-composer.cjs`, `hotkey-composer2.cjs` and `hotkey-filter.cjs` in
`%TEMP%\skein-qa\`; nothing was added to the app's dependencies.

Chromium delivered the Ctrl+digit checks (1, 2, 5, 9 and 0) to the page and
`preventDefault()` handled them. That does not guarantee normal browser mode:
Chrome can claim Ctrl+1–8 for tab switching before the page sees the keystroke,
and Electron needs `before-input-event` interception. That main-process hook
remains deferred.

## Verification (draft new session)

Run from `app` on Windows. The existing `npm run dev` on port 5173 was reused;
the pass used headless Chrome through Playwright 1.65.1.

| Command / check | Result |
|---|---|
| `npm run build` | exit 0; `tsc --noEmit` plus Vite 6.4.6 production build |
| `+ new` | one selected draft at the top of the rail; header **New session** + draft badge; cwd, permission and model fields present; **0** create and **0** send POSTs; URL stays `/` |
| Draft rail row | `session-row is-draft is-selected`, first in the list, text **New session · draft · not started**, no process dot |
| Settings | cwd changed to `C:\work\skein\app`, permission to `default`, model to `sonnet`; a second `+ new` kept one draft, preserved the fields and focused the prompt |
| First send | exactly one `POST /api/sessions` and one `POST /api/sessions/:id/send`; URL became `?session=f0e1d2c3-0000-4000-8000-000000000022`; draft view and rail draft row disappeared; assistant replied exactly `pears ok`; header cost `$0.080` |
| Created session | index went **110 → 111**; cwd and permission mode retained; model was sent in the create body; `result.num_turns = 1`, no tool use |
| Discard on selection | opening a draft then selecting a pre-existing session dropped the draft, made no create POST and left the index at 111 |
| Discard on hotkey | opening a draft then Ctrl+1 dropped the draft, made no create POST and left the index at 111 |
| Palette | command hint is `draft`; **new session** opens the draft with no POST; `@sess pears ok` still found sessions; selecting one discarded the draft |
| URL / mock | `?session=…000000000022` restored the session; `?mock=1` rendered with **0** `/api/` requests |
| Narrow layout | 800×900 draft had no horizontal overflow (800/800) |
| Console | no console or page errors in the normal pass |

The main pass was checks. The single failed assertion was “index
recorded the model”: after the disk re-index, `GET /api/sessions` reports
`model: null` for the new session even though the create body carried
`"model":"sonnet"` and the result's `modelUsage` is `claude-sonnet-5-5`. That is
the existing disk-index metadata behavior, not a creation failure.

A separate failure-path pass sent no prompt. An invalid cwd returned
`Working directory does not exist`, kept the draft, cwd and text unchanged,
kept the URL at `/`, and added no session (111 → 111). That pass was passing:
the only console entry was Chrome's expected `400 (Bad Request)` for the failed
create. **Discard** then returned to home with no `?session=`.

A final no-prompt regression after the dead-code cleanup passed every app-side
check (draft open, palette new, rail and Ctrl+1 discard, URL clearing, mock with
zero API requests) and made **0** create POSTs. Its only failed assertion was an
index count that moved 111 → 112 because an unrelated session appeared
externally during the run.

The only model prompt in this work was:

```text
Say only these words: pears ok. Do not use tools.
```

Exact result `total_cost_usd`: **0.08** (UI cost `$0.080`). No
other prompt was sent. The created session (`f0e1d2c3-0000-4000-8000-000000000022`)
and the pre-existing session attached by the discard check (`…000000000023`) were
stopped through the app API afterwards. Screenshots are in
`%TEMP%\skein-qa\draft-shots\` (`01-draft-open.png` through `10-draft-error.png`;
`08-mock.png` is the mock route). QA scripts are `draft-qa.cjs`,
`draft-failure.cjs`, `draft-debug.cjs`, `draft-regression.cjs` and
`draft-smoke.cjs` in `%TEMP%\skein-qa\`; nothing was added to the app's
dependencies.

## Verification (effort selector)

Run from `app` on Windows, Node 22.17, Chrome for Testing through Playwright
1.65.1. No prompt was sent; every check used spawn/attach plus control requests
only. This pass predates the v08 header and v09 composer; the same
applied-effort control now lives in the composer action row (see the current
verification above).

| Command / check | Result |
|---|---|
| `npm run build` | exit 0; `tsc --noEmit` plus Vite 6.4.6 production build |
| `node --check` | passes for `live-session.mjs`, `session-registry.mjs`, `sessions-http.mjs` |
| Real CLI control pass | a fresh `--session-id` process with `--effort low` read back `applied.effort: low`; `apply_flag_settings` set `medium`; `null` cleared to the user default `medium`; 0 events, 0 control frames in the buffer, 0 pending controls, exit 0 |
| Control-protocol unit pass | passing: 150ms timeout rejects and removes the pending id; exit rejects all pending; `subtype:"error"` surfaces its message and clears pending; success resolves the nested payload |
| Standalone HTTP pass | passing: `POST /api/sessions` accepts `effort:"low"`; `GET`/`POST /settings` return `{applied}`; `null` clears; invalid level `400`; unattached/stopped `409`; non-JSON `415`; cross-origin `403`; stop leaves **0** events and `costUsd:null` |
| Browser pass | passing: draft defaults blank with the five levels, create body carries `effort:"high"`, blank omits the key; header reads applied `medium` on attach, changes to `low`, a failed settings response keeps `low` and shows `settings error`, then restores `medium`; at 800px no horizontal overflow and effort/crew/stop/stats all inside the viewport; draft at 800px fits; stop works; **0** `/send` POSTs; history stays 20 events and `$1.2`; no console or page errors |
| Spend | **$0**; no model turn, no user/result event, no transcript file for the temp session ids |

Screenshots are in `%TEMP%\skein-effort\shots\` (`01-draft-effort-1440.png`,
`02-header-applied-1440.png`, `03-header-error-1440.png`,
`04-header-restored-1440.png`, `05-header-800.png`, `06-draft-800.png`,
`07-header-stopped-1440.png`). Scripts are `control-test.mjs`, `http-test.mjs`,
`timeout-test.mjs` and `browser-test.cjs` in `%TEMP%\skein-effort\`; nothing was
added to the app's dependencies.

## Verification (attachments)

Run from `app` on Windows, Node 22.17, Chrome for Testing 156 through
Playwright 1.65.1. All API traffic in the browser pass was mocked; no session
was spawned and no model call was made.

| Command / check | Result |
|---|---|
| `npm run build` | exit 0; `tsc --noEmit` plus Vite 6.4.6 production build |
| `node --check` | passes for `attachments.mjs`, `local-guard.mjs`, `sessions-http.mjs`, `live-session.mjs`, `session-registry.mjs` |
| Standalone endpoint suite | passing: PNG/GIF/WebP/JPEG/generic uploads, metadata, unique ids, traversal/bidi/control/length filename hygiene, HTML-as-PNG and GIF-as-PNG rejection, SVG/HTML stored as generic, empty body, 10 MB image and 25 MB file caps, unknown/non-string/9-id send rejection before attach, 5 MB image accepted then 4 MB inline cap 413, JSON-only send 415, cross-origin/cross-site/non-loopback-Host 403, same-origin raw upload, delete + unknown delete, store close removes its run dir |
| Content-block suite | passing: inline image base64 round-trip, generic absolute-path note (no `file` block), order preserved, text-first frame, text-only local echo with attachment count, attachment-only frame, malformed block rejection, text-only path unchanged |
| Send-route suite | passing with a fake registry: real ids resolve into content blocks, exact text preserved, image base64 and path note reach the registry, unknown id returns 400 before `registry.send`, text-only send still passes `null` content |
| Vite dev mount | fresh `vite` on port 5176: raw upload 200 with `nosniff` + `same-origin` CORP, delete 200, cross-origin 403 |
| Browser suite | passing: picker (`setInputFiles`), synthetic drop, synthetic Ctrl+V on the textarea, filter-paste not hijacked, thumbnail vs. generic chip, remove/revoke + DELETE, 10/25 MB client errors, spoofed-image error chip, 8-file cap, send disabled while uploading/error, `/send` body `{text, attachments:[ids]}` in order (no base64), clear on success, keep on failure, queue marker and drain-with-ids, 0 console errors, 0 horizontal overflow at 800 px |
| Real browser → standalone | passing: `?mock=1` composer on the built app uploaded a real PNG + TXT to `127.0.0.1:4181` through the same-origin guard; two ready chips, blob thumbnail for the image, no `<img>` for the text file, no console errors (no session opened, no model call) |
| Existing queue suite | passing in a temp copy. Two harness-only adjustments: stale cost assertions expected `$0.420/$0.650/$0.750` while the current `formatCost` uses two decimals; and one step now reopens the rail after row navigation because concurrent pane-layout work closes it. No queue behavior changed. |

A separate child-process check created an `AttachmentStore`, let the process exit
without `close()`, and confirmed the run directory was removed by the `exit`
fallback.

Screenshots are in `%TEMP%\skein-attach-impl\shots\` (`01-picker.png`,
`02-drop.png`, `03-send-failure.png`, `04-queued.png`, `05-800.png`,
`06-final.png`). Harnesses are `server-test.mjs`, `content-test.mjs` and
`browser-test.mjs` in `%TEMP%\skein-attach-impl\`; the queue harness is
`%TEMP%\skein-queue-ui\test-queue-current.mjs`. Model spend: **$0**.

## Verification (v08 shell + v09 composer pass, historical)

Run from `app` on Windows, Node 22.17, on 2026-12-06. The existing dev server on
5173 was reused.

**This pass predates the final shell-parity changes.** The main header no longer
has a context ring or stop split, the composer context ring is the 18px
`ContextStatus` with a new popover, the transcript reserve is now 50vh, and the
storybook/mock surfaces are now 38 stories / 33 coverage files (32 component
files). The rows below record that pass; current checks are in
§ Verification (one-interface draft composer, 24fb7fd).

| Command / check | Result |
|---|---|
| `npm run build` | exit 0; `tsc --noEmit` plus Vite 6.4.6; built |
| `node --test server/attachments.test.mjs` | pass: missing-root recreate, closed-store refusal, uncreatable root, empty/oversize bodies |
| Header | historical: 41px at 1440 and 1200, 72px at 900 and 800, 70px at 480 (1/1/2/2/2 rows); 0 bottom footer, 3 turn footers main / 4 branch; no horizontal overflow |
| Header menus | historical: the v08 stop split menu was 300×134 and the agent menu 300×102; both stayed inside the viewport; the stop menu flipped above at a 400px-tall viewport. The final main header has no stop menu; the agent menu is unchanged. |
| Floating shell | historical: transcript `padding-bottom` 720px at a 900px viewport and 960px at 1200px (80vh); dock/tint bottom flush (0 gap); 16px before both the scrollbar and the minimap at 1440/800/480. **80vh is superseded by the fixed 50vh reserve in the final pass.** |
| Tool groups | groups start collapsed; 2 groups / 5 calls / 0 direct tool rows; failed/denied pinned rows visible while the body is hidden; 38px head, 28px tool, 40px collapsed; sticky z 14/7 |
| User rows | left-aligned; 644+72 at 1440, 633+58 at 800, 323+58 at 480; rule spans prose and attachments; 12-line prompt 70px collapsed / 374px full / 3 visible lines; 4-line prompt not clamped; sticky toggle at top 8 |
| Assistant divider | one role line per user-bounded AI turn; 3 assistant text turns produced 3 role lines, with no extra line after intervening tools |
| Task card | one kicker line with middots; prompt disclosure before the branch toggle; hand-back last with right-aligned `7 lines`; live progress inline next to the title with no separate row |
| Tool rows | long Bash shows `COMMAND` before `RESULT`, wraps and does not overflow horizontally; short Bash shows only `RESULT` |
| Composer | compact 44px; 30px queue rows; 760px cap; 760×44 at 1000×700 live and 1440/800 harness; 692×44 at 800 story; 384×44 at 480 story; live dock 920 with 80px side slack; cancel 2 → 1; stop turn keeps 1, stop all drops 0 |
| Minimap | open group one band per tool; collapsed group maps visible pinned failures (8 bands in the fixture) or one head band; turns-only 0 bands / 0 legend / 0 previews, click and drag still scroll |
| Attachments | live `POST /api/sessions/attachments` with `README.md` returned 200 and rendered the chip; no ENOENT; missing-root recreate and stale-transport fallthrough covered |
| Storybook | historical: SessionFooter story gone; Buttons includes the 10g split with options; SessionView story renders production. The v08/v09 snapshot predates the parity additions and is not current; current counts are 38 stories / 33 coverage files (32 component files) (§ Verification (one-interface draft composer, 24fb7fd)). |
| MCP | node tests; isolated browser E2E for cancel, subset, stored approval, changed file, attach cancel, send-resume cancel, invalid JSON and no-file/no-secrets; 0 console errors, 0 leaked temp dirs |

Screenshots and JSON measurements are in `%TEMP%\opencode\session-header-slice\`
(including `dock\`), `%TEMP%\opencode\transcript-slice\`,
`%TEMP%\opencode\composer-slice\`, `%TEMP%\opencode\composer-v09\`,
`%TEMP%\opencode\storybook-shots\` and `%TEMP%\opencode\mcp-consent-slice\`.
[UI-V08-NOTES.md](../notes/UI-V08-NOTES.md) maps the feature to its files and records
the open gaps. No test dependency was added to the app.

## Verification (final shell parity, 3702e16)

Run from `app` on Windows, Node 22.17, 2026-12-06. The build and node test
commands below were re-run for the documentation slice at `3702e16`; the UI
measurements come from the final pass against the running app, the storybook
route and the mock gallery.

**This section records the `3702e16` pass.** Current counts are 38 stories / 33
coverage files (32 component files), 99 mock checks from the last full gallery
pass and a 128-module build; see § Verification (one-interface draft composer,
24fb7fd).

| Command / check | Result |
|---|---|
| `npm run build` | exit 0 at that pass; `tsc --noEmit` plus Vite 6.4.6; built |
| `node --test server/attachments.test.mjs server/per-task-stop.test.mjs` | pass: 4 attachment-store tests and 10 per-task stop/control/HTTP tests |
| Header | 22×22 rail toggle first; 22×22 crew toggle last in the stats row at desktop and in the identity-row right slot at 480; metrics exactly cost, tokens, turns, msgs, agents, right-aligned and right-flushed on the responsive row at 800 and 480; no main-header context ring/status or stop split; branch keeps the 24px ring and per-task stop |
| Composer | 760px cap; compact 44px; long prompts show a leading ellipsis plus the measured tail; 30px queue rows with queue-level hover actions and live in-place reorder; queue list caps at 104px |
| Context status | 18×18 ring in the compact bar and expanded action row; portalled popover **272×183** at desktop and **252×183** at 480; tones normal/amber/red/unknown; `compact` inserts `/compact` and does not send |
| Floating shell | fixed **50vh** transcript reserve (450px at 900, 600px at 1200); dock/tint bottom flush; 16px before the minimap and scrollbar |
| Storybook | **37 stories** (8 foundations / 13 controls / 8 composites / 8 views) and **31** `COVERAGE` files at that pass; now 38 / 33 (32 component files) |
| Mock gallery | **39 checks** at that pass; now **99** |
| Bash study | `brand/bash-mode.html` presents six signals; recommendation 04 prefix block; not production |

## Verification (shell follow-ups)

Run from `app` on Windows, Node 22.17, 2026-12-06. The build and node tests below
were re-run for this documentation slice; the UI values come from the follow-up
pass at 1440/800/480 against the running app, `?storybook=1` and `?mock=1`.
Implementation: `a2df48d` — `app: finish shell type and form parity`; studies:
`67d9ddf` — `proto: study mic states and metric icons`. Screenshots were taken in
the session temp folder and are not permanent deliverables; the routes above
are.

| Command / check | Result |
|---|---|
| `npm run build` | exit 0; `tsc --noEmit` plus Vite 6.4.6; built |
| `node --test server/attachments.test.mjs server/per-task-stop.test.mjs` | pass |
| Header | **40 / 70 / 68px** at 1440 / 800 / 480 with the 9px type floor; the five metrics stay one right-aligned row and produce no overflow; flat 22×22 rail/crew toggles; flat agent trigger and flat 300px 10d menu |
| Composer action row | **690×32** at 1440, **666×32** at 800, **364×109** at 480 (wrapped); no separator line (`border-top: 0`); icon-only 24×24 mic |
| Queue | 30px rows render the full prompt text: at a 760px card row **734×30** with text **660** at rest / **563** with actions; at 480 row **458×30** with text **384** / **287**; list still caps at 104px |
| ToolRow | fixed **12px** running slot, **10px** spinner, **28px** header; `aria-busy`; reduced-motion pause |
| Type floor | **0** production declarations and **0** rendered text nodes under 9px at runtime; mock-specific CSS raised **67** declarations to 9; storybook chrome remains smaller |
| Settings widths | Transcript **58.75rem · 940px** (40–90rem), composer **47.5rem · 760px** (30–70rem), step **0.25rem**; readout shows rem + px; 50rem/800px and 40rem/640px render visibly, persist after reload and reset to defaults |
| Storybook | **38 stories** (**9 foundations / 13 controls / 8 composites / 8 views**); **33** `COVERAGE` files (**32 component files**); Forms has 9 inputs, 3 ranges, the custom dropdown, checkbox, segmented group and attachment chips; DictationControl idle/recording/loading/error/first-use; MicButton is a parent row; no `/api` or external request |
| Mock gallery | **99 scenario/view checks** from that pass; 0 overflow, 0 console/page errors, 0 `/api/` requests, 0 POSTs; flat controls and the draft's disabled 24×24 mic |
| Brand studies | `button-styles.html#v10` has the 24px mic states, 30px comparison and a local toggle; `metric-icons.html` recommends **01 monoline technical**; prototypes total **30** |

Nothing in this pass added a network call, session spawn or model spend.

## Verification (one-interface draft composer, 24fb7fd)

Implementation: `24fb7fd` — `app: share the draft composer surface`. Run from
`app` on Windows, Node 22.17, 2026-12-06. The build and node tests were re-run
for this documentation slice; UI values come from the implementation pass
against the running app, `?storybook=1` and `?mock=1`.

| Command / check | Result |
|---|---|
| `npm run build` | exit 0; `tsc --noEmit` plus Vite 6.4.6; built |
| `node --test server/attachments.test.mjs server/per-task-stop.test.mjs` | pass |
| Real `/` at 1000 / 800 / 480 | card **760×79 / 760×79 / 464×78**; action row **734×32 / 734×32 / 442×32**; prompt border **0**; no `composer-head`, `composer-foot`, hint, count or status row; action-row border **0**; start **95×24**; attach **24×24**; app mic **24×24**, web hidden |
| Real `/` prompt | 20 lines → textarea **155px** (8-line cap) and internal scroll; no page overflow; empty prompt keeps start disabled; after text it enables; no create/send POST from `/` |
| Live `?session=…000000000021` at 1000×700 | composer card bottom **693**, minimap track bottom **693**; dock padding-bottom **7px**, minimap 7px; same alignment at 1440/800/480; no horizontal overflow |
| Session composer story, app surface, 800/480 | expanded card; 24px mic; attach/model/effort/context/split send unchanged; action row **32px**; no overflow |
| Storybook DraftView, web+app, 1440/800/480 | card **760 / 760 / 464** wide; action rows **734 / 734 / 442**; app mic **24×24**, web none; 0 console/page errors, 0 `/api` or external requests |
| Mock draft, 1440/800/480 | card **760×122 / 760×122 / 464×141** (seeded prompt + chips); action rows **734 / 734 / 442×32**; disabled 24×24 mic; no overflow; 0 console errors/API; local notices only |
| Storybook 480 detail page | stage is only ~260px; the unchanged production effort rail (271px) causes **19px** internal overflow. The canonical 480 preset/embed is a true 480 viewport and has zero overflow. This is storybook-chrome squeeze, not a production defect. |

No create/send POST was made from `/`; the storybook and mock checks made no
`/api` or external request.

## Verification (v3)

Run from `app` on Windows with Node 22 and Electron 45.5.0:

| Command | Result |
|---|---|
| `npm run build` | exit 0; `tsc --noEmit` plus Vite 6.4.6 production build |
| `npm run dev` | Vite on `http://localhost:5173/`; `/api/sessions` returned 100 sessions; UI loaded and opened `…000000000021` (20 events) |
| `npm run serve` | build + standalone server on `http://127.0.0.1:4173/`; HTML/API/session/asset checks passed; SPA fallback worked; `..%2f..%2fREADME.md` returned 403 |
| `npm run electron` / Playwright 1.65.1 Electron launch | window title `Skein · sessions`; 100 session rows; no console or page errors; opening `…000000000021` attached `claude.exe` and showed 20 events |

Electron QA used Playwright's `_electron.launch` with the app's
`node_modules/electron/dist/electron.exe` and `args: ['.']`, not the CDP
fallback. The window was 1440×900 and the renderer reported no `process` or
`require` globals. After `app.close()`, no `electron.exe` or `claude.exe`
processes remained and the loopback port was no longer listening.

No prompts were sent during v3 QA. Sessions were only attached with `--resume`,
so model spend was **$0**. The dev and standalone servers were stopped manually
after their checks; they are long-running processes by design.

## Verification (v2)

Commands:

```powershell
cd app
npm run build
npm run dev
```

Headless Chromium (Playwright 1.65, installed Chrome channel, 1360×900 and
1000/800×900) against `npm run dev`:

- list shows 90+ sessions from all projects; `…000000000021` is found by filtering
  `000000000021` with cost `$1.200` and one agent;
- opening it imports 20 events: `rows ok`, the Agent tool_use, the 12-heading
  hand-back and the final answer. The crew and fork card show one
  `general-purpose` agent, completed, 40k tokens and 14s. Status dot is
  green. No prompt was sent; the process is `--resume` only.
- opening `…000000000024` keeps both sessions green; clearing the filter shows two
  `status-active` rows and both transcripts survive switching.
- the new-session dialog defaults to `C:\work\skein` and
  `acceptEdits`; creating a session makes it active.
- one QA prompt was sent to that new session:

  ```text
  Say only these words: crates ok. Do not use tools.
  ```

  Reply `crates ok`; the row showed `ACTIVE`, `$0.650`, 0 agents; the result event
  reported `total_cost_usd: 0.65`, `num_turns: 1`. The working state was
  observed as `is-working` before completion. Switching away to `…000000000021` and
  back kept the transcript and the green dot.
- no console errors, no page errors, and `scrollWidth - innerWidth === 0` at
  1360, 1000 and 800px. At 1000 the rail opens as an overlay; at 800 the crew
  rail moves above the transcript.

The only model spend in this QA pass was the one v2 prompt: **$0.65**. The
two imported sessions were attached but not prompted; their disk costs are
`$1.2` (`…000000000021`, unchanged) and `$0.7` (`…000000000024`).

## What v3 intentionally does not do

- **Sleep / idle timeout** — processes stay alive until stopped or the server
  exits. A policy for sleeping, resuming and budget caps is deferred.
- **Packaging and distribution** — no installer, code signing, auto-update,
  custom titlebar or packaged app. `npm run electron` is a development launch,
  not a distributable.
- **IPC and native integration** — no preload, contextBridge, IPC, tray, native
  menu or custom titlebar. The renderer stays a plain web app that uses HTTP;
  the only native dialogs are startup failures.
- **Electron-level keyboard capture** — the palette and session hotkeys handle
  Ctrl+K, Ctrl+digits and Ctrl+↑/↓ in the page. Chrome can claim Ctrl+K for the
  address bar and Ctrl+1–8 for tabs, and Electron would need
  `before-input-event` for guaranteed global shortcuts; that main-process hook
  is deferred.
- **Permission UI** — `-p` auto-denies tools that would ask. `acceptEdits`,
  `default` and `bypassPermissions` exist, but there is no permission modal,
  queue, timeout or deny memory (FINDINGS §4.5–4.7).
- **MCP manager** — phase 1 is a project **consent gate** only. There is no
  list/tools/edit/authenticate/restart UI and no config persistence beyond the
  `localStorage` approval keyed by project + file hash. The native manager is
  the next MCP slice, not part of this shell.
- **Token-level streaming** — `stream_event` deltas are received but not
  rendered; complete messages only.
- **Persistent cost ledger** — see the cost note above. `cost-state` is the
  fallback after an abrupt server restart.
- **Subagent QA in v2** — the imported sample has a subagent; no new live
  subagent was spawned in the QA pass to limit cost.
- **Interrupt QA** — wired, not exercised mid-turn in this pass.
- **Syntax highlighting, virtualization, diff view, file tree** — unchanged
  from v0/v1.

## v0 replay / v1 live history

The v0 replay shell and v1 single-live-session code are still in the
repository:

- `src/store.ts`, `src/components/Transport.tsx`, `src/components/LivePanel.tsx`
  and `src/live.ts` were removed in `633d4ae` (W1.10) and are no longer in the tree.
- the five replay fixtures remain in `../fixtures`;
- the v1 live-session process code is the base for `session-registry.mjs`.

The v1 single-session `/api/live` plugin is no longer mounted; v2 replaces it
with `/api/sessions`. The v0 replay verification (48 assertions against five
fixtures) and v1 live verification (two turns, $0.500) remain in the project
history and are not repeated here.
