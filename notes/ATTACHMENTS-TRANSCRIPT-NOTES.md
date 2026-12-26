# Attachments in the transcript — implementation notes

**Status:** implemented, uncommitted. **Spend:** $0 (no model/API calls).
**Scope:** live optimistic echo, reload merge, image thumbnails, document chips.
**Not changed:** CLI wire frames, upload endpoint/security, `Composer.tsx`,
`DraftView.tsx`, context ring, mock gallery.

## Root cause

A prompt with a generic file and an image is **one** CLI user entry, not two.
The server builds `[text, "[Attached file: <name> at <path>]", image]` in one
frame (`attachments.mjs:342-347`), and the CLI persists it as one user entry.
The real repro is
`~/.claude/projects/C--work-orchard/f0e1d2c3-0000-4000-8000-000000000004.jsonl`
line 38:

```
user
  content[0] text  "Which tree is in this photo?"
  content[1] text  "[Attached file: harvest-list at C:\...\skein-attachments\...\f0e1d2c3-....txt]"
  content[2] image {source:{type:"base64", media_type:"image/webp", data:"...56,000 chars"}}
```

`buildModel` pushed one `TextEntry` per text block (`model.ts:457-491` before
this change), so the prompt text and the attachment note became two USER
articles. The image block was ignored because the user branch handled only
`text` and `tool_result`, and `TextEntry` had no attachment field. The old
`readMain` passed the one entry through unchanged (now
`session-loader.mjs:365-454` normalizes it).

A second, related duplicate appeared while the session was live: the local
echo is text-only (`live-session.mjs:334-351`) and the dedupe key joined all
text blocks (`session-registry.mjs:17-34`). The imported key therefore became
`"Which tree is in this photo? [Attached file: ...]"` while the echo key stayed
`"Which tree is in this photo?"`; the echo survived. A simulation showed 3 text rows
(2 imported + 1 echo). The loader now strips the note, so both keys are the
prompt text and the echo is dropped.

## What changed

| Area | Change |
|---|---|
| `app/server/session-loader.mjs` | `splitUserAttachments` extracts top-level `image`/`document` blocks and `[Attached file: ...]` notes into `skein_attachments`; `message.content` keeps prompt text and tool results. `readMain` merges a separate attachment-only frame into the immediately preceding prompt (no assistant/tool_result between). `fillAttachmentSizes` stats a staged generic file (only under `<tmp>/skein-attachments`) for the chip size. Inline image/document base64 above 6 MB is omitted from the replay payload. |
| `app/src/types.ts` | `ImageContentBlock`, `DocumentContentBlock`, `SkeinAttachmentMeta`; `UserEvent.skein_attachments`, `skein_pending`, local/queue flags. |
| `app/src/transcript-attachments.ts` (new) | Shared view type and pure parsers: file-note regex, image/document blocks, `normalizeAttachmentMeta`, `registerInlinePreview`/`inlinePreviewFor`, `userEventKey`. |
| `app/src/model.ts` | `TextEntry.attachments?: TranscriptAttachment[]`; one user entry per user event (text blocks joined, note never a row); image/document metadata attached; standalone attachment-only entry; defensive adjacent-event merge; null-block guard. The attachment carries only compact metadata; the reload base64 lives in the id-keyed preview cache. |
| `app/src/attachments.ts` | Registry of uploaded ids with a registry-owned image object URL; `displayAttachments(ids)`, `previewForAttachment(id)`; cleanup on delete/pagehide. |
| `app/src/sessions.ts` | Optimistic user event for attachment sends, pending-echo stash keyed by prompt text, echo reconciliation copies the attachments onto the server row, queued events carry attachments, `summarizeSession` counts attachment-only turns. |
| `app/src/components/AttachmentStrip.tsx` (new) | One strip for image thumbs and document chips. `blob:` thumbs are new-tab links; `data:` thumbs are plain images (Chrome blocks top-level data: navigation). In-app lightbox is TODO. |
| `app/src/components/Transcript.tsx` | Renders `entry.attachments`; empty-text attachment-only entry shows “attachments only”. |
| `app/src/styles.css` | Scoped `.attachment-thumb-link`, `.transcript-attachments`, `.text-attachment-only` additions only. |

## Merge rule

- **Same event** (the real shape): the prompt text is the text blocks except
  attachment notes; all image/document/note blocks become `attachments` on
  the single `TextEntry`.
- **Separate attachment-only event**: the loader merges it into the previous
  user prompt only when it is adjacent (no assistant or tool_result frame
  between), has no prompt text, and carries the same `promptId` (or neither line
  has one, as in old logs). Claude Code gives all lines of one prompt the same id,
  so two prompts in a row stay two, also when the first was stopped before any
  output. `buildModel` has the same defensive rule (`previous.order === index - 1`,
  same `target`/branch, no queue state, same `promptKeyOf` from
  `app/shared/history-key.mjs`). The app's own echo never joins another message.
- **Attachment-only turn**: after an assistant frame it stays its own entry
  with `text: ""` and its attachments; the transcript shows “attachments only”.
- **Branches**: merging is per `targetFor(parent_tool_use_id)`; nothing moves
  across branches. Child files are not loader-merged; the model fallback
  parses their inline blocks.
- **Multiple prompts / ordering**: each user event still produces one entry at
  its original event index; joining text blocks preserves the prompt order.
- **Malformed frames**: null/non-object blocks are skipped; bad attachment
  metadata is ignored; a malformed image block stays a chip with no preview.
  `buildModel` does not throw.

## Preview sources

- **Live** (`skein_pending` row): `attachments.ts` creates an object URL from
  the selected `File` at upload time. The optimistic event carries it as
  `previewUrl`; the strip renders it immediately. The server's text-only local
  echo replaces that row and gets the same `skein_attachments` copied from the
  pending stash, so the thumbnails do not blink out. The URL is registry-owned
  and revoked on remove/pagehide (not on composer unmount, because the live
  transcript still uses it).
- **Reload**: the loader keeps the image block's base64 as
  `skein_attachments[].inlineBase64` in the event; `buildModel` registers it in
  an id-keyed preview cache (`registerInlinePreview`) and stores only
  id/kind/mime/name/size/dimensions on the attachment. The strip calls
  `inlinePreviewFor(id)` and builds `data:image/...;base64,...` only when it
  renders; the model itself never carries the base64. Generic files are chips
  only. No attachment bytes are served back by the app; no new route.
- Inline previews above 6 MB base64 are omitted by the loader, so a huge
  screenshot never ships a payload for a thumb that cannot render; the client
  keeps the chip. Reload names are synthesized (`image-1.webp`) because the
  JSONL does not store the original image name; live rows show the original.

## Verification (all free)

- `npm run build` — passes; `node --check server/session-loader.mjs` — passes.
- Real session above: loader returns **one** user event with prompt text +
  `{document:harvest-list, image:image-1.webp:42000}`; `buildModel` returns
  **one** user entry, no `[Attached file: ...]` text.
- `mergeHistory(realSession, synthetic text-only echo)` — echo dropped, count
  unchanged (5 → 5), imported row keeps 2 attachments.
- JSONL fixture (`%TEMP%\opencode\attachments-view\attachments-transcript.jsonl`):
  prompt+image, prompt+document, prompt+3 attachments, split prompt+image
  frame, standalone attachment-only. Loader 11 events; model **5** user
  entries; image 125 B, document 31 B, file note 42 B, order preserved;
  attachment-only text `""`; split frame merged.
- Live store test with mocked `fetch`/`EventSource`: after `send`, 1
  optimistic user event with a `blob:` image; after the server echo, still 1
  user event with the same attachment; `mergeEvents` with the disk event
  yields 1; queue path carries attachments and survives drain+echo.
- Playwright Chromium at 1440 and 800: 5 user entries, 7 chips (5 image
  thumbs, 2 document chips), no `[Attached file:` leak, no horizontal
  overflow, **0** console errors/warnings.
  Screenshots:
  `%TEMP%\opencode\attachments-view\transcript-1440.png`,
  `%TEMP%\opencode\attachments-view\transcript-800.png`.
- Real app at `http://127.0.0.1:4173/?session=f0e1d2c3-...`: the attachment
  turn is one USER block with 2 chips; the reload thumb is a plain
  `data:image/webp` image (no anchor, `title="image-1.webp"`), no
  `[Attached file:` leak, 0 console errors, no overflow at 1440/800. The
  earlier “hello” turn is a separate user entry higher in the transcript.
  Screenshots:
  `%TEMP%\opencode\attachments-view\real-session-1440.png`,
  `real-session-800.png`.
- Link matrix: blob thumb → `<a target="_blank" rel="noreferrer noopener">`;
  data thumb → plain `<img>`, 0 `data:` anchors; 0 console errors.
- Inline cap: 12.58 MB fixture → 1.1 KB replay payload; small image/document
  keep `inlineBase64`, >6 MB ones omit it and keep `size`/`mime`/`name`.

## Limitations / TODO

- **Lightbox:** `blob:` thumbnails open a new tab; reloaded `data:` thumbnails
  are plain images because Chrome blocks top-level `data:` navigation. In-app
  lightbox (zoom/pan/focus trap) is `TODO(attachments)` in
  `AttachmentStrip.tsx:60`.
- **Composer/draft strip:** `AttachmentStrip` is ready, but `Composer.tsx` was
  intentionally not touched (draft parity will map its `PendingAttachment`
  onto `AttachmentDisplay`).
- **Immediate reload race:** if the page reloads before the CLI flushes the
  user entry to JSONL, the live buffer only has the text-only echo; previews
  appear when the session is reselected from disk.
- **Generic-file size after restart:** `fillAttachmentSizes` only stats the
  staged temp path; after the store is cleaned up the chip shows name/type
  without a size.
- **Object URLs:** one registry blob per sent image lives for the page (or
  until delete/pagehide); this keeps session switching working. Very large
  inline images are chips, not thumbs.
- **Attachment-only sends:** the server supports them and the transcript
  handles them. The composer required text (`canSend`) until decision 83
  (W5.2b) let a prompt of files alone be sent.
- The header's “messages” count includes user messages of files alone
  (`countMessages`, `app/src/selectors/stats.ts`); so does the “turns” count.

## Event shapes

Before (raw JSONL, one event):

```json
{"type":"user","message":{"content":[
  {"type":"text","text":"Which tree is in this photo?"},
  {"type":"text","text":"[Attached file: harvest-list at C:\\...\\f0e1d2c3-....txt]"},
  {"type":"image","source":{"type":"base64","media_type":"image/webp","data":"..."}}
]}}
```

After (loader output, one event):

```json
{"type":"user","message":{"content":[
  {"type":"text","text":"Which tree is in this photo?"}
]},"skein_attachments":[
  {"id":"...-note","kind":"document","mime":"text/plain","name":"harvest-list","size":42,"path":"C:\\...\\f0e1d2c3-....txt"},
  {"id":"...-image","kind":"image","mime":"image/webp","name":"image-1.webp","size":42000,"inlineBase64":"..."}
]}
```

Live optimistic row:

```json
{"type":"user","message":{"content":[{"type":"text","text":"Which tree is in this photo?"}]},
 "uuid":"optimistic-<sendId>","skein_local":true,"skein_pending":true,
 "skein_attachments":[{"id":"<upload-id>","kind":"image","mime":"image/webp",
 "name":"screenshot.webp","size":42000,"previewUrl":"blob:http://localhost/..."}]}
```

The server echo (`uuid:"local-..."`, text-only) replaces that row and receives
the same `skein_attachments`; the model sees exactly one user entry.
