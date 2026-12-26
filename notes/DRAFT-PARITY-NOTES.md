# Draft composer parity — implementation notes

**Status:** finished and verified; **uncommitted**. $0 in model turns.
**Scope:** the first-message composer in `DraftView` now uses the live
composer's attachment tray, dictation control and model catalog rather than
lookalike controls. The live `Composer` is unchanged in behaviour: it now reads
the same extracted tray hook.

## Files

| File | Change |
|---|---|
| `app/src/useAttachmentTray.ts` | New. The upload state machine extracted from `Composer`: per-item upload status, abort controllers, dedupe, client caps, preview URL ownership, drag/drop, paste, `readyIds`/`uploading`/`blocked`. |
| `app/src/components/Composer.tsx` | Consumes `useAttachmentTray` + `AttachmentStrip`; inline tray state and chip JSX removed. No user-visible change. |
| `app/src/components/DraftView.tsx` | Mounts `useAttachmentTray`, `AttachmentStrip`, `DictationControl`/`useDictation` and `ModelSelect`; attach picker, paste and drag/drop; send gating includes uploads/dictation; `submitDraft(text, tray.readyIds)`. |
| `app/src/sessions.ts` | `submitDraft(text, attachmentIds?)`; create body always carries `cwd`, `permissionMode`, `model`, `effort`; first send carries `attachments` when present. Promote-and-show-error on a post-create send failure is unchanged. |
| `app/src/styles.css` | Draft settings row top-aligns controls and bottom-aligns its note; no composer drift. |

`AttachmentStrip.tsx`, `attachments.ts`, `ModelSelect.tsx`,
`DictationControl.tsx`, `useDictation.ts` and `transcript-attachments.ts` were
imported, not edited.

## First-send payload

The draft flow makes two requests on the first send:

```jsonc
// POST /api/sessions
{ "cwd": "C:\\work\\orchard",
  "permissionMode": "bypassPermissions",
  "model": "haiku",
  "effort": "high" }

// POST /api/sessions/<created-id>/send
{ "text": "first prompt with files",
  "attachments": ["<upload-id-1>", "<upload-id-2>"] }
```

Blank `model`/`effort` stay present as `""`; the server treats them as the CLI
default. Attachment-free sends post `{ text }` only, matching the live composer.
The merged first send is exactly `{text, cwd, permissionMode, model, effort,
attachments}`.

## Verification

### Build

`npm run build` (in `app/`) passes: `tsc --noEmit` + Vite production build.

### Payload harness — 15/15

`%TEMP%\opencode\draft-parity\payload-harness.mjs`

Bundles `app/src/sessions.ts` with esbuild, then imports it with `fetch` mocked
and `EventSource` undefined. No server or CLI process is reachable.

Covered: exact create/send bodies, stable blank model/effort, text-only send,
create failure keeps the draft and never sends, post-create send failure
promotes the session and surfaces the error, and only the two expected fetch
calls occur.

### Browser — 64/64 at 1440 and 800

`%TEMP%\opencode\draft-parity\parity-suite.cjs` (Playwright + Chrome, mocked
`EventSource`, real attachment upload API).

Covered:

- 10 live catalog options, `CLI default — Fable 5.2`, cached/live status,
  selecting `sonnet`, a custom saved model shown as `Custom: …`, catalog error
  and successful `retry`.
- `blue.png` + `notes.txt`: upload → ready, blob thumbnail, document chip,
  `2 files` count, one `AttachmentStrip` only, one attach button and one file
  input, remove (`DELETE` observed), paste, drag highlight/drop, nine-file cap
  (`at most 8 files`), failed-upload chip blocks send until removed.
- Send gating: cwd, text, ready uploads, dictation busy; 0 horizontal overflow
  at both widths; textarea height stable when the tray grows; dock grows upward
  and the body yields space.
- 0 console errors, 0 page errors.
- Mocked first send through the UI: exact create/send bodies, two attachment
  ids, promotion to `SessionView`, no draft left behind.

### Electron — 16/16

`%TEMP%\opencode\draft-parity\electron-check.cjs` launches the real shell with
an isolated temp `userData` (no session created, no prompt sent).

Covered: dictation control mounted after the textarea in Electron; status row
rendered; Ctrl+Space reaches `listening`; Esc returns to `idle`; prompt text is
restored; send is disabled while listening and enabled again after Esc; no
auto-send and no session POST; composer height identical while idle, listening
and after Esc (148.09 px); no page/console errors.

### Screenshots

All under `%TEMP%\opencode\draft-parity\`:

- `04-draft-1440-attachments.png`
- `05-draft-custom-model.png`
- `06-draft-800.png`
- `07-model-error-retry.png`
- `08-first-send-mocked.png`
- `09-electron-draft-dictation.png`

Reports: `browser-report.json`, `electron-report.json`.

## Limitations / known gaps

- **Create-succeeds/send-fails still drops the draft tray.** The store promotes
  the real session and shows the error, as required; local `File` objects and
  preview URLs cannot survive that promotion. Text loss in this path predates
  this slice and is documented as a follow-up.
- **Model catalog retry is a live, $0 local probe.** The retry check forced one
  `/api/models?refresh=1` probe (~15 s, `totalCostUsd: 0`); no model turn ran.
- **Custom models are preserved, not free-typed in the draft.** The dropdown
  keeps a saved custom value as `Custom: …` (same as Settings); the old raw text
  input is gone by design.
- **Dictation first-use panel was not forced in Electron.** The test profile's
  local STT model was already available, so the Electron run exercised the
  `ready` mic path rather than the download panel. The browser run confirms the
  whole control stays hidden without the bridge.
- **Effort is still the draft `<select>`.** The fixed-step effort progress bar
  remains a separate later slice.
- **Draft text and tray are component-local.** Discarding the draft loses them;
  this is unchanged.
- **The live composer's runtime path was not re-run.** Selecting a real session
  would attach/spawn a CLI process (true at the time; since W0.7 selecting
  starts nothing), so the live regression check was limited to
  `tsc`/build plus the shared hook and `AttachmentStrip` being exercised through
  the draft. The `Composer.tsx` diff is the mechanical extraction, not a rewrite.

No files were committed.
