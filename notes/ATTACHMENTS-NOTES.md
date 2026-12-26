# Attachments on `--input-format stream-json` — Claude Code 2.1.327

Probed 2026-11-30 against `claude.exe 2.1.327` (native build, `C:\Users\dev\.local\bin\claude.exe`).
Temp harness only (`%TEMP%\skein-attach-probe\send.mjs`); no app code changed, no commit
made by this probe.

## TL;DR

- **Images work end-to-end.** A user frame can carry the normal Anthropic Messages
  `image` block with inline base64. The model saw a white "T" on green and said so.
- **Documents have a block too.** `{"type":"document","source":{"type":"text",...}}`
  was accepted and the model read the token out of it. The type surface also models
  inline base64 PDFs.
- **There is no generic `file` block.** Only `text`, `image`, `document`,
  `search_result`, `tool_use`, `tool_result`, `thinking` are modelled. Arbitrary
  files (xlsx, zip, code, …) must exist on disk and be referenced by path; the agent's
  `Read` tool opens them. That fallback was confirmed live.
- Images are persisted **inline as base64** in the session's `user` entry, plus a
  byte-identical best-effort cache copy under `%TEMP%\claude\...\images\1.png` and an
  `isMeta` companion entry with a `[Image: source: <path>]` text note.
- A malformed user frame is **silently dropped** by the CLI (`Dropping malformed user
  frame: content must be a string or an array of block objects` in the debug log); no
  stdout event, no session file, no `result`. The app must validate before writing and
  keep its turn timeout.

## What the app sends today

`app/server/live-session.mjs:218`:

```js
this.writeLine({
  type: 'user',
  message: {
    role: 'user',
    content: [{ type: 'text', text }],
  },
})
```

The probe used exactly that envelope, with extra blocks appended to `content`. No
`session_id` or `parent_tool_use_id` is needed on the frame.

## Accepted content block shapes

### Image — accepted

```json
{"type":"user","message":{"role":"user","content":[
  {"type":"text","text":"Which letter does this picture show? Reply in one short sentence."},
  {"type":"image","source":{"type":"base64","media_type":"image/png","data":"<base64>"}}
]}}
```

Observed `result` (session `f0e1d2c3-0000-4000-8000-000000000001`):

```text
The picture shows a white letter "T" on a green background.
subtype=success is_error=false num_turns=1 cost=$0.0300000
```

Test image: 96×96 PNG, 970 bytes (white "T" centered on `rgb(0,120,60)`), base64
1,296 chars. The image reached the model unchanged — the decoded base64, the cache
file, and the source PNG all have SHA-256
`0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF`.

The embedded SDK type docs in the binary describe the source as: *"Where the image
bytes come from (inline base64, a URL, or a file upload)"*, with media types
`image/jpeg`, `image/png`, `image/gif`, `image/webp`. Only the inline-base64 PNG shape
was exercised; URL and Files-API sources were not. The first shape worked, so no
alternate shape was tried. `init` resolved `--model sonnet` to `claude-sonnet-5-5`.

### Document — accepted

```json
{"type":"user","message":{"role":"user","content":[
  {"type":"text","text":"Which harvest token does the attached document give? Reply with the token only."},
  {"type":"document","source":{"type":"text","media_type":"text/plain","data":"The harvest token is ORCHARD-ROW-0001."}}
]}}
```

Observed `result` (session `f0e1d2c3-0000-4000-8000-000000000002`):

```text
ORCHARD-ROW-0001
subtype=success is_error=false num_turns=1 cost=$0.0200000
```

The embedded type docs say the document source can be *"inline base64 PDF, inline
text, inline blocks, a URL, or a file upload"*. `application/pdf` and `text/plain`
are the named media types. Only the inline-text form was exercised.

### Text — accepted; bare string is valid shorthand

Normal text blocks are already in use. The CLI's own parser error also says a frame's
`content` may be *"a string or an array of block objects"*, so
`"content": "hello"` is another valid shorthand (not live-tested). The app always sends
an array; keep doing that.

### Generic file — no block

There is no `{"type":"file", ...}` content block in the modelled request union
(text, image, document, search_result, tool_use, tool_result, thinking). OpenAI-style
`input_image` / `input_file` strings also appear in the binary, but for a different
API surface — do not send them here.

Practical routes for a file:

1. Write it into the working directory (or a directory passed with `--add-dir`) and
   put the absolute path in the text.
2. Let the agent call `Read` (confirmed below). PDFs can also travel as a `document`
   block, but path + `Read` is the uniform route.

## File-on-disk + `Read` fallback — confirmed

Prompt: `Open note.txt in the working folder and answer with the harvest token only.`
with `--tools Read`, `note.txt` = `The harvest token is ORCHARD-ROW-0001.`

Session `f0e1d2c3-0000-4000-8000-000000000003`:

```text
user      Open note.txt in the working folder and answer with the harvest token only.
assistant tool_use(Read) {"file_path":"C:\\work\\orchard\\note.txt"}
user      tool_result 1  The harvest token is ORCHARD-ROW-0001.
assistant ORCHARD-ROW-0001
subtype=success is_error=false num_turns=2 cost=$0.1000000
```

So text + a path is a complete attachment mechanism for any file the agent can read.

## How the image is persisted

Session file:
`~/.claude/projects/C--work-orchard/f0e1d2c3-0000-4000-8000-000000000001.jsonl`
(146,000 bytes, 33 entries).

Entry 3 is a normal top-level `user` entry (not an `attachment`). Sanitized:

```json
{
  "parentUuid": null,
  "isSidechain": false,
  "promptId": "f0e1d2c3-...",
  "type": "user",
  "message": {
    "role": "user",
    "content": [
      {"text": "Which letter does this picture show? ...", "type": "text"},
      {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "<1,296 chars>"}}
    ]
  },
  "uuid": "f0e1d2c4-...",
  "timestamp": "2026-11-30T12:00:00.000Z",
  "imagePasteIds": [1],
  "permissionMode": "acceptEdits",
  "promptSource": "sdk",
  "turnOrigin": "sdk",
  "entrypoint": "sdk-cli",
  "cwd": "C:\\work\\orchard",
  "sessionId": "f0e1d2c3-...-000000000001",
  "version": "2.1.327"
}
```

- Image block keys: `type`, `source`; source keys: `data`, `type`, `media_type`.
- `imagePasteIds: [1]` is the CLI's marker for a user-supplied image block. It was set
  even though the frame came from stream-json, not the TUI paste path.
- The base64 is **inline in the transcript**, not a pointer. 970 decoded bytes.
- Entry 9 is a companion `user` entry, `isMeta: true`, `turnCompanion: true`, whose
  only content is:
  `[Image: source: C:\Users\dev\AppData\Local\Temp\claude\0123456789abcdef\f0e1d2c3-...\images\1.png]`
- The cache file `%TEMP%\claude\0123456789abcdef\<session-id>\images\1.png` is
  byte-identical to the source (970 bytes, same SHA-256). Treat it as best-effort:
  older temp caches can be cleaned up (an older session's cache path was already
  gone); the JSONL base64 is the durable copy.
- No image- or file-specific `attachment` entry is written. The `attachment` entries
  in this session were `environment`, `model`, `instructions`, `budget_usd`,
  `session_context`, `date`, `credential_org`, `advisor_tool`, `prompt_snapshot`,
  `deferred_tools_delta`, `mcp_instructions_delta`.
- The API-bound copy (`api-request-blob`, internal) contains the text block, the
  inline image, **and** the `[Image: source: …]` text note the CLI appends.

Document persistence is simpler (session `f0e1d2c3-...-000000000002`): the `document` block is
stored inline in the `user` entry exactly as sent; no temp cache file, no
`imagePasteIds`, no companion meta entry.

App-side consequence: on reload the image lives only in `message.content`, and the
current loader/renderer drops it. `app/server/session-loader.mjs:48`
(`textFromContent`) keeps only `type === 'text'`; `app/src/model.ts:297-333` handles
user `text` and `tool_result` only. `session-loader.mjs:138` skips `isMeta` entries,
so the `[Image: source: …]` note is not rendered either. Rendering a user image on
reload needs a small app-side change later; not made now.

## Limits

- **Formats**: `image/jpeg`, `image/png`, `image/gif`, `image/webp` — enforced by the
  API; the binary carries this validation message:

  ```text
  messages.\d+.content.\d+.image.source.base64.media_type: Input should be
  'image/jpeg', 'image/png', 'image/gif' or 'image/webp'
  ```
- **Per-model pixels/tokens** (from the embedded model table):
  - `claude-sonnet-5-5` (the resolved test model): `maxWidth 2576`, `maxHeight 2576`,
    `maxImageTokens 4784`.
  - `claude-haiku-4-5`: 1568×1568, 1568 tokens.
  - `claude-fable-5.x`: 2576×2576, 4784 tokens.
- The normalization path *"check[s] every image against the model's size limit"* and
  contains resize/drop strings (`Resizing to`, `Still too large`,
  `images or documents are too large`). Oversize behaviour was **not** exercised.
- No local base64-size cap was observed for stream input. The Anthropic API's
  documented 5 MB-per-image cap still applies (external limit, not exercised here);
  enforce a client-side cap below it.
- The probe image was tiny (970 B / 96×96), so no client-side resize or truncation
  occurred.
- No per-message image-count limit was observed. Context cost is the real bound:
  up to 4,784 image tokens each, re-sent on every turn.

## Failure mode worth designing around

An early probe was accidentally sent with `content` as one object instead of an
array. The CLI did **not** exit or print a normal error; its debug log said:

```text
[ERROR] Dropping malformed user frame: content must be a string or an array of block objects
```

No `system/init`, no `result`, no session file, no API call ($0.00), and the turn
waited until the harness timed out. The same happened on two retries. The app writes
the local user echo before the CLI sees the frame, so this failure would look like a
phantom user message with a spinner forever. Validate content arrays app-side; keep
the existing no-result timeout.

## Recommendation for the app

Transport (picker/drop/paste, raw upload, existing 1 MB JSON cap) is covered in
`ATTACHMENTS-CLIENT-NOTES.md`; this section only says what the wire needs. The key
constraint: **do not base64 images in the browser and do not put them in the
`/api/sessions/:id/send` JSON body** — `MAX_BODY_BYTES = 1_000_000`
(`app/server/sessions-http.mjs:9`) cannot carry a normal screenshot. Upload raw bytes
first; build the CLI content blocks server-side at send time.

### Images (paste / drop / picker)

1. Paste/drop/picker gives a `File` in Chromium and Electron. Electron exposes bytes
   only (`File.path` is undefined); POST the `File`/`Blob` raw to an attachment
   endpoint (see client notes §2.6) and get `{ id, name, type, size }`. Keep an
   object URL for the thumbnail; upload on add, not at send.
2. Server-side, at send time, read the stored bytes, validate/transcode/downscale,
   then base64-encode and build:

   ```js
   content: [
     { type: 'text', text },
     ...images.map(i => ({
       type: 'image',
       source: { type: 'base64', media_type: i.mediaType, data: i.dataBase64 },
     })),
   ]
   ```

   Text first, then one block per image. A turn with only an image and no text
   should still include a short text block (e.g. the user's caption) so the local
   echo and the transcript have something readable.
3. Store the attachment id/path on the local `skein_local` user event and render the
   thumbnail from app storage (or the JSONL image block) after reload. Do not store
   only the CLI's `%TEMP%\claude\...` cache path: it is best-effort and can disappear.
4. Limits: accept jpeg/png/gif/webp (transcode HEIC/AVIF/BMP/TIFF first), downscale
   longest edge to ≤2576 px (≤1568 for haiku), and keep the base64 payload under the
   API's ~5 MB/image ceiling (target ≤4 MB). The client notes' 10 MB upload cap is a
   transport cap, not an API cap; warn above 5 MB per image. Reject zero-byte files.
5. Practical message bounds from the client probe: 8 files, 40 MB total. Cost is the
   other bound: an image can add up to ~4.8k input tokens and is re-sent every turn.
   Attach only what the turn needs; show the image count in the turn footer.

### Generic files

- Treat them as **workspace files**, not message blocks. Upload raw bytes, have the
  server write them into the session cwd (e.g.
  `.skein/attachments/<session>/<name>`), keep the original name, and send
  `Attached file: C:\abs\path\to\name` (or a short markdown link) in the text.
- For files outside cwd, either copy them in or start the session with `--add-dir`;
  otherwise `Read` will be blocked.
- PDFs may go as a `document` block with `source.type:"base64"` and
  `media_type:"application/pdf"` (type-supported, not live-tested), but path +
  `Read` is the one route that works for every file type and keeps the bytes out of
  every subsequent request.
- Small text files can go as an inline `document` text block (tested), but path +
  `Read` is better for anything the agent may reopen or edit.

### What stays app-side

Clipboard/file reading, raw binary upload and staging, MIME sniffing, transcoding,
downscaling, base64 encoding at the CLI boundary, thumbnail rendering, size/type
validation, local echo, transcript rendering of image blocks, attachment cleanup, and
cost display. The CLI side is only the model call and its temp cache — no app hook
controls that cache.

## Commands

Harness is in `%TEMP%\skein-attach-probe` (not in the repo). Probe spawn args — the
app's flags plus cost controls, with `--forward-subagent-text` omitted because no
subagents were used:

```text
claude.exe -p --input-format stream-json --output-format stream-json --verbose \
  --include-partial-messages --permission-mode acceptEdits --effort low \
  --max-budget-usd 0.90 --session-id <uuid> --model sonnet --tools ""
```

```powershell
# 96x96 PNG: white T on green
Add-Type -AssemblyName System.Drawing
$bmp = New-Object System.Drawing.Bitmap 96,96
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.Color]::FromArgb(0,120,60))
$f = New-Object System.Drawing.Font('Arial',64,[System.Drawing.FontStyle]::Bold)
$fmt = New-Object System.Drawing.StringFormat
$fmt.Alignment = 'Center'; $fmt.LineAlignment = 'Center'
$g.DrawString('T',$f,[System.Drawing.Brushes]::White,(New-Object System.Drawing.RectangleF(0,0,96,96)),$fmt)
$bmp.Save("$env:TEMP\skein-attach-probe\probe-a.png",[System.Drawing.Imaging.ImageFormat]::Png)

cd $env:TEMP\skein-attach-probe
node send.mjs content-image.json image1        # image block
node send.mjs content-doc.json doc1            # document block (inline text)
node send.mjs content-filepath.json path4 --tools=Read   # text + path + Read
```

`send.mjs` writes `<prefix>.events.jsonl`, `.stderr.log`, `.summary.json`, and waits
for `system/init` before writing the frame (25 s fallback). The image and document
frames were instead written immediately after spawn, exactly like the app does, and
were accepted; both orderings work.

## Cost

| Probe | Session | API result | Cost |
|---|---|---|---|
| Image block (PNG base64) | `…000000000001` | success, "T" white on green | **$0.0300000** |
| Document block (inline text) | `…000000000002` | success, token returned | **$0.0200000** |
| Text + path + `Read` | `…000000000003` | success, token returned | **$0.1000000** |
| Malformed frame ×3 | none | dropped before API | $0.0000000 |
| Empty-stdin startup check | none | exited before API | $0.0000000 |
| **Total** | | | **$0.1500000** |

Budget guard was `--max-budget-usd 0.90` per turn; actual spend $0.15, under the
$1.00 cap. No subagents were used.

## Not tested

- PDF `document` blocks (`application/pdf`) and URL / Files-API image sources.
- Oversize-image behaviour (resize vs. omit) and the exact base64 cap.
- Multiple images in one frame; a `{"type":"file"}` block (not part of the modelled
  content union, so not attempted).
- macOS/Linux paths — only Windows 2.1.327 was probed.

## Evidence

- `%TEMP%\skein-attach-probe\image1.summary.json` / `.events.jsonl`
- `%TEMP%\skein-attach-probe\doc1.summary.json` / `.events.jsonl`
- `%TEMP%\skein-attach-probe\path4.summary.json` / `.events.jsonl`
- `~/.claude/projects/C--work-orchard/`
  `…000000000001.jsonl`, `…000000000002.jsonl`, `…000000000003.jsonl`
- Binary strings for the SDK type docs / model table (`ImageBlock`, `DocumentBlock`,
  `image_limits`, media-type validation) — read-only scan of `claude.exe`.
