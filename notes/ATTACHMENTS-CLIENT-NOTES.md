# Attachments — client mechanics (browser + Electron)

Probe date: 2026-11-30. Scope: picker, drag/drop, Ctrl+V image paste, previews, remove,
size limits, and the byte/path handoff to the CLI. **No app code was edited by this probe.**
This probe's only repo change is this file.

Environment:

| Thing | Version |
|---|---|
| Windows | Windows 10 (win32 x64) |
| Chromium probe | Chrome for Testing **156.0.8154.6** (`ms-playwright/chromium-1248`) |
| Electron shell | **45.5.0**, Chromium **156.0.8078.109**, Node 24.22.3 |
| Node (probe server) | 22.17.0 |
| App server | `app/server/standalone.mjs`, same one Electron launches |
| Existing JSON cap | `MAX_BODY_BYTES = 1_000_000` (`app/server/sessions-http.mjs:9`) |

**Bottom line**

- All three input paths — picker, drop, Ctrl+V — produce real `File` objects in Chromium
  and in the sandboxed Electron renderer. No preload or IPC is needed.
- Electron gives you **bytes only**. `File.prototype.path` is `undefined`, `window.webUtils`
  is `undefined`, and `process`/`require` are absent. Upload the bytes.
- Use `URL.createObjectURL(file)` for an immediate preview. It is cheap (no byte copy) but
  the decoded bitmap is not: budget `width × height × 4` bytes.
- **Do not base64 the bytes in the browser.** Raw `POST` of the `File`/`Blob` is the
  fastest and smallest path (10 MB: ~102 ms, +0 MB JS heap, +9.8 MB server RSS). Base64
  was ~582 ms, +31 MB JS heap, +52.5 MB server RSS, +33% wire bytes.
- Upload immediately, get an attachment id, and let the server build the CLI content
  blocks at send time. The existing `/api/sessions/:id/send` 1 MB JSON cap cannot carry
  normal screenshots/photos; a 1.2 MB body currently dies as a connection reset
  (`ECONNRESET` / failed fetch), not a clean 413.
- Practical caps: **10 MB per image**, **20–25 MB per generic file**, **8 files**, **40 MB
  per message**. Warn above 5 MB per image.

---

## 1. What works where

| Capability | Chromium 156 | Electron 45.5 | Notes |
|---|---|---|---|
| Ctrl+V screenshot/bitmap | yes | yes | Paste event had `types: ["Files"]`, one `kind:"file"` item, `type:"image/png"` |
| Ctrl+V copied file (Explorer) | yes | yes | Name and exact size preserved |
| `<input type=file multiple>` | yes | yes | Native dialog in Electron; Playwright bypasses it with `setInputFiles` |
| Drag/drop files | yes (synthetic) | yes (synthetic) | Real Explorer drag not automated; see §8 |
| Multi-file paste/drop | yes | yes | 3 files tested |
| Image dimensions via `createImageBitmap` | yes | yes | 512² and 1600² tested |
| Object URL preview | yes | yes | `blob:http://...` |
| `navigator.clipboard.read()` | resolved here; permission state `prompt` | resolved; permission state `granted` | Do not depend on it for Ctrl+V; see §2.4 |
| `File.path` | undefined | undefined | Removed in Electron 32+; unavailable without preload |
| `webUtils.getPathForFile` | n/a | unavailable | No preload by design |
| `showOpenFilePicker` | exists | exists | Not needed; `<input>` is simpler |
| Headless clipboard | **no** | n/a | Paste event fires with zero items |

Measured paste of an OS clipboard **bitmap** (640×480):

- File name `image.png`, type `image/png`, **13,474 bytes**, 640×480.
- Chromium re-encoded the bitmap to PNG; the source file was 6,683 bytes. **The bytes are
  not the original file bytes.**
- One item: `kind:"file"`, `type:"image/png"`; no `text/plain`, no `text/html`.

Paste of a **copied PNG file** from Explorer:

- File name `clipboard.png`, type `image/png`, **6,683 bytes** — exact original name/size.

This distinction matters: if exact bytes matter, use file copy/paste or the picker; a
screenshot is re-encoded by Chromium before the page sees it.

---

## 2. Exact mechanics and snippets

### 2.1 Paste (Ctrl+V)

Attach to the composer/textarea, not `document`, so paste in the session filter or other
inputs is not hijacked.

```ts
function filesFromClipboard(cd: DataTransfer | null): File[] {
  if (!cd) return []
  const files: File[] = []
  for (const item of Array.from(cd.items)) {
    if (item.kind !== 'file') continue
    const file = item.getAsFile()
    if (file) files.push(file)
  }
  return files
}

textarea.addEventListener('paste', (event) => {
  const files = filesFromClipboard(event.clipboardData)
  if (files.length === 0) return
  event.preventDefault()          // consume the file paste
  void addFiles(files, 'paste')
})
```

Observed event shape (synthetic image + text, Chromium and Electron):

```
types: ["text/plain", "Files"]
items: [{kind:"file", type:"image/png"}, {kind:"string", type:"text/plain"}]
files: ["noise-1mb.png"], sizes: [1053206]
```

**Text + image caveat.** With files present we call `preventDefault()`, which also drops the
`text/plain` item. A screenshot paste has no text, so this is fine. Copied web content can
contain both; if you care, read `clipboardData.getData('text/plain')` and insert it
manually before adding the files. Do not assume the default action inserts the image — it
does not; Chrome inserts nothing for an image file item.

`clipboardData.files` also contains the files in Chromium; `items` is the reliable way to
filter by `kind` and `type`. Deduplicate by `name + size + lastModified` if the same paste
can be handled by more than one listener.

There is **no permission prompt** for the paste event. This is the right path for Ctrl+V.

For a regression test, a synthetic paste works in both Chromium and Electron:

```ts
const dt = new DataTransfer()
dt.items.add(new File([pngBytes], 'shot.png', { type: 'image/png' }))
const event = new ClipboardEvent('paste', {
  bubbles: true, cancelable: true, clipboardData: dt,
})
textarea.focus()
textarea.dispatchEvent(event)
```

The `ClipboardEvent` constructor honored `clipboardData` in both; the PoC had a fallback
that defines the property on a plain `Event` in case a future build rejects it.

### 2.2 Drag/drop

`dragover` must call `preventDefault()` or the browser refuses the drop. Prevent the
window default too, otherwise a missed drop can navigate the page to the dropped file.

```ts
let depth = 0
zone.addEventListener('dragenter', (e) => {
  e.preventDefault(); depth++; zone.classList.add('hot')
})
zone.addEventListener('dragover', (e) => {
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
})
zone.addEventListener('dragleave', (e) => {
  e.preventDefault(); depth = Math.max(0, depth - 1)
  if (depth === 0) zone.classList.remove('hot')
})
zone.addEventListener('drop', (e) => {
  e.preventDefault(); depth = 0; zone.classList.remove('hot')
  void addFiles(Array.from(e.dataTransfer?.files ?? []), 'drop')
})

// Safety net: don't let a drop outside the zone replace the app.
window.addEventListener('dragover', (e) => e.preventDefault())
window.addEventListener('drop', (e) => {
  if (zone.contains(e.target as Node)) return
  e.preventDefault()
})
```

Observed `drop` for [PNG, TXT, SVG]:

```
types: ["Files"]
items: [{kind:"file", type:"image/png"}, {kind:"file", type:"text/plain"}, {kind:"file", type:"image/svg+xml"}]
files: ["noise-1mb.png", "notes.txt", "shape.svg"]
```

Folders: real file-system drags expose `DataTransferItem.webkitGetAsEntry()`; synthetic
events returned `null`. If you do not want recursive directory import in v1, check
`entry?.isDirectory` and show “folders are not supported”. `dataTransfer.files` may be
empty for a folder-only drag.

### 2.3 Picker

```tsx
<input
  ref={fileRef}
  type="file"
  multiple
  hidden
  accept="image/png,image/jpeg,image/webp,image/gif,.pdf,.txt,.md,.json"
  onChange={(event) => {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''   // allow choosing the same file again
    void addFiles(files, 'picker')
  }}
/>
<button type="button" onClick={() => fileRef.current?.click()}>add files…</button>
```

`accept` is only a dialog filter. Drag/drop and paste ignore it; validate after the fact.
Reset `input.value` after every selection or the second pick of the same file fires no
`change`.

### 2.4 Clipboard read fallback

`navigator.clipboard.read()` is not a substitute for the paste event:

- It returns `ClipboardItem`s; `item.getType('image/png')` gives a Blob. For an OS bitmap
  it returned a **13,474-byte** PNG at 640×480 (re-encoded, same as the paste event).
- Electron 45 on both the PoC origin and the real app origin reported permission
  `"granted"` and resolved. Electron's default permission handler grants it; no preload
  needed.
- In Chromium 156 on localhost it resolved even with permission state `"prompt"` and no
  explicit grant (Playwright-launched). This is environment-specific; a normal web origin
  can prompt or reject with `NotAllowedError`.
- Headless Chromium has an isolated/empty clipboard: the paste event fires with no items,
  and `read()` returns an item with no types. Do not use headless for clipboard tests.

If you add a “paste” button, handle `NotAllowedError` and fall back to telling the user to
press Ctrl+V. The document must be focused for `read()` in some Chromium builds. Do not ask
for clipboard permission at startup.

### 2.5 Preview, dimensions, remove

```ts
const url = URL.createObjectURL(file)
// <img src={url} alt="" onLoad={...} />

// remove / clear / unmount:
URL.revokeObjectURL(url)
img.remove()          // revoking does NOT unload an already-decoded <img>
```

Measured object-URL behavior for a 10.28 MB, 1600×1600 PNG:

| Operation | Result |
|---|---|
| Create URL + decode + display | 71.1 ms |
| `revokeObjectURL` | 0.07 ms |
| `fetch(url)` after revoke | rejected (`TypeError`) |
| New `Image().decode()` after revoke | rejected |
| Already-displayed `<img>` after revoke | still visible (`naturalWidth` 1600) |
| 100 URLs from one 10 MB blob | 20.8 ms create, 1.5 ms revoke, ~17 KB heap delta |

So URLs themselves are cheap and are not byte copies. The cost is the decoded bitmap:
1600×1600 RGBA = **10.24 MB**; a 4032×3024 phone photo = **48.8 MB** even if shown at
96 px. Use a thumbnail for the chip:

```ts
const bitmap = await createImageBitmap(file, { resizeWidth: 320, resizeQuality: 'high' })
// draw to canvas -> canvas.toBlob(...) -> URL.createObjectURL(thumbBlob)
bitmap.close()
```

Keep the original `File` for upload. Alternatively have the server return a thumbnail
after upload. `createImageBitmap` also gives you real `width`/`height` without a second
decode; close it promptly.

Only render `<img>` for an allowlist of raster MIME types (`image/png`, `image/jpeg`,
`image/webp`, `image/gif`). SVG goes through `<img>` safely script-wise (see §7) but can
reference external resources; treat it as a generic file in v1. If the app adds a CSP,
include `blob:` in `img-src` for previews.

### 2.6 Upload

```ts
async function uploadAttachment(file: File, sessionId: string, token: string) {
  const res = await fetch(`/api/attachments?session=${encodeURIComponent(sessionId)}`, {
    method: 'POST',
    headers: {
      'content-type': file.type || 'application/octet-stream',
      'x-skein-filename': encodeURIComponent(file.name),
      'x-skein-token': token,
    },
    body: file,                    // Blob/File streams directly; no FormData, no base64
    signal: abortController.signal,
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json() as Promise<{ id: string; name: string; type: string; size: number }>
}
```

Upload on add, not at send: 10 MB takes ~100 ms on loopback, errors surface immediately,
and the send payload stays under the 1 MB JSON cap. Allow at most 3 concurrent uploads.
`fetch` has no upload-progress event; for a visible bar use `XMLHttpRequest.upload.onprogress`
or just a spinner (loopback is fast). Abort on remove with `AbortController`.

Server side: stream the request to a randomly named file under a per-session temp dir,
count bytes as they arrive, and enforce the cap **before** writing more. Respond with 413
and drain the rest of the request; do not `req.destroy()` before writing the response (the
current 1 MB JSON reader does, and the browser sees `ECONNRESET`).

---

## 3. Transport results

Same page, same 1 MB / 10 MB PNG fixtures, loopback server, Chromium 156. Five rounds for
1 MB, four for 10 MB; medians shown. Full data:
`%TEMP%\skein-attach-poc\results-transport.json`.

| Size | Transport | Browser median | Server median | JS heap delta | Server RSS delta | Request bytes |
|---|---|---:|---:|---:|---:|---:|
| 1 MB | multipart | 51.0 ms | 12.7 ms | +0.01 MB | +1.8 MB | 1,053,390 |
| 1 MB | base64 JSON | 84.1 ms | 10.3 ms | +3.64 MB | +5.5 MB | 1,404,369 |
| 1 MB | raw | 50.8 ms | 12.2 ms | +0.01 MB | +1.0 MB | 1,053,204 |
| 10 MB | multipart | 115.9 ms | 85.2 ms | 0.00 MB | +20.0 MB | 10,281,315 |
| 10 MB | base64 JSON | **582.3 ms** | 93.5 ms | **+31.0 MB** | **+52.5 MB** | **13,708,642** |
| 10 MB | raw | **102.4 ms** | 71.2 ms | 0.00 MB | +9.8 MB | 10,281,128 |

Base64 overhead is exactly `4 × ceil(n / 3)`: 10,281,122 → 13,708,164 characters
(1.3335×). `FileReader.readAsDataURL` of that file took 45.9 ms; `arrayBuffer` + chunked
`btoa` took 112.3 ms and produced the same length. The data URL string alone is 13.7 M
chars; V8 stored strings can be 1 or 2 bytes/char, and the JSON body makes a second copy.
Observed upload heap delta was **+31 MB for a 10 MB file (~3×)**.

**Recommendation: raw bytes, one request per file.**

- Fastest for the 10 MB case, lowest server memory, no boundary parser, no base64 copy.
- Metadata travels in `X-Skein-Filename` (percent-encoded) and `Content-Type`. The server
  picks the storage path; never accept a path from the client.
- Multiple files are N parallel requests (cap concurrency at 3–4). On loopback this is
  cheaper and simpler than one multipart request.
- Multipart is fine if you specifically want one request for several files, but use a
  streaming parser. A naive buffer-the-whole-body parser added +20 MB of server RSS for a
  10 MB file and buys nothing here.
- Base64 only makes sense if the channel is locked to JSON. This one is not: both the Vite
  middleware and the standalone Node server can accept an upload route. Keep base64 for the
  final CLI image block (server-side), not for browser→server.

The app's current JSON cap is 1 MB (`sessions-http.mjs:9`). A 900 KB JSON body is accepted
and reaches the registry; a 1.2 MB body makes the server destroy the socket, so the client
sees a connection reset rather than 413 (Node fetch: `ECONNRESET`; Chromium: failed fetch /
`net::ERR_CONNECTION_RESET`). Attachments must not go through `/send` as base64.

---

## 4. Handoff to the CLI (bytes vs paths)

The wire protocol is covered in **`ATTACHMENTS-NOTES.md`**; this section is only the
client-side handoff. The server owns the `claude` child and its stdin, so the browser
should send only attachment **ids** with the message; the server resolves ids to files and
builds the content blocks.

A sibling probe in this workspace already verified the two inline shapes below by running
`claude.exe` 2.1.327 with the app's spawn flags (results in
`%TEMP%\skein-attach-probe\`; run separately from this probe):

- **Image block — works.** User content `[text, image]` with
  `source: {type:'base64', media_type:'image/png', data:'…'}` was understood; the model
  answered the letter shown in a 96×96 PNG.
- **Text document block — works.** `{type:'document', source:{type:'text',
  media_type:'text/plain', data:'…'}}` was read; the model returned the secret token.
- **Path mention — slower and tool-dependent.** A text instruction to read `note.txt` only
  worked when the `Read` tool was available. It is not a substitute for an inline block
  when you need deterministic attachment handling.

Suggested server-side assembly:

```ts
const content: unknown[] = []
if (text.trim()) content.push({ type: 'text', text })

for (const a of attachments) {
  if (a.kind === 'image') {
    content.push({
      type: 'image',
      source: {
        type: 'base64',
        media_type: a.mediaType,             // image/png | image/jpeg | image/webp | image/gif
        data: (await fs.readFile(a.path)).toString('base64'),
      },
    })
  } else if (a.kind === 'text') {
    content.push({
      type: 'document',
      source: { type: 'text', media_type: 'text/plain', data: await fs.readFile(a.path, 'utf8') },
    })
  } else {
    content.push({ type: 'text', text: `Attached file: ${a.path}` }) // model must Read it
  }
}

writeLine({ type: 'user', message: { role: 'user', content } })
```

Notes:

- `app/server/live-session.mjs:207` currently accepts only `send(text)` and writes
  `content: [{type:'text', text}]`. It also rejects empty text. Both need to change for
  image-only or attachment-only messages.
- Keep image `media_type` to the four types above. AVIF/HEIC/SVG are previewable in some
  cases but should not be sent as inline images without conversion; treat them as generic
  files.
- For generic binaries and PDFs, a path plus a clear instruction is the cheap v1 route.
  The CLI must have `Read` available and the file must be readable from its cwd/permission
  scope. Stage generic files under the session cwd (e.g.
  `.skein/attachments/<session>/<name>`) or start the session with `--add-dir`; an OS temp
  path may be outside the CLI's permission scope. Inline `document` support for PDF was
  **not** verified live; only the text/plain shape was. Path + `Read` is the uniform route.
- Do not assume `@path` expansion in `-p --input-format stream-json`; the sibling probe
  used a plain “read this file” instruction, not `@`. Treat `@` as unverified.
- Sending a large attachment message immediately after spawn may race CLI init. The sibling
  probe saw sends before `system/init` time out; the app currently writes immediately. If
  you add attachments, consider waiting for the first `system/init` (or at least keep the
  existing text path's behaviour under test) before writing a multi-megabyte content line.
- Build `content` as an **array of block objects**. The CLI silently drops a malformed
  user frame (`content must be a string or an array of block objects`) with no stdout
  event and no result; the app would show its local echo and spin forever. Validate
  before writing and keep the existing no-result timeout. See `ATTACHMENTS-NOTES.md`.
- A 10 MB image becomes ~13.7 MB of base64 **inside the JSON line** to stdin. That is
  acceptable once, but it is another reason to cap images at 5–10 MB.

Cleanup: if the bytes are inlined into the message, the temp file can be deleted after the
write completes (or after the turn result, to be safe). If the model gets a path, keep the
file until the turn result, then delete it. A TTL sweep catches crashes.

---

## 5. Limits and recommended caps

### Client

| Limit | Recommendation | Measured / rationale |
|---|---|---|
| Per image | **10 MB transport cap**, warn >5 MB | 10.28 MB file previewed and uploaded fine; **10 MB is not an API cap**. Downscale/transcode before inlining; target under the API's 5 MB/image ceiling |
| Per generic file | **20–25 MB** | 10 MB measured; do not let one file exceed the server cap |
| Files per message | **8** | UI and model-context sanity; stay well below the API's per-request image count |
| Total per message | **40 MB** | 8 × 10 MB images would be 80 MB; enforce a total |
| Image dimensions | **8000 × 8000** | decode budget `4×W×H`; 4032×3024 = 48.8 MB bitmap |
| Filename display | 120 chars | server truncation tested at 80-char stem |
| Text | existing | unchanged |

`File` objects themselves are lazy; selecting a 1 GB file does not read it. The cost
appears when you call `arrayBuffer()`, `FileReader`, `createImageBitmap`, or upload.
`FileReader.readAsDataURL` creates a string of `4×ceil(n/3)` characters plus the prefix.
V8's max string length is **536,870,888** chars (Node 22/V8 12.4; Chrome similar), so a
data URL for a file above roughly 400 MB cannot exist, and memory will fail far earlier.
Never base64 a user file in the renderer.

### Server

| Limit | Recommendation |
|---|---|
| Raw upload body | **25 MB** per request |
| Multipart body (if used) | **30 MB**, streaming parser |
| JSON control bodies | keep **1 MB** (ids and text only) |
| Attachments per session | 8 per message, 40 MB aggregate; sweep old files |
| Disk | images/inline staging under OS temp or Electron `userData`; generic files under the session cwd (`.skein/attachments/<session>/`) so `Read` can access them; TTL 1 h |

Reject with `413` and a JSON error. Drain or pause the request before ending; do not kill
the socket before the response is flushed. The current 1 MB reader's `req.destroy()`
produces a client-side network error, which is a bad UX for “file too large”.

---

## 6. Recommended flow for Skein

1. **Add** from picker/drop/paste → validate count, size, and MIME.
2. **Preview** immediately with an object URL (raster only; 320 px thumbnail if possible).
3. **Upload** raw bytes in parallel (max 3). State per attachment: `local → uploading →
   ready | error`. Keep the local `File` for retry.
4. **Show** a chip with thumbnail, sanitized name, size, type badge, remove ×, upload
   spinner/error. Disable send while any attachment is uploading (or allow and block on
   send).
5. **Send** `{ text, attachmentIds }` through a JSON endpoint; the server resolves ids,
   builds the content blocks, writes the CLI line. Message can be text-only, file-only, or
   both — relax `canSend`/`send()` accordingly (use a placeholder text block for
   attachment-only if the CLI requires one).
6. **Clear** the composer only after the send succeeds; revoke preview URLs and remove
   `<img>` nodes.
7. **Remove/cancel** aborts the upload, calls `DELETE /api/attachments/:id`, revokes the
   URL, and removes the node.
8. **Cleanup** server temp files after the turn result, on session close, and by TTL sweep.

Suggested state:

```ts
type Attachment = {
  localId: string
  file: File
  name: string          // sanitized for display
  type: string
  size: number
  kind: 'image' | 'text' | 'file'
  previewUrl?: string
  status: 'local' | 'uploading' | 'ready' | 'error'
  remoteId?: string
  error?: string
}
```

| | Image | Generic file |
|---|---|---|
| Preview | `<img>` from object URL (raster allowlist) | icon + name + size |
| Upload | raw bytes | raw bytes |
| CLI handoff | inline `image` block (base64) | text path + `Read`, or `document` for small text |
| Limits | 10 MB transport; target <5 MB inline; png/jpeg/gif/webp; downscale | 20–25 MB; any type the agent can read |
| Cleanup | after send/turn result | after turn result (the agent may reopen it) |

Do not store the base64 in React state. Do not create object URLs during render (React
StrictMode runs effects twice in dev); create once when the file is added and revoke in the
remove/unmount path.

---

## 7. Risks and edge cases

### Clipboard permissions

Paste events need no permission and are the dependable Ctrl+V path. `clipboard.read()` is
permission-gated in the spec; Electron grants it by default, Chromium on localhost resolved
it here even with state `prompt`, but that is not portable. Headless/CI cannot test the OS
clipboard. If you add a paste button, handle `NotAllowedError` and keep Ctrl+V as the
primary path.

### Electron sandbox / no preload

Confirmed in the real app window and in a separate sandboxed `BrowserWindow`:

```
process: undefined, require: undefined, window.webUtils: undefined,
File.prototype.path: undefined
```

You cannot get a filesystem path from a drop or picker. Upload the bytes. Do not add a
preload just for paths; that weakens the sandbox and is unnecessary for this feature.

### Large files and previews

The decoded bitmap is the memory spike, not the object URL. A 10 MB JPEG can be 50 MB
decoded. Use a resized thumbnail and `loading="lazy"`; close `ImageBitmap`s. Chrome's
`performance.measureUserAgentSpecificMemory()` did not attribute decoded image memory in
this build (reported ~1.3 MB total while a 1600² image was displayed), so budget `4×W×H`
rather than trusting that API.

### SVG and MIME spoofing

Tested:

- SVG with `<script>` rendered in `<img>` at 80×80; `window.__svgPwned` stayed `null`.
  Scripts do not execute in the `<img>` context. It can still reference external
  resources; do not inline it, do not use `<object>`/`<iframe>`, and do not serve it from
  the app origin as active content.
- A text file named `fake.png` with `type: image/png` produced a broken preview
  (`naturalWidth 0`) and the server sniffed `application/octet-stream`.
- An HTML file named `page.html` got a generic card, not a preview; no script ran.

Treat `file.type` and the filename as untrusted. Sniff magic bytes server-side; allowlist
raster types for inline image blocks. STL/PDF/office files are generic files.

### Filename hygiene

Tested against the probe's sanitizer (which uses a UUID for the stored name):

| Input | `originalName` | Stored name | Safe? |
|---|---|---|---|
| `../../evil.png` | `evil.png` | `<uuid>.png` | yes |
| `..\..\evil.png` | `evil.png` | `<uuid>.png` | yes |
| `CON.png` | `CON.png` | `<uuid>.png` | yes (UUID protects storage) |
| `invoice\u202Egnp.exe` | `invoicegnp.exe` | `<uuid>.exe` | **extension risk** |
| `a<b>c:"d"\|e?f*g.png` | `a_b_c__d__e_f_g.png` | `<uuid>.png` | yes |
| `.hidden` | `hidden` | `<uuid>` | yes |
| 300-char name | 80-char stem + `.png` | `<uuid>.png` | yes |

Do:

- store as `<uuid>` plus an extension derived from the **sniffed type allowlist**, never
  from the client name; the probe kept `.exe` because it used the client extension. A
  random `.exe` in a temp dir is not executable over HTTP, but it is a needless hazard if
  the file is ever opened or served.
- strip path separators, control chars, bidi overrides (U+202A–U+202E, U+2066–U+2069),
  `<>:"|?*`, leading dots, trailing dots/spaces; cap length.
- keep the original name only as display metadata, and show the extension/type badge
  separately so an RTL override cannot disguise it.
- use `fs.open(path, 'wx')` or a UUID that cannot collide; never `path.join(uploadDir,
  clientName)`.
- if serving files back, set `Content-Disposition: attachment`, `X-Content-Type-Options:
  nosniff`, a strict CSP, and a dedicated origin/port. Better: do not serve uploads to the
  browser at all.

### Loopback upload endpoint is unauthenticated

`multipart/form-data` is a CORS-simple request: a malicious web page can POST a form to
`http://127.0.0.1:<port>/api/attachments` without reading the response. That can fill the
disk or feed files to the app. Raw `application/octet-stream` with a custom header triggers
a preflight, but do not rely on that alone.

- Require a random per-app-run token in `X-Skein-Token` (custom header → preflight), or
  check `Origin`/`Sec-Fetch-Site` against the app origin and reject others.
- Keep the server bound to `127.0.0.1`.
- Cap per-request and per-session bytes; sweep temp files.
- Never accept a destination path, only bytes + a sanitized display name.

### Drag/drop navigation

Not conclusively tested with a real Explorer drag: a CDP `Input.dispatchDragEvent` did not
fire the page handlers or navigate, so treat it as synthetic-only. Chromium's normal
behavior for dropping a file on a page is to navigate/open it. The window-level
`dragover`/`drop` preventDefault is cheap insurance; Electron's `will-navigate` guard also
blocks top-level navigation away from the app origin, but browser mode has no such guard.

### Other

- Pasting the same image twice yields two identical `File`s; dedupe if that is annoying.
- Clipboard bitmap bytes are Chromium's re-encode, not the original; file copy/paste
  preserves bytes.
- HEIC/AVIF may not decode in Chromium on Windows; show a generic card instead of a broken
  image and do not send them inline.
- `accept` is advisory; drag/drop and paste bypass it.
- Do not auto-upload to a remote service. Keep everything on loopback/temp.

---

## 8. PoC artifacts, commands, results

All PoC files are under `%TEMP%\skein-attach-poc\`. No app files were modified.

| File | Purpose |
|---|---|
| `server.mjs` | Zero-dep Node server: static page + `/upload/multipart`, `/upload/base64`, `/upload/raw`; writes to `uploads/` |
| `index.html`, `poc.js` | Standalone composer with picker, drag/drop, paste, preview, remove, base64 and upload helpers |
| `browser-probe.mjs` | Chromium: synthetic paste/drop/picker, base64 cost, object URLs, uploads, real OS clipboard (headed) |
| `transport-probe.mjs` | 5×/4× repeats of the three transports, medians |
| `electron-probe.mjs` | Launches the real Electron shell, opens a second sandboxed window at the PoC page, repeats paste/drop/picker/uploads/clipboard |
| `electron-app-probe.mjs` | Opens a real session in the app, checks the composer, dispatches a paste |
| `electron-app-clipboard.mjs` | Clipboard read on the real app origin |
| `electron-memory-probe.mjs` | Electron process working-set snapshots (noisy; see caveat) |
| `security-probe.mjs` | SVG script execution, MIME spoofing, nasty filenames |
| `app-cap-probe.mjs` | Confirms the existing 1 MB JSON cap and the 1.2 MB `ECONNRESET` |
| `clipboard-*.mjs`, `drag-nav-probe.mjs`, `mem-probe.mjs`, `smoke.mjs` | Focused follow-ups |

Run:

```powershell
cd $env:TEMP\skein-attach-poc
$env:PORT='65200'; node --expose-gc server.mjs
# in another shell:
node browser-probe.mjs
$env:HEADED='1'; node browser-probe.mjs; Remove-Item Env:\HEADED
node transport-probe.mjs
node electron-probe.mjs
node electron-app-probe.mjs
node security-probe.mjs
node app-cap-probe.mjs
```

The Playwright scripts import the Node playwright package from the npx cache:
`file:///C:/Users/dev/AppData/Local/npm-cache/_npx/0123456789abcdef/node_modules/playwright/index.mjs`.
They launch `ms-playwright/chromium-1248/chrome-win64/chrome.exe` (Chrome 156) and the
repo's `app/node_modules/electron/dist/electron.exe`.

Result files:

- `results-headless.json` — synthetic browser run
- `results-headed.json` — OS clipboard run (bitmap and file paste, `clipboard.read`)
- `results-electron.json` — Electron shell, real app composer paste, app-origin clipboard
- `results-transport.json` — transport rounds and medians
- `results-security.json` — SVG/MIME/filename results
- `results-electron-memory.json` — process working-set snapshots (GC-lagged; do not cite
  the absolute numbers as precise)

Screenshots:

- `%TEMP%\skein-attach-poc\shot-poc-headed.png` — paste preview + log
- `%TEMP%\skein-attach-poc\shot-poc-electron.png` — same flow in the Electron shell
- `%TEMP%\skein-attach-poc\shot-app-composer.png` — the real Skein composer after opening
  a session (paste is currently ignored; no attachment UI exists)

Notable console noise in the PoC: a 404 for the favicon and `ERR_FILE_NOT_FOUND` from
probing SVG/HTML previews. No app errors.

---

## 9. Open questions / not tested

- Real Explorer drag/drop into Electron (OS-level automation) — synthetic DataTransfer
  only. Directory entries (`webkitGetAsEntry`) were not exercised with a real drop.
- PDF/Office inline `document` blocks in the CLI; only `text/plain` was verified by the
  sibling probe.
- `@path` expansion in `-p --input-format stream-json`; the sibling probe used a plain
  “read this file” instruction.
- Claude Code's current image resize/limit behavior and whether it re-encodes before the
  API; verify against the installed 2.1.327 before setting the final 5 vs 10 MB cap.
- Persisting attachments across reload/resume. Recommendation: don't in v1; keep files in
  temp and clear on session close.
- Multi-image ordering and model attention; send in the order shown in the composer.
- Clipboard formats from Office apps (often image + HTML + RTF); if both text and image
  matter, handle the text explicitly instead of `preventDefault`-and-drop.
