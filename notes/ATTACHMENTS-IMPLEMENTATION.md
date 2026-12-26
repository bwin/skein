# Attachments — app implementation (v1)

**Scope:** TODO #6. Transport, upload store, send-path content blocks, composer
UI and queue integration. Not committed; left for review.
**Design input:** `ATTACHMENTS-NOTES.md` (wire protocol) and
`ATTACHMENTS-CLIENT-NOTES.md` (picker/drop/paste, raw upload, limits).

## Server

### Store — `app/server/attachments.mjs`

```js
{
  id:    'uuid',
  name:  'sanitized display name',
  mime:  'image/png | text/plain | …',
  size:  12345,
  kind:  'image' | 'file',
  path:  '<root>/staging/<uuid>/…' (after a send: '<root>/sessions/<session id>/<uuid>/…')
}
```

- One `AttachmentStore` per `createSessionsHttp()` call, rooted at the lasting
  root (see "Lasting store" below), not at a temp folder. The folders on disk are
  the index; there is no in-memory `Map` (W2.19).
- Raw request bodies stream to `<uuid>.part` with a hard cap. The cap is chosen
  from the declared MIME: **10 MB** for `image/png|jpeg|gif|webp`, **25 MB**
  otherwise. Empty bodies are `400`.
- Oversize requests are drained, the part file is removed, and the response is
  `413` with a readable message (the socket is not destroyed first).
- Raster images must match their declared type by magic bytes (PNG signature,
  JPEG `FF D8 FF`, GIF `GIF87a/89a`, WebP `RIFF…WEBP`). A mismatch is `400`
  ("The bytes are not a valid PNG image."). SVG/HTML never enter the image path.
- Storage name is `<uuid>` + an extension from the verified/sniffed type.
  Generic files use a small MIME→extension allowlist and fall back to `.bin`.
  The original name is metadata only.
- Filename sanitization: percent-decode `X-Skein-Filename`, basename only,
  strip control/bidi characters and `<>:"|?*`, leading dots, trailing dots and
  spaces; cap at 120 chars; guard Windows device names (`CON`, `NUL`, …).
- `close()` deletes nothing: it stops the 30-day sweep and refuses new uploads;
  the files stay on disk (W2.19, `attachments.mjs`).

### HTTP — `app/server/sessions-http.mjs`

| Route | Behavior |
|---|---|
| `POST /api/sessions/attachments` | Raw bytes. File MIME in `Content-Type`, percent-encoded name in `X-Skein-Filename`. Returns `{id, name, mime, size, kind}`. Exempt from the JSON content-type rule. |
| `DELETE /api/sessions/attachments/:id` | Removes one file + map entry. `404` for an unknown id. |
| `POST /api/sessions/:id/send` | Accepts `{text, attachments?: string[]}`. Resolves ids before `registry.send`. |

The attachment routes are handled before session-id parsing and still run
`assertLocalRequest`. That guard moved out of `sessions-http.mjs` into
`app/server/local-guard.mjs` so uploads and JSON controls share one
implementation (loopback `Host`, same-origin `Origin`/`Sec-Fetch-Site`). JSON
responses keep `X-Content-Type-Options: nosniff` and
`Cross-Origin-Resource-Policy: same-origin`.

### Send resolution

`buildAttachmentContent(store, ids)` validates before any process work:

- ids must be strings; unknown or too-old ids → `400` (no attach/spawn);
- more than 8 ids → `400`;
- images: total decoded bytes ≤ **4 MB** (checked before base64), else `413`;
  block is `{type:'image', source:{type:'base64', media_type, data}}`;
- generic files: `{type:'text', text:'[Attached file: <name> at <abs path>]'}`.
  There is no generic `file` block and the app does not pretend there is;
- order follows the composer's `attachments` array.

`live-session.send(text, attachmentBlocks)` builds
`[text block (if non-empty), ...attachmentBlocks]`, validates every block
(`text` strings, raster image sources only), then writes one user frame. The
local echo stays text-only and adds `skein_attachment_count`; base64 is not
pushed through SSE. `registry.send(id, text, content)` keeps `firstPrompt`, so the title comes from
the typed text. A first prompt of files and no text is named by its files
instead (see "Session titles for files-only prompts"). The old text-only call
path is unchanged.

## Client

### `app/src/attachments.ts`

- Constants: 10 MB/image, 25 MB/file, 8 files, 40 MB/message.
- Raster allowlist (`png`, `jpeg`, `gif`, `webp`); everything else is `file`.
- `uploadAttachment(file)` POSTs the raw `File` with MIME and
  `encodeURIComponent(name)`; `deleteAttachment(id)` sends `DELETE`.
- `fileProblem(file)` and `formatBytes(size)` are shared with the composer.
- No base64, no `FileReader`, no form data.

### `app/src/components/Composer.tsx`

- Entry points: **attach** button + hidden `<input type=file multiple>` on the
  whole composer, drag/drop on the composer, `paste` on the textarea only.
- Per-attachment state: `uploading | ready | error`, local `File`, display
  metadata, remote id, blob preview URL. Dedupe key is
  `name + size + lastModified`.
- Uploads start on add. An `AbortController` is kept per item; remove aborts,
  revokes, and `DELETE`s the remote copy. A late upload after removal is
  deleted server-side instead of leaking into state.
- `URL.createObjectURL` is created once on add, revoked on remove, failed
  upload, successful send and unmount. Remote files are **not** deleted on send:
  the turn still needs them.
- Images render in `<img>` only for the raster allowlist; generic files render a
  text chip. Names come from the server (sanitized) and are rendered as text.
- Client caps produce one inline `.attachment-error` line (first problem plus a
  count). Send is disabled while uploading or while any chip is in error. Text is
  not required: a prompt of files alone can be sent (decision 83, W5.2b).
- Successful send clears text + tray; failed send keeps both. A drop outside
  the composer is `preventDefault`ed so the page cannot navigate to the file.

### Queue

`QueuedMessage` gained `attachments?: string[]`. `send(id, text, ids)` stores
the ids on the queued item, `drainQueue` posts them with the text, and the
optimistic transcript event carries `skein_attachment_count`. `QueuePanel`
shows `N file(s)` next to the preview. Cancel/stop semantics are unchanged; a
dropped queue item's files are deleted (see "Lasting store").

## Lasting store (current, W2.19)

The first version of this document (above) described a temp folder per server
run. That is replaced: the server keeps uploaded files in a lasting root.

- **Root.** `SKEIN_ATTACHMENTS_DIR` if set, else the app data folder
  (`%LOCALAPPDATA%\Skein\attachments` on Windows; `~/Library/Application Support/
  Skein/attachments` on macOS). Code: `app/server/attachment-root.mjs`.
- **Layout.** `<root>/staging/<id>/` holds an upload not sent yet;
  `<root>/sessions/<session id>/<id>/` holds a file that a message was sent with.
  A send moves the folder into the session's folder; a failed send moves it back.
  A session whose first prompt had files and no text also has `title.json` in its
  folder (see "Session titles for files-only prompts").
- **Deleted** when the user removes one from the tray, discards the draft,
  cancels a waiting prompt or drops the queue (`src/sessions/file-removal.ts`,
  `process-actions.ts`). Never one still named elsewhere, and never one that may
  have been sent.
- **Swept.** A file unused for 30 days is deleted (`attachment-sweep.mjs`, run at
  start and once a day). Sent files too (decision 67). The sweep looks only at
  UUID-named entries, so `title.json` stays and its session folder stays with it.
- **Reload.** Drafts and unsent session prompts keep their files across a reload:
  the record (ids and descriptions, no bytes) is stored under
  `skein.unsent.v1.<scope>` and the files are still on the server.

Remaining limits:

- Bypass mode lets Claude read every file; the per-session read rule is the only
  restriction otherwise.
- The read rule is written only for a root without `*` or `?`, without control
  characters, without a backslash in a POSIX path, and not on a network path or
  a relative one (`readRuleArgs`, `attachment-root.mjs`). Brackets, braces,
  parentheses, `!` and `#` are escaped and keep their rule. Other roots get no
  rule.
- macOS symlinked temp folders were not verified. The root is resolved with
  `realRoot` before the rule is written.
- The old `%TEMP%\skein-attachments` folder from before W2.19 is not cleaned.
- A prompt that was being sent during a reload comes back as waiting and may be
  sent twice.
- The live first prompt of a draft shows no attachments in the transcript
  (known fault, not fixed).

## Session titles for files-only prompts (W5.2)

- A first prompt with files and no text names the session after its files:
  `name.txt`, `name.png`, `name.png + 1 more`. `attachmentTitle` in
  `app/shared/session-title.mjs` makes the title for the live session, the list
  on disk and the page. The page takes it from the send answer
  (`app/src/sessions/first-title.ts`).
- The title is kept in `<root>/sessions/<session id>/title.json`
  (`app/server/attachment-title.mjs`). The transcript does not name an image and
  the store forgets files after 30 days, so neither can carry the title. It is
  written once, before the message goes to the process. A refused send (a
  `LiveError`) removes it. A failed write does not stop the send; the session
  then has no title file.
- The sweep leaves `title.json` (its name is not a UUID), so such a session keeps
  one small folder after its files are swept.
- The send answer carries `title` only when that send named the session.
- Without a title file, file notes in the transcript still name the session. An
  image has no name there, so its title is the next prompt with text; when there
  is none, it is `image-1.png` (`app/server/first-prompt.mjs`).
- Limit: a first prompt line longer than the head window (4 x 128 KB) with no
  title file shows as "Untitled session" (`app/server/session-index.mjs`).
- Checked live on 2026-12-19 with the real Claude Code and Haiku 5.5: an image
  alone (described, and asked what to do); a text file alone and both together
  (the file was opened and its instructions followed). Titles were right, also
  after a server restart.

## Known gaps (v1)

- Draft new-session view is text-only; no attachment tray there. (Superseded: the
  draft has a tray since W2.23; the transcript fault above remains.)
- Transcript does not render user images/attachments after reload; the loader
  only keeps text blocks.
- No per-run upload token; the same-origin guard is the boundary. The server is
  loopback-only by design.
- HEIC/AVIF/BMP/TIFF are generic files, not inline images; no transcoding or
  downscaling in v1.
- The image chip decodes the original blob via an object URL (displayed at
  30×30); there is no client-side thumbnail downscale or dimension cap yet.

## Files

- `app/server/attachments.mjs` — store, limits, sanitization, magic bytes,
  content resolution, cleanup.
- `app/server/local-guard.mjs` — shared same-origin guard.
- `app/server/sessions-http.mjs` — upload/delete routes, send wiring, store
  lifecycle.
- `app/server/live-session.mjs` — content-block send + validation + local echo.
- `app/server/session-registry.mjs` — send signature / firstPrompt.
- `app/src/attachments.ts` — browser transport and limits.
- `app/src/components/Composer.tsx` — picker/drop/paste, tray, upload state.
- `app/src/sessions.ts` — queued attachment ids and drain payload.
- `app/src/components/QueuePanel.tsx` — `N files` marker.
- `app/src/components/SessionView.tsx` — passes ids through to `send`.
- `app/src/styles.css` — tray, chips, drag highlight, queue marker.
- `app/README.md` — behavior, endpoints, limits, cleanup, security.

## Verification

- `npm run build` — passes.
- `node --check` — passes on all five changed server modules.
- Standalone server suite — **44/44** checks (uploads, metadata, filename
  hygiene, magic-byte rejection, 10/25 MB caps, empty body, unknown ids, 4 MB
  inline cap, JSON send rule, cross-origin/cross-site/Host guards, delete,
  store cleanup).
- Content-block suite with a fake stdin — **15/15** checks (inline image
  round-trip, generic path note, order, text-first frame, text-only echo,
  attachment-only frame, malformed block rejection, text-only compatibility).
- HTTP send-route suite with a fake registry — **9/9** checks (ids resolved to
  content, exact text, image/path blocks reach the registry, unknown id fails
  before `send`, text-only still `null`).
- Vite dev mount on a fresh port — upload/delete 200, cross-origin 403,
  `nosniff`/CORP present.
- Browser suite at `http://localhost:5173/` with mocked API — **37/37** checks
  (picker, drop, paste, filter-paste isolation, thumbnails/chips, remove/revoke,
  client caps, spoofed image error, 8-file cap, upload/error send gating,
  `/send` payload ids in order, clear/keep semantics, queue marker and drain,
  no console errors, no overflow at 800 px).
- Real browser → standalone build — **4/4** checks: a mock-gallery composer
  uploaded a PNG and TXT through the actual loopback server and same-origin
  guard; ready chips, image thumbnail, generic chip, no console errors. No
  session was opened and no model call was made.
- Existing queue suite — **52/52** in a temp copy. Harness-only changes: stale
  3-decimal cost expectations were updated to the current 2-decimal
  `formatCost`, and one step reopens the rail after row navigation because
  concurrent pane-layout work now closes it. No queue behavior changed.
- No real CLI session, no model call, spend **$0**. Screenshots and harnesses
  are under `%TEMP%\skein-attach-impl\`.
