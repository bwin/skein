# Local dictation — Electron Composer

Status: **finished local feature, uncommitted, $0 spend, no cloud/LLM calls.**
Scope: Electron only, existing-session `Composer`. `DraftView` is not wired yet
(hand-off — `useDictation` + `DictationControl` are reusable as-is).
Builds on `SPEECH-TO-TEXT-NOTES.md` (Kroko 128-L + `sherpa-onnx-node`).

---

## 1. What is in the tree

| File | Role |
|---|---|
| `app/electron/stt-models.mjs` | **New.** Model manager: userData layout, PoC migration, pinned download with Range resume, hash verification, `tar` extraction, manifest, cancel/delete. |
| `app/electron/main.mjs` | Owns the manager, extends the narrow IPC bridge, keeps the utility process lazy, opt-in prewarm, permission handler, quit cleanup. |
| `app/electron/stt-worker.cjs` | Unchanged recognition protocol plus an opt-in `preload` command for prewarm. Kroko 128-L, greedy, 2 threads, 2.6 s synthetic tail. |
| `app/electron/stt-preload.cjs` | Adds model status/download/cancel/delete/progress. Still exposes only `window.skeinStt`; no Node. |
| `app/src/stt.ts` | Renderer types for the bridge and model status. |
| `app/src/useDictation.ts` | Dictation state machine, hold/release, Ctrl+Space, Esc restore, ghost text, **AudioWorklet capture**, model install state. |
| `app/src/components/DictationControl.tsx` | **New.** Reusable mic control: state row, first-use panel, progress/cancel/retry, pointer hold/release. |
| `app/src/components/Composer.tsx` | Uses `DictationControl`; textarea read-only + Send disabled while dictating; no auto-send. |
| `app/src/styles.css` | Dictation strip, first-use panel, progress bar, mic states. |
| `app/public/stt-worklet.js` | **New.** 1024-frame batching worklet; no resampling/recognition. |
| `app/package.json` | Adds `unbzip2-stream@1.4.3` (pure JS) as the Windows 10 bzip2 fallback. |

No model files, audio, or native binaries were added to the repo. `node_modules/`
and `dist/` remain ignored.

---

## 2. Model manager

### Location and layout

```
<app.getPath('userData')>/models/stt/kroko-en-128/
  encoder.onnx
  decoder.onnx
  joiner.onnx
  tokens.txt
  model.json
```

`model.json` now records the exact pins:

```json
{
  "id": "kroko-en-128",
  "version": "2025-08-06",
  "runtime": "sherpa-onnx-node@2.0.3",
  "source": "poc-migration" | "download",
  "installedAt": "…",
  "archive": { "url": "…", "bytes": 57267600, "sha256": "c867…6834" } | null,
  "files": [
    { "name": "encoder.onnx", "bytes": 70092599, "sha256": "d488…d9d4" },
    { "name": "decoder.onnx", "bytes": 617488, "sha256": "455b…e3b1" },
    { "name": "joiner.onnx", "bytes": 336817, "sha256": "d406…5b52" },
    { "name": "tokens.txt", "bytes": 6310, "sha256": "396d…4d2d" }
  ],
  "license": {
    "name": "CC-BY-SA-4.0",
    "url": "https://huggingface.co/Banafo/Kroko-ASR",
    "attribution": "Speech recognition by Kroko.ai"
  }
}
```

Installed model size: 71,053,214 bytes (67.8 MiB, shown as **~68 MB**).
Archive: 57,267,600 bytes, SHA-256
`c8676e5ff9ac2a85296e53ee0fd4d5fb1db6770e7a7647166eeafe349ade6834`.

### First launch

If the PoC model exists at
`%TEMP%\skein-stt-poc\models\sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06`,
the manager copies the four files into a staging directory, hashes every file
while copying, checks each pin, writes `model.json`, and renames the staging
directory into place. The source is only read. A corrupt/incomplete PoC copy is
skipped and the UI falls back to Download.

`SKEIN_STT_POC_DIR` overrides the migration source (used by tests);
`SKEIN_USER_DATA` isolates a test run from the user's real profile. Both are
development/test switches, not product UI. `SKEIN_STT_ARCHIVE_URL` is a
test-only loopback override for exercising Range/cancel without re-downloading
the release; the pinned byte count and SHA-256 still apply.

### Download

Only the pinned release is fetched:

```
https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06.tar.bz2
```

- `net.fetch` in the main process, streamed to
  `<userData>/models/stt/kroko-en-128.tar.bz2.part`.
- Range resume from the existing `.part`; hashing is seeded with the existing
  bytes and continues while writing.
- `Content-Range` / `Content-Length` are checked against the pinned 57,267,600
  bytes. A host that ignores Range restarts cleanly once.
- Full SHA-256 must match before extraction; mismatch deletes the `.part` and
  reports `HASH_MISMATCH`.
- Extraction first tries the platform `tar -xjf`. Windows 10's bsdtar has no
  bzip2 here (it tries to exec `bzip2`), so the fallback `unbzip2-stream`
  decompresses to a temporary `.tar` and the same platform `tar -xf` extracts
  it. macOS/Linux use their built-in bz2 support.
- Extracted files are located recursively, size + SHA-256 checked while copied
  to staging, manifest written, then the directory is atomically renamed into
  place. Staging/extract directories are removed on failure; an unextractable
  archive and hash failures delete the `.part`. Network failures and user
  cancels keep the `.part` so Download resumes.
- Delete removes the model, `.part`, `.part.tar`, staging and extract leftovers.

Trust boundary: the renderer never chooses a path. The only load input is
`<userData>/models/stt/kroko-en-128/` or the explicit `SKEIN_STT_MODEL` dev
override. The worker still gets that path through its environment; the main
process validates availability before forking.

### Prewarm

Off by default. `SKEIN_STT_PREWARM=1` waits for the model to be available, forks
the worker and sends `{ type: 'preload' }`, so the ~5.5–7 s cold load happens at
startup. Without it, the worker and model stay lazy and the existing
`loading model…` state is unchanged. No Settings UI was added (SettingsModal is
owned by another task).

---

## 3. Dictation control

`DictationControl` is used once by the Composer and owns:

- the status row (`loading`, `listening · release to insert`, `finalizing`,
  model install phases, errors);
- the mic hold/release button with pointer capture, `Esc` cancel, disabled while
  the composer is starting/stopping/sending;
- the first-use model panel (below) and its download/progress/cancel/retry
  actions;
- browser hiding: `window.skeinStt` absent → `supported` is false → the whole
  control renders nothing.

`useDictation` still owns the keyboard and text state machine:

- `Ctrl+Space` hold while focus is in/around the Composer; the session-picker HUD
  suppression is unchanged.
- `Esc` restores the exact pre-dictation value **and selection** and focuses the
  textarea.
- Partials are written inline as before; release inserts the final; no auto-send.
- The textarea is `readOnly` and Send disabled while loading/listening/
  finalizing. Send is enabled again after the final insert.
- Window blur finalizes; release outside the button is caught by pointer capture.
- Async capture errors and worker exits surface a readable message and release
  audio.

### First-use panel

When the managed model is missing, the mic is replaced by a compact panel:

```
local dictation  ~68 MB  ·  runs on this device
No audio leaves this machine. Speech recognition by Kroko.ai · CC-BY-SA-4.0
54.6 MB download                                   [download]
```

Downloading shows a percent/bytes/rate line, a progress bar and Cancel. Errors
(hash mismatch, extraction, HTTP) show the message and Retry. Once ready the
panel disappears and the normal mic/loading/listening states return. A
`SKEIN_STT_MODEL` override that is missing shows the old path warning and no
download button (the downloader would install to the managed path, not the
override).

---

## 4. Architecture

```
renderer (sandboxed, no Node)
  getUserMedia (mono, no AGC/NS/AEC)
    → AudioContext (16 kHz when Chromium allows, else device rate)
    → AudioWorklet "skein-stt-capture"  (1024-frame batches)
    → MessagePort
    → stateful linear resampler on the main thread
    → 1600 samples (100 ms) Float32
        │ narrow IPC (~6.4 KB / 100 ms through main)
        ▼
utilityProcess "skein-stt"
  sherpa-onnx-node 2.0.3 + Kroko 128-L, greedy, 2 threads
  2.6 s synthetic silence tail on release
        │ partial / final / error / state
        ▼
preload (contextBridge) → window.skeinStt → useDictation → DictationControl
```

- Worklet replaced `ScriptProcessorNode`; the deprecated warning is gone. If
  `addModule` or `AudioWorkletNode` fails, capture stops, tracks are released and
  the UI shows `Microphone capture failed to load its audio worklet: …`.
- Tracks are stopped and the AudioContext closed on stop, cancel, worklet error
  and hook unmount.
- Worker is forked lazily on the first press (unless prewarm is on); audio is
  captured while the model loads and queued through IPC.
- `main.mjs` validates every IPC message against the app origin and main window.
- Permission handler: `media` and clipboard write only for the app origin; all
  other permissions/origins denied and logged.

---

## 5. Verification (exact results)

Environment: Windows 10, a 2013 desktop CPU, Electron 45.5.0, Node 22.17.0 in
the fixture test, `sherpa-onnx-node` 2.0.3.

### Build / syntax

```powershell
cd app
npm run build                  # tsc --noEmit && vite build — passed
node --check electron\main.mjs
node --check electron\stt-models.mjs
node --check electron\stt-preload.cjs
node --check electron\stt-worker.cjs
node --check electron\stt-fixture-test.cjs
node --check public\stt-worklet.js
```

The build emits `dist/assets/stt-worklet-*.js` (1.26 kB) as a real asset, not a
data URL.

Build note: a separate task was editing `app/src/model.ts` / `types.ts`
during final verification. A full `npm run build` passed before those edits; at
hand-off `tsc` reports only `src/model.ts` errors (`ReplayModel.context` and two
unused symbols) and **no errors in any dictation file**. `npx vite build` passes
and emits the worklet asset. Do not “fix” `model.ts` here — it belongs to that
task.

### Fixture test (no microphone)

`node electron\stt-fixture-test.cjs`, `short-02.f32`, real-time pacing:

```
model load        5581 ms
first partial     1511 ms after audio started
partials          4
release → final   179 ms
total wall        6195 ms
decode wall       541 ms   (wall RTF 0.091)
final             Refactor the composer so that dictation streams partial text
                  before the user stops speaking.
```

### Electron UI, synthetic microphone

Playwright `_electron`; `getUserMedia` replaced with a 48 kHz
`MediaStreamAudioDestinationNode` playing `short-02.wav`. Everything downstream
is real: AudioWorklet, resampler, IPC, utility process, Kroko, events, Composer.

| Check | Result |
|---|---|
| First launch from PoC into fresh userData | migrated; 4 files + `model.json`; all four SHA-256 pins match |
| Manifest | `id/version/runtime/source=poc-migration/files/license` correct |
| Worklet nodes constructed | 1 |
| `ScriptProcessorNode` warning | none |
| Partial inline while holding | `Hello world. Refactor the compos` |
| Send disabled while listening | yes |
| Esc restores text | yes (`Hello world.`) |
| Esc restores selection | yes (`alpha beta gamma delta`, selection 6–10, focused) |
| Final text | `Prefix Refactor the composer so that dictation streams partial text before the user stops speaking.` |
| Focus after final | textarea |
| Auto-send | no |
| Tracks after Esc / final | `ended` / `ended` |
| State sequence | `loading, ready, listening, idle, listening, finalizing, idle` |
| First-use panel | visible; `~68 MB`, “No audio leaves this machine”, “Kroko.ai”, `CC-BY-SA-4.0`, Download |
| Panel during install | progress `3%`, `1.8 MB / 54.6 MB`, `3.9 MB/s`, Cancel |
| Cancel | status returns to `idle`; `.part` kept (2,949,120 bytes) |
| Retry | server saw `Range: bytes=2949120-` → `206`; completed |
| Download (localhost range server) | 57,267,600 bytes; ready in **13,619 ms** including verify + bzip2 fallback + install |
| Installed download | 71,053,214 bytes; `model.json` source `download`; mic returns, panel gone |
| Delete (bridge) | model dir gone; status unavailable; first-use panel returns |
| Hash failure (1 byte flipped) | `HASH_MISMATCH`, `got f93d60242948…`, `.part` deleted, model dir absent, Retry shown |
| `SKEIN_STT_MODEL` missing | override status; warning includes the path; no panel, no migration |
| Real `getUserMedia` through the permission handler | granted; a USB headset, 48 kHz |
| Simulated `NotAllowedError` | readable Windows/macOS privacy message; textarea unchanged; no tracks |
| Browser mode (Chrome, served `dist`) | `window.skeinStt` undefined; 0 mic, 0 bars, 0 controls, 0 panels |
| Electron left running | none of the test PIDs; the user's existing window was untouched |

Screenshots and machine-readable output (temp, not committed):

```
%TEMP%\opencode\stt-final\first-use.png
%TEMP%\opencode\stt-final\download-progress.png
%TEMP%\opencode\stt-final\download-cancelled.png
%TEMP%\opencode\stt-final\download-ready.png
%TEMP%\opencode\stt-final\download-hash-failure.png
%TEMP%\opencode\stt-final\after-delete.png
%TEMP%\opencode\stt-final\dictation-partial.png
%TEMP%\opencode\stt-final\dictation-final.png
%TEMP%\opencode\stt-final\selection-restore.png
%TEMP%\opencode\stt-final\permission-denied.png
%TEMP%\opencode\stt-final\override-missing.png
%TEMP%\opencode\stt-final\browser.png
%TEMP%\opencode\stt-final\results.json
%TEMP%\opencode\stt-final\fixture-final.txt
```

Repro harness (also temp): `e2e-final.js`, `browser-check.cjs`,
`selection-check.js`, `prewarm-check.js`.

Prewarm check: off → worker state `idle`; `SKEIN_STT_PREWARM=1` → `ready` after
5,818 ms with no dictation.

No human speech was used; accuracy on real/accented/noisy speech is still
unverified.

---

## 6. Known limitations

- **Partial cadence is model-bound** at ~1.3 s after the first text (~1.5 s).
- **Cold start is ~5.5–7 s** without prewarm. Prewarm is
  `SKEIN_STT_PREWARM=1` only; there is no Settings toggle yet.
- **Ghost text** is still a value-replace, not an overlay: textarea is read-only
  during dictation, no mid-dictation edits/IME, coarse undo. Esc restores text
  and selection.
- **Esc** only works until the final commits (~190 ms after release).
- **Ctrl+Space** requires focus in/around the Composer. The chord is not
  configurable.
- **No VAD / hands-free endpointing**, no level meter, no device picker; PTT is
  the only mode.
- **No pause button** for downloads. Cancel + Download resumes, which is the
  same mechanism.
- **Delete is bridge-only.** The first-use panel intentionally has no destructive
  action; Settings owns model management.
- **Windows 10 tar cannot read bz2.** The fallback depends on
  `unbzip2-stream`; decompression happens in the main process (streamed, not
  blocking the event loop, but CPU-heavy for a few seconds).
- **Kroko licence is ambiguous** (CC-BY-SA per README vs `other/test` HF
  metadata). The UI shows the intended attribution/licence, but do not bundle or
  redistribute the model before legal sign-off. The download path is the safer
  default.
- **Packaging is still unverified**: `sherpa-onnx-node`, its `.node`/DLL/dylib,
  `asarUnpack` and signing are the next task. The worklet is a normal dist asset.
- **macOS is unverified**: mic usage description, entitlement, TCC prompt,
  notarisation.
- **DraftView is not wired.** `DictationControl` + `useDictation` are the
  hand-off; the hook needs the draft text state.
- **Single window / one active session**; no multi-window handling.
- A missing `SKEIN_STT_MODEL` override hides the mic (warning only). Restart
  after placing the files.
- No automatic casing/number post-processing; Kroko output is used as-is.

---

## 7. Spend and audio egress

**$0.** No paid API, cloud STT, LLM turn, or telemetry. Internet traffic was
limited to the GitHub release API (asset size + SHA-256 digest) and a 101-byte
Range probe against the pinned archive to confirm `206`; the 57 MB archive was
not re-downloaded. The downloader test used a localhost range server serving the
already-present pinned archive. `unbzip2-stream` was an npm install (free, open
source). Model/runtime downloads are free artifacts.

No audio was written to disk, logged, or sent anywhere. The synthetic test stream
stayed in the test process; recognition ran locally in the utility process.

---

## 8. Run it

```powershell
cd C:\work\skein\app
npm install
npm run build
npm run electron
```

First launch migrates the PoC model into userData if present; otherwise the
Composer shows the first-use panel. `SKEIN_STT_MODEL` still overrides the load
path for development, and the fixture test still uses it:

```powershell
node electron\stt-fixture-test.cjs
# optional: node electron\stt-fixture-test.cjs "C:\path\audio\short-02.f32" --fast
```

Manual UI test: open an existing session, hold the mic (or `Ctrl+Space` with the
prompt focused), speak, release; confirm the text is inserted at the caret and
not sent; hold again, press `Esc`, confirm the exact prior text and selection
return.
