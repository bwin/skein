# Local streaming speech-to-text for Skein — Electron, Windows 10 + macOS

Status: exploration + working PoC. No app code changed. No commit. Spend: **$0**.
All recognition ran locally; no audio left this machine.

---

## 1. Verdict

**Use `sherpa-onnx-node` 2.0.3 (N-API native addon) inside an Electron `utilityProcess`, with the
Kroko Community 128-L English streaming model (68 MB).**

It is the only tested option that combines all of:

- genuinely streaming recognition (not chunked re-decode),
- native punctuation and capitalisation,
- usable CPU-only speed on this 2013 machine (about **14× faster than real time**),
- a small 68 MB model,
- prebuilt Windows x64 / Windows arm64 / macOS x64 / macOS arm64 binaries,
- no Python, no Homebrew, no separate installer, no cloud.

Its weak point is **partial cadence**: first text at ~1.5 s, then a text update every ~1.3 s, because
the model's encoder chunk is 1.28 s. Final commit on key release is fast (~160–250 ms).

**NVIDIA Parakeet TDT 0.6B v2 is not viable as the streaming engine on CPU.** It is an offline
model; re-decoding a growing buffer to fake partials is O(n²). On this machine a full pass costs
0.64× real time (a 6 s utterance takes ~1.8 s), and 30 s of chunked partials took 166 s. Its text is
the best of the lot (punctuation, casing, `16kHz`, `200 milliseconds`), but it cannot produce
low-latency ghost text and cannot meet a ~200 ms final commit.

**Fallback / quality tier:** Nemotron Speech Streaming EN 0.6B (560 ms chunks). Same runtime, native
punctuation/casing, first partial 0.7 s, cadence 0.6 s — but 630 MB and ~0.8× real time wall on this
CPU. It is the right model on a modern CPU or GPU, not on a 2013 desktop CPU.

**Browser/WASM:** works (measured 0.33× real time, 580 MB tab, 672 ms final), but it is ~2× slower
than the native runtime for the same model (and ~4–5× slower than native Kroko), with ~2.4× the
memory and worse text in the WASM build tested. Keep it only as an optional browser-mode fallback.

**Web Speech is not a path.** Electron exposes `webkitSpeechRecognition`, but requesting local
processing fails immediately with `language-not-supported`; Electron bundles no SODA language pack.
Without `processLocally` it is the cloud API by default. Chrome's Live Caption/SODA is internal and
not exposed to pages.

---

## 2. Test machine and method

| | |
|---|---|
| OS | Windows 10 |
| CPU | desktop CPU of 2013, 6 cores / 12 threads, AVX but **no AVX2** |
| RAM | 16 GB |
| GPU | entry-level graphics card (no DX12 / no WebGPU adapter) |
| Electron | 45.5.0, Chromium 156.0.8078.109, Node 24.22.3, N-API 10 |
| Python | 3.13.9 (PoC only; not part of the proposed product) |

Audio fixtures were generated **on this machine with Windows SAPI** (16 kHz mono 16-bit WAV), then
converted to raw Float32 for the streaming harness. No recordings or audio were downloaded or
uploaded. Six fixtures: three short commands, one technical sentence, one numbers sentence, and one
33.8 s dictation paragraph. References are in `%TEMP%\skein-stt-poc\audio\references.json`.

The harness feeds the recogniser in 100 ms chunks on a real-time schedule, records every text change
with its audio timestamp and wall timestamp, then simulates key release by feeding digital silence
and finalising. WER is computed after lowercasing and stripping punctuation, so it deliberately
ignores casing/punctuation and penalises number-style differences (`16kHz` vs `sixteen kilohertz`).

PoC root: `C:\Users\dev\AppData\Local\Temp\skein-stt-poc`
Raw results: `...\results\*.json`

---

## 3. Candidate matrix

| Candidate | Runtime / packaging | Truly streaming? | First partial (measured) | Partial cadence | Final after release | Model size | Wall speed, 1 s audio | RAM | Licence | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| **Kroko Community 128-L EN** | `sherpa-onnx-node`, native, utilityProcess | **Yes** | **1.5 s** | **1.3 s** | **160–250 ms** | **68 MB** | **0.06–0.08 s** | 244 MB | CC-BY-SA (verify) | **Primary on CPU** |
| **Nemotron Speech Streaming EN 0.6B, 560 ms** | same | Yes | 0.7 s | 0.6 s | 1.4–1.9 s | 630 MB | 0.68–0.80 s | 738 MB | NVIDIA Open Model License | Quality tier / modern CPU |
| **Parakeet TDT 0.6B v2** | same, offline API | **No** | 0.5 s (re-decode) | 0.5–1 s but O(n²) | 0.64× audio length | 630 MB | 0.31 s (full pass) | 724 MB → 1.2 GB peak | CC-BY-4.0 | **No** for streaming |
| **X-ASR 480 ms zh/en + punct** | same | Yes | 0.7–1.2 s | **0.5 s** | 70–165 ms | 161 MB | 0.15 s | 283 MB | Apache-2.0 | Fallback if Kroko licence fails; weaker English |
| sherpa streaming Zipformer EN 2023-06-26 (LibriSpeech) | same | Yes | 0.8 s | 0.3 s | <10 ms (already final) | 68 MB | 0.16 s | 194 MB | Apache-2.0 runtime; model unclear | Baseline only; ALL CAPS, no punctuation, poor tech terms |
| sherpa-onnx WASM (LibriSpeech build) | WASM in renderer | Yes | 0.8 s | 0.3 s | 672 ms | 182 MB | 0.33 s | 580 MB tab | Apache-2.0 | Browser-only fallback |
| Vosk | native/WASM | Yes | ~0.3–0.5 s (claimed) | ~0.3–0.5 s | fast | 40 MB–1.8 GB | low | low | Apache-2.0 | No punctuation/casing; not tested |
| whisper.cpp `stream` | native/WASM | No (sliding re-decode) | ~1 s+ | 1 s+ | slow on this CPU | 75–150 MB | >1 likely here | high | MIT | Not tested; chunked, heavy |
| Moonshine tiny/base | native/WASM | No (v1/v2 segment model) | ~0.5 s if chunked | 0.5 s | ~0.5× audio | 30–240 MB | not measured | moderate | MIT | Credible chunked fallback; not tested |
| Web Speech (`webkitSpeechRecognition`) | built into Chromium | cloud by default; on-device only in Chrome with SODA pack | n/a | n/a | n/a | n/a | n/a | n/a | — | **Rejected**: no local engine in Electron |

Notes:
- "Wall speed" is decode wall time per second of audio (lower is better), measured with 2 threads
  unless stated. It excludes model load and synthetic tail padding.
- Kroko and X-ASR sizes are the actual ONNX files on disk. Nemotron/Parakeet sizes are the int8
  encoder+decoder+joiner set.
- Vosk, whisper.cpp and Moonshine are included for completeness; they were not benchmarked here.

---

## 4. What was actually measured

### 4.1 Kroko Community 128-L English (primary)

Native `sherpa-onnx-node`, greedy search, 2 threads, 100 ms chunks, 2.6 s synthetic tail on release.

| Fixture | Audio | First partial | Cadence | Release → final | Wall RTF | CPU RTF | WER* |
|---|---:|---:|---:|---:|---:|---:|---:|
| short-01 | 4.80 s | 1500 ms | 1300 ms | 186 ms | 0.065 | 0.296 | 14.3% |
| short-02 | 5.97 s | 1500 ms | 1300 ms | 179 ms | 0.057 | 0.269 | 0.0% |
| short-03 | 4.65 s | 1500 ms | 1300 ms | 173 ms | 0.062 | 0.312 | 9.1% |
| tech-01 | 9.19 s | 1500 ms | 1300 ms | 159 ms | 0.070 | 0.264 | 10.0% |
| numbers-01 | 6.99 s | 1500 ms | 1300 ms | 175 ms | 0.066 | 0.280 | 12.5% |
| long-01 | 33.78 s | 1500 ms | 1300 ms | 186 ms | 0.070 | 0.249 | 0.0% |
| long-02 (2× long-01) | 67.57 s | 1500 ms | 1300 ms | 191 ms | 0.071 | 0.239 | — |

\* WER is misleadingly high on short fixtures because of number style and word splitting, not wrong
words. See the transcripts below.

- **Cold model load:** 5.5–6.9 s in Node; 6.96 s in the Electron utility process on first use.
- **Memory:** 179 MB RSS in Node after load; **244 MB working set** for the Electron utility
  process. Stable at 210 MB after a 67.6 s dictation.
- **1 thread instead of 2:** wall RTF 0.105–0.112, CPU RTF 0.126–0.157, final 295–351 ms.
  Less CPU/heat, ~100 ms slower commit. 2 threads is the better default for responsiveness.
- **Beam search (`modified_beam_search`, 4 paths):** no quality gain on these fixtures
  ("queue" became "Q"), slower (final 198–246 ms, CPU RTF 0.30–0.35). **Use greedy.**
- **Partial timeline (short-02):** 1.5 s `Refactor the comp` → 2.8 s `…dictation` → 4.0 s
  `…partial text` → 5.3 s `…stops spe`. Final on release:
  `Refactor the composer so that dictation streams partial text before the user stops speaking.`

Quality, technical sentence (`tech-01` reference: "The Electron sidecar listens on a local WebSocket,
and the renderer sends 16 kHz PCM chunks every 200 milliseconds."):

> The electron sidecar listens on a local web socket, and the renderer sends sixteen kilohertz PCM
> chunks every two hundred milliseconds.

Everything is semantically right. Losses are formatting: lowercase `electron`, split `web socket`,
numbers/units spelled out. A small curated casing/number dictionary can fix the common ones on the
final text, but do not rewrite the user's numbers blindly.

Long dictation (33.8 s) was complete and correctly punctuated, including "WebAssembly", "CPU", "GPU",
and sentence boundaries. It only missed hyphenation in "push-to-talk" and "sub-agent".

**Licence caveat:** the Kroko README says the community models are **CC-BY-SA**, but the Hugging Face
metadata says `license: other`, `license_name: test`, and the `LICENSE` file is 0 bytes. Confirm in
writing with Banafo before shipping. Attribution "Speech recognition by Kroko.ai" with a link is the
intended notice. If CC-BY-SA is unacceptable, use X-ASR (Apache-2.0) now, or Nemotron on modern
hardware.

### 4.2 Nemotron Speech Streaming EN 0.6B, 560 ms (quality tier)

Native, 4 threads (2 threads was worse: 0.89–0.93 wall RTF).

| Fixture | Audio | First partial | Cadence | Release → final | Wall RTF | CPU RTF | WER* |
|---|---:|---:|---:|---:|---:|---:|---:|
| short-02 | 5.97 s | 700 ms | 600 ms | 1934 ms | 0.734 | 4.90 | 0.0% |
| tech-01 | 9.19 s | 700 ms | 600 ms | 1479 ms | 0.715 | 4.09 | 15.0% |
| long-01 | 33.78 s | 700 ms | 600 ms | 1439 ms | 0.683 | 3.52 | 2.2% |

- Load 4.2–4.5 s; **738 MB** RSS; 630 MB of weights.
- Text quality is excellent: "The Electron sidecar listens on a local web socket and the renderer
  sends sixteen kHz PCM chunks every two hundred milliseconds".
- **Too heavy for this CPU:** nearly 1× real time wall, and the final commit takes 1.4–1.9 s because
  the 2.6 s tail must be decoded at ~0.8× real time. The CPU-time figure (3.5–4.9 s per audio second)
  is inflated by ONNX Runtime thread spinning, but the wall figure is the honest one.
- On a modern 4–8 core laptop (AVX2), expect roughly 0.15–0.30 wall RTF and ~300–500 ms final; on
  Apple Silicon, better. Worth benchmarking there before choosing Kroko for those users.
- Licence: **NVIDIA Open Model License** (commercial use permitted; keep the notice).

### 4.3 Parakeet TDT 0.6B v2 (candidate #1 — rejected for streaming)

Native offline recogniser, 2 threads.

| Fixture | Audio | Full decode wall | CPU RTF | WER* |
|---|---:|---:|---:|---:|
| short-01 | 4.80 s | 1.58 s | 0.673 | 14.3% |
| short-02 | 5.97 s | 1.84 s | 0.643 | 0.0% |
| short-03 | 4.65 s | 1.45 s | 0.652 | 0.0% |
| tech-01 | 9.19 s | 2.84 s | 0.639 | 30.0% |
| numbers-01 | 6.99 s | 2.18 s | 0.624 | 18.8% |
| long-01 | 33.78 s | 10.78 s | 0.640 | 2.2% |

Quality is the best tested:

> The Electron sidecar listens on a local web socket, and the renderer sends 16kHz PCM chunks every
> 200 milliseconds. / Set the timeout to 3 seconds, the sample rate to 16,000, and retry exactly twice.

But it is **offline**: no incremental encoder state. To get partials you must re-decode the growing
buffer. Measured cost:

| Audio | Step | Total wall | Work |
|---|---:|---:|---:|
| 5.97 s | 500 ms | 10.96 s | 11 full decodes |
| 9.19 s | 700 ms | 19.91 s | 13 full decodes |
| 33.78 s | 1000 ms | 166.14 s | 33 full decodes |

That is unusable for live ghost text on CPU. The only sane use is a **final-only second pass on a
GPU**, replacing a cheap streaming transcript after release; on this CPU even that waits ~0.6× the
utterance length, and a GPU is needed to make it feel immediate. Not recommended for v1.

- Load 3.3 s; 724 MB RSS after load; peak **1.19 GB** after the 34 s decode.
- Licence: **CC-BY-4.0**; 630 MB.

### 4.4 X-ASR 480 ms streaming Zipformer (zh/en with punctuation)

Native, 2 threads.

| Fixture | Audio | First partial | Cadence | Release → final | Wall RTF | CPU RTF | WER* |
|---|---:|---:|---:|---:|---:|---:|---:|
| short-02 | 5.97 s | 1200 ms | 500 ms | 127 ms | 0.149 | 0.565 | 0.0% |
| tech-01 | 9.19 s | 700 ms | 500 ms | 163 ms | 0.147 | 0.536 | 0.0% |
| long-01 | 33.78 s | 1200 ms | 500 ms | 67 ms | 0.158 | 0.539 | 7.6% |

- 161 MB, 283 MB RSS, load 6.7 s.
- **Cadence is the best of the streaming candidates (500 ms)**, but English formatting is weak:
  lowercase `electron`, `websocket`, `pcm`, "C P U" for CPU, "in line" for inline, and often no
  final sentence punctuation.
- Licence: **Apache-2.0**. Good licence-clean fallback if Kroko's CC-BY-SA is a blocker, but the
  text is noticeably worse for a coding composer.

### 4.5 WASM in Electron (optional path)

The prebuilt sherpa-onnx 1.13.7 English ASR WASM bundle (182 MB model pack, LibriSpeech 2023-06-21)
served with COOP/COEP and run in an Electron renderer:

| Metric | Result |
|---|---|
| WASM ready | 3028 ms |
| First partial | 825 ms |
| Cadence | 300 ms |
| Release → final | 672 ms |
| Wall RTF | 0.333 |
| Renderer working set | 580 MB |
| Model pack | 182 MB |
| Text | ALL CAPS, no punctuation |

This is a different (older, weaker) model, so the quality comparison is not fair. The speed and
memory comparison is: native Kroko is ~4–5× faster and ~2.4× lighter, with far better text. A WASM
build of Kroko would keep the 1.3 s cadence (model-bound) and the same text quality, but run
2–4× slower and use more memory. **WASM does not buy enough to justify making it the primary path.**

### 4.6 Baseline: sherpa streaming Zipformer EN (LibriSpeech)

Native, 2 threads, same harness:

- First partial 800 ms, cadence 300 ms, wall RTF ~0.16, CPU RTF 0.58–0.69, 68 MB, 194 MB RSS.
- Output is ALL CAPS with no punctuation, and technical accuracy is bad on this domain:
  `tech-01` WER 50% ("side car", "web socket", "killeh" for 200 ms).
- Useful as a latency baseline only. Demonstrates that **cadence is a property of the model's chunk
  size**, not of the runtime: this model updates every 300 ms; Kroko every 1300 ms.

---

## 5. Why Parakeet cannot be "made streaming" cheaply

Parakeet TDT is a full-context FastConformer encoder with a TDT (transducer) decoder. The encoder
consumes the whole utterance; there is no cache-aware streaming variant of this checkpoint. Three
ways to fake streaming, all bad on CPU:

1. **Re-decode the whole growing buffer every N ms.** O(n²). Measured 166 s for a 34 s dictation at
   1 s steps.
2. **Decode fixed 2–4 s windows independently.** Each window costs 0.64× its length; context is lost
   at boundaries and the final still needs a full pass. On this CPU a 4 s window is ~2.6 s, so
   partials arrive slower than speech.
3. **Windowed decode with overlap and commit-on-silence.** Better text, still 0.6–1.5 s per partial
   and a full final pass. Not compatible with a 200 ms commit.

Parakeet's natural role is batch/offline transcription (or a GPU final pass). The streaming
Parakeet-family model is **Nemotron**, a different checkpoint with cache-aware streaming; that is the
one worth evaluating on modern hardware.

---

## 6. Endpointing, VAD, and cancellation

**Push-to-talk is the primary endpoint.** It is deterministic, needs no VAD, and never splits a
sentence at a natural pause. The measured behaviour:

- Speech → partials every 1.3 s.
- Key release → stop mic, feed **2.6 s of digital silence in 100 ms chunks**, decode, emit final.
- Final appears **160–190 ms** after release (2 threads), **295–351 ms** (1 thread).
- Why 2.6 s: Kroko's encoder chunk is 1.28 s, and sentence-final punctuation only appears when the
  next chunk boundary is crossed. 1.4 s of tail recovered the last words but not the final period;
  2.6 s recovered both. The tail is synthetic and decoded instantly, so this is CPU cost, not wall
  waiting.
- Do not feed the tail as one big `acceptWaveform` call: the native wrapper needs it in normal chunk
  sizes with a decode loop between chunks, or the last chunk is not processed. This was a real bug
  in the first PoC.

**Optional hands-free endpointing:** sherpa's built-in endpoint rules work. With
`rule2MinTrailingSilence = 0.8 s` the endpoint fired after **925 ms** of trailing silence on a
fixture. That is too eager for dictation (it split "the user stops speaking" from the rest at a
comma pause). For hands-free, use 1.4–1.8 s trailing silence, or a VAD (Silero, ~2 MB ONNX) with a
"still listening" state and an explicit stop. Keep PTT as the default.

**Esc cancels.** Stop the mic tracks immediately, send `cancel` to the worker, free/reset the stream,
clear the ghost text, insert nothing, and do not create an undo entry. Because partials never enter
the textarea value (they are an overlay), cancel is just dropping UI state; there is no text to undo.

**Window blur:** finalise if audio exists (safer than losing a sentence), or cancel if the user
explicitly pressed Esc. Do not leave the mic open.

---

## 7. Electron integration shape

### 7.1 Process model

```
renderer (sandboxed, no Node)
  getUserMedia → AudioWorklet (16 kHz, 100 ms frames)
        │  MessagePort (Float32 PCM, transferable)
        ▼
utilityProcess "skein-stt" (Node, native addon)
  sherpa-onnx-node + Kroko model
        │  partial / final / error
        ▼
renderer ghost overlay + final insert
```

Why `utilityProcess`:

- The current window is `sandbox: true`, `contextIsolation: true`, no preload, no Node. Keep it.
- A native addon must not run on the UI thread; a utility process isolates crashes and ONNX Runtime
  threads from the main process.
- `utilityProcess.fork()` gives a Node context with `process.parentPort`; N-API addons work without
  rebuilding against Electron (proven: Electron 45.5, Node 24.22.3, N-API 10, sherpa-onnx-node
  2.0.3, Windows 10).
- The worker can be killed and restarted without restarting the app; this is also the memory-release
  mechanism after long idle.

Implementation notes:

- Spawn the worker at `app.whenReady()` in parallel with window creation, so the 6 s model load is
  usually done before the first PTT press. Show "preparing dictation…" if not.
- Fork a **CommonJS** worker (`stt-worker.cjs`). An ESM worker did not start in this Electron build
  (no ready message); CJS works.
- Pass a `MessageChannelMain` port to both the worker and the renderer. Audio should not transit the
  main process.
- The renderer needs a small preload (`webPreferences.preload`) exposing:
  `start()`, `stop()`, `cancel()`, `onPartial()`, `onFinal()`, `onError()`, `getStatus()`.
  This is the one app-shell change; everything else can live behind it.

Minimal wiring:

```js
// main.mjs
const worker = utilityProcess.fork(path.join(APP_ROOT, 'electron', 'stt-worker.cjs'))
const { port1, port2 } = new MessageChannelMain()
worker.postMessage({ type: 'port' }, [port2])
win.webContents.postMessage('stt-port', null, [port1])
```

```js
// preload.cjs (sandboxed; only electron APIs)
const { ipcRenderer, contextBridge } = require('electron')
let port = null
const listeners = new Set()
ipcRenderer.on('stt-port', (event) => {
  port = event.ports[0]
  port.onmessage = (e) => { for (const fn of listeners) fn(e.data) }
  port.start()
})
contextBridge.exposeInMainWorld('skeinStt', {
  start: (sessionId) => port?.postMessage({ type: 'start', sessionId, sampleRate: 16000 }),
  audio: (sessionId, seq, pcm) => port?.postMessage({ type: 'audio', sessionId, seq, pcm }, [pcm.buffer]),
  stop: (sessionId) => port?.postMessage({ type: 'stop', sessionId }),
  cancel: (sessionId) => port?.postMessage({ type: 'cancel', sessionId }),
  onMessage: (fn) => { listeners.add(fn); return () => listeners.delete(fn) },
})
```

The renderer should feature-detect `window.skeinStt` and hide dictation when it is absent (browser
mode).

### 7.2 Event protocol

Worker → renderer:

```ts
{ type: 'ready', model: 'kroko-en-128', version: '2025-08-06', loadMs: 6961 }
{ type: 'partial', sessionId, seq, text, audioMs, stable: false }
{ type: 'final', sessionId, text, audioMs, decodeMs, reason: 'release' | 'endpoint' }
{ type: 'error', sessionId?, code: 'MODEL_MISSING' | 'DECODE_FAILED' | 'CANCELLED', message }
{ type: 'credit', chunks: 5 }        // backpressure
```

Renderer → worker:

```ts
{ type: 'start', sessionId, sampleRate: 16000, language: 'en' }
{ type: 'audio', sessionId, seq, pcm: Float32Array }   // transfer the buffer
{ type: 'stop', sessionId }                            // PTT release; worker adds tail + final
{ type: 'cancel', sessionId }                          // Esc; no final
{ type: 'load', modelId }                              // optional lazy load
```

Rules:

- One active session at a time; `sessionId` is a random UUID. Stale partials/finals are dropped.
- `final` is exactly once per session; `cancel` guarantees no final.
- Backpressure: the worker grants 5 chunks of credit (500 ms). The renderer may buffer up to 2 s
  locally; beyond that it drops the oldest audio and sends `{type:'overflow'}`. In practice Kroko
  decodes 10× faster than real time, so overflow is a bug indicator, not a normal state.
- Transfer `ArrayBuffer`s (zero-copy) rather than cloning Float32Arrays.
- No audio is written to disk, logged, or sent anywhere. Do not include PCM in error reports.

### 7.3 Capture

- `getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false,
  autoGainControl: false } })`. Verified working in Electron on Windows 10 with a USB headset
  (48 kHz, mono). Device labels are available without a custom permission handler in this build.
- Prefer `new AudioContext({ sampleRate: 16000, latencyHint: 'interactive' })`; Chromium resamples
  the mic stream. Fall back to 48 kHz + a linear/polyphase resampler in the worklet if a platform
  refuses 16 kHz.
- AudioWorklet accumulates 1600 samples (100 ms) and posts the buffer. Do not use MediaRecorder:
  it emits encoded chunks with uncontrolled boundaries.
- Show an input level meter immediately; this is the "it is listening" feedback during the 1.5 s
  before the first partial.

### 7.4 Ghost text in the composer

The composer is a controlled `<textarea>` (`app/src/components/Composer.tsx`). Two options:

1. **v1, minimal:** a one-line "dictation preview" row directly above/below the textarea, with a
   pulsing dot and the partial text in muted style. On final, insert at the caret with
   `document.execCommand('insertText', false, text)` (preserves undo) or
   `setRangeText` + dispatch `input`. Clear the preview. This is robust and cheap.
2. **Polished:** a mirror `<div>` behind the textarea with identical font, padding, line-height and
   `white-space: pre-wrap`, showing committed text + partial in a muted colour while the textarea
   itself is transparent. Scroll-sync on input/scroll. More fiddly, but gives true inline ghost text.

Either way, partials must not touch the app's `text` state until final, otherwise Esc/cancel becomes
an undo problem and every partial re-renders the whole composer.

Caret insertion detail: if the caret is not at the start and the character before it is not
whitespace, prefix a space; avoid double spaces; keep the caret after the inserted text.

### 7.5 Microphone permission

- **Windows 10:** no manifest capability for a Win32 app. `getUserMedia` succeeds if Settings →
  Privacy → Microphone → "Allow desktop apps" is on. If it rejects with `NotAllowedError`, show a
  short help card with a button to `ms-settings:privacy-microphone` via `shell.openExternal`.
- **macOS:** add `NSMicrophoneUsageDescription` to `Info.plist`; call
  `systemPreferences.askForMediaAccess('microphone')` before the first capture; check
  `systemPreferences.getMediaAccessStatus('microphone')`. Hardened runtime needs the
  `com.apple.security.device.audio-input` entitlement.
- Set an explicit permission handler instead of relying on Electron's permissive default:
  allow `media` only for the app's own origin, deny everything else.
- The app loads from `http://127.0.0.1:<port>`, which is a secure context, so `getUserMedia` and
  AudioWorklet are available (verified).

### 7.6 Model manager and cache

Do **not** put model files in `app.asar` or in the repo. Put them under:

```
Windows: %APPDATA%\Skein\models\stt\kroko-en-128\
macOS:   ~/Library/Application Support/Skein/models/stt/kroko-en-128/
```

Layout and manifest:

```json
{
  "id": "kroko-en-128",
  "version": "2025-08-06",
  "runtime": "sherpa-onnx-node@2.0.3",
  "files": [
    { "name": "encoder.onnx", "bytes": 70000000, "sha256": "…" },
    { "name": "decoder.onnx", "bytes": 600000, "sha256": "…" },
    { "name": "joiner.onnx", "bytes": 300000, "sha256": "…" },
    { "name": "tokens.txt", "bytes": 9000, "sha256": "…" }
  ],
  "license": { "name": "CC-BY-SA-4.0", "url": "…", "attribution": "Speech recognition by Kroko.ai" }
}
```

- Download in the **main** process with Electron `net.fetch` (proxy-aware), stream to `.part`,
  hash while writing, support `Range` resume, verify SHA-256, then atomically rename the directory.
- Show the licence and size before download; show progress, pause/resume, and a delete button.
- On hash mismatch: delete the `.part`, retry once, then surface an error.
- Pin versions and hashes. Never load a model from an arbitrary user path.
- **Bundling option:** 68 MB is small enough to ship Kroko inside the installer for a zero-network
  first run. That is better UX, but it makes the app a redistributor of a CC-BY-SA model; include the
  licence text and attribution, and get legal sign-off. If bundling is rejected, download on first
  use from a pinned URL. Nemotron (630 MB) is not a sensible bundle.

### 7.7 Packaging, signing, notarisation

Runtime payload per platform (from the npm optional packages):

| Platform | Files | Size |
|---|---|---:|
| Windows x64 | `sherpa-onnx.node`, `sherpa-onnx-c-api.dll`, `onnxruntime.dll` | 22.4 MB |
| Windows arm64 | same, arm64 build | available |
| macOS arm64 | `sherpa-onnx.node`, `libsherpa-onnx-c-api.dylib`, `libonnxruntime.dylib` | 33.3 MB |
| macOS x64 | same, x64 build | 36.6 MB |

- `sherpa-onnx-node` declares the platform packages as optional dependencies; npm installs only the
  matching one. Build per OS/arch (CI matrix), do not ship a universal macOS binary without verifying
  that both slices merge correctly.
- electron-builder: `asarUnpack: ["**/node_modules/sherpa-onnx-*/**"]` (and any `.node`, `.dll`,
  `.dylib`). Native libraries cannot be loaded from inside `app.asar`. This is the main packaging
  cost: an unpacked native directory plus code-signing each binary.
- Windows: no VC++ redistributable needed — `onnxruntime.dll` imports only system DLLs
  (`KERNEL32`, `ADVAPI32`, `SETUPAPI`, `dbghelp`, `dxgi`). Sign the app and installer; SmartScreen
  reputation takes time.
- macOS: hardened runtime; sign nested `.dylib`/`.node` with the Developer ID and `--options runtime
  --timestamp`; entitlements must include `com.apple.security.device.audio-input`; notarise with
  `notarytool` and staple. Verify with `codesign --verify --deep --strict` and a Gatekeeper launch
  on a clean Mac.
- Model files are data, not code: no signing needed, but hash-verify before load.
- Upgrade path: keep the worker/model API versioned; a model update must not change the event
  protocol. Re-test the native addon on every Electron major (N-API is stable, but the DLL set and
  asar layout change).

### 7.8 Recommended UX flow

1. Composer has a mic button (and `Ctrl+Space` hold-to-talk). Hover shows "Hold to dictate · local".
2. First use, no model: a compact sheet "Local dictation — 68 MB, runs on this device, no audio
   leaves your machine", licence/attribution, Download. Progress with resume. On completion,
   "Ready".
3. First capture: OS mic permission (macOS prompt; Windows privacy check). Denial shows a fix-it
   card, not a dead button.
4. Hold: level meter starts instantly; ghost text appears at ~1.5 s, then every ~1.3 s. Composer
   shows a subtle "listening" state; send is disabled while dictating.
5. Release: "transcribing…" for ~200 ms, then insert final at the caret and clear the ghost.
6. Esc: immediate cancel, clear ghost, no insert, no undo entry. Release of the key after Esc must
   not restart.
7. If the worker is still loading: either wait with "preparing…" (up to ~7 s here) or start capture
   and buffer the first 2 s, then feed it once ready. Prefer preloading at app start.
8. Settings: model status, disk size, delete, input device, "local only" explanation, attribution.

---

## 8. Browser mode / Web Speech (optional, afterthought)

Browser mode is not a product requirement. If it is kept:

- The renderer has no preload bridge, so native dictation is unavailable. Either hide the mic button
  (feature detection on `window.skeinStt`) or ship a WASM fallback.
- WASM fallback measured: 0.33 wall RTF, 580 MB tab, 672 ms final, 182 MB model. It needs the model
  served from the app origin and, for threads, `Cross-Origin-Opener-Policy: same-origin` +
  `Cross-Origin-Embedder-Policy: require-corp` (the current server sends neither; `crossOriginIsolated`
  was false by default, true with headers). Single-thread WASM works without them.
- **Web Speech: no.** In Electron 45 / Chromium 156, `webkitSpeechRecognition` and
  `SpeechRecognition.available` exist, but `processLocally = true; start()` fails immediately with
  `language-not-supported` — Electron has no SODA language pack. The default (no `processLocally`)
  is the cloud service; it was deliberately not exercised because audio must not leave the machine.
- Chrome 139+ does have on-device Web Speech via SODA, but it requires Chrome's own component
  download, is Chrome-only, gives no control over partial cadence/endpoint, and is not exposed in
  Electron. Chrome's Live Caption/SODA is an internal component (`chrome://components`), not a page
  API.
- Capture primitives are separate and work: `getUserMedia`, `AudioWorklet`, `MediaRecorder` all
  present and functional (verified). They capture audio; they do not recognise it.

Platform probe results (Electron 45.5 / Chromium 156, this machine):

| Probe | Result |
|---|---|
| `navigator.gpu` | present |
| `requestAdapter()` | **null** (the graphics card has no DX12 adapter) |
| `crossOriginIsolated` | false by default; true only with COOP `same-origin` + COEP `require-corp` |
| `SharedArrayBuffer` | undefined without COI; available with COI |
| WASM SIMD / threads validation | true / true |
| `webkitSpeechRecognition` | function |
| `processLocally = true` start | error `language-not-supported` |
| `getUserMedia` | works; USB headset, 48 kHz mono, no custom handler |
| `AudioWorklet` / `MediaRecorder` | function / function |

WebGPU caveat: it needs a DX12-capable GPU on Windows 10; the card in this machine returns no adapter. On macOS
it needs Metal-capable hardware and a recent OS. WASM SIMD is universal and is the only safe
fallback; WASM threads require COOP/COEP headers, which the current app server does not send.

So STT is effectively an **Electron-only feature** unless a WASM path is added later.

---

## 9. Recommendation and smallest next implementation slice

**Primary:** `sherpa-onnx-node@2.0.3` in a utility process + Kroko Community 128-L EN, greedy search,
2 threads, 2.6 s synthetic tail, PTT-only endpointing.

**Fallback:** X-ASR 480 ms (Apache-2.0, 161 MB, 500 ms cadence) if the Kroko licence is rejected.
**Quality tier for modern machines:** Nemotron Streaming EN 0.6B 560 ms (or 320 ms), same runtime.

### Next slice (smallest end-to-end, no model-manager UI yet)

1. Add `electron/stt-worker.cjs` (copy the PoC worker) and fork it from `main.mjs` at startup.
2. Add a preload with `MessageChannelMain`; expose `start/stop/cancel/onPartial/onFinal`.
3. Add a "dictation preview" row to `Composer.tsx`; hold `Ctrl+Space` or the mic button to record;
   insert final at the caret; Esc cancels.
4. Put the Kroko model in `userData/models/stt/kroko-en-128/` manually for the spike; load it by path.
5. Test with a real microphone on Windows 10, then on a Mac (mic entitlement, notarisation).
6. Only then: model download UI, licence screen, settings, packaging.

Do not start with Parakeet, Python, NeMo, a WebSocket server, or browser parity. The native
utility-process path is already proven on Windows 10 and has the smallest product surface.

### Tuning after the first slice

- Confirm 1 vs 2 threads on the target laptop (battery vs 100 ms commit).
- Add a curated casing dictionary (Electron, WebSocket, Skein, Claude, MCP, Vite, TypeScript, GitHub,
  macOS, Windows) on the **final** text only.
- Evaluate sherpa hotword/contextual biasing for project terms; not measured here.
- Ask Banafo for a **64-frame chunk ONNX** export. Their `.data` packages include a 64 variant; the
  sherpa release only has 128. A 64-chunk model would halve cadence to ~650 ms at similar speed and
  is the single biggest UX improvement available without changing models.
- Benchmark Nemotron 320/560 ms on a modern AVX2 laptop and on Apple Silicon before deciding whether
  Kroko should remain the default for all users.

If 1.3 s cadence fails real-user testing, the measured hybrid is: **X-ASR for partials + Kroko for the
final**, both fed the same audio. Combined cost is ~0.22 wall RTF and ~460 MB (216 MB of models), and
the final text visibly replaces the ghost text at release. Only build this after PTT-only Kroko has been
tested with real speech; it doubles the model surface for a latency gain users may not need.

---

## 10. Risks and what was not verified

**Risks**

- **Partial cadence is model-bound at 1.3 s.** Users will see text in bursts, not a smooth
  typewriter. Mitigate with an immediate level meter, a "listening" state, and the 64-chunk export
  request. This is the main UX risk.
- **Cold load is 5.5–7 s on this CPU.** Preload at app start; show a preparing state. On slower
  Intel Macs it may be worse.
- **Kroko licence is ambiguous** (README CC-BY-SA vs HF metadata "other/test", empty LICENSE).
  Legal review required. X-ASR is the licence-clean fallback; Nemotron is the quality fallback.
- **Formatting**: lowercase proper nouns, split compounds, spelled-out numbers/units. A small
  dictionary helps; do not over-normalise code/numbers.
- **Native addon packaging**: asarUnpack, per-arch builds, signing each dylib/node. Untested here.
- **ONNX Runtime thread spinning** inflates CPU time (2 threads: 0.25–0.32 CPU-s per audio-s). Use
  1 thread if thermals/battery matter; accept ~300 ms final.
- **Silence hallucinations**: the 2.6 s tail is decoded; test that pure silence/noise does not emit
  phantom text. Add an energy gate before starting a session (RMS threshold) if needed.
- **Long sessions**: 67.6 s tested with stable memory; multi-minute dictation and repeated
  start/stop cycles are untested.
- **Mic permission UX** on Windows 10 privacy settings and macOS TCC; both need explicit error
  handling, not just a rejected promise.

**Not verified on this machine**

- macOS at all: build, dylib loading, mic entitlement, hardened runtime, notarisation, Apple Silicon
  and Intel performance.
- Windows 11, Windows arm64, macOS universal builds.
- A real human speaking into the microphone. `getUserMedia` and device capture were verified; the
  fixtures are SAPI TTS, which is cleaner than real speech. Accuracy on accented/noisy speech is
  unknown.
- WebGPU recognition (this machine exposes `navigator.gpu` but `requestAdapter()` returns null).
- Chrome's on-device Web Speech in a normal Chrome profile (only Electron was tested; it lacks the
  language pack).
- Hotwords/contextual biasing, Kroko 64-chunk, Moonshine, Vosk, whisper.cpp, Parakeet on GPU.
- Multi-minute sessions, memory growth over hours, sleep/resume, device hot-swap.
- Legal review of CC-BY-SA redistribution/bundling.

---

## 11. Spend and audio egress

- **Spend: $0.** No paid APIs, no cloud STT, no LLM calls. Model and runtime downloads are free
  open-weight/open-source artifacts (GitHub Releases, Hugging Face, npm).
- **Audio egress: none.** Fixtures were synthesised locally with Windows SAPI. Recognition ran in
  Node/Electron on this machine. The only network traffic was downloading model/runtime files.
  The Web Speech test set `processLocally = true`; it failed locally with `language-not-supported`
  before any capture, so no cloud attempt was made.
- Model files were not committed and live only under `%TEMP%\skein-stt-poc\models`.

---

## Appendix A — PoC layout and commands

```
%TEMP%\skein-stt-poc\
  audio\                 SAPI WAVs, raw .f32, references.json
  models\                Kroko, Nemotron, Parakeet, X-ASR, WASM bundle
  node\                  sherpa-onnx-node install (native)
  electron\              utility-process PoC + probe + WASM runner
  results\               JSON measurements
  poc-native.cjs         offline Parakeet / chunked experiments
  poc-streaming-models.cjs  streaming model comparison
  make_fixtures.ps1      local SAPI fixture generator
  to_f32.py              WAV → Float32
```

Reproduce:

```powershell
# 1. Fixtures (local TTS, no network)
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:TEMP\skein-stt-poc\make_fixtures.ps1"
python "$env:TEMP\skein-stt-poc\to_f32.py"

# 2. Native streaming comparison
cd "$env:TEMP\skein-stt-poc\node"
npm install sherpa-onnx-node@2.0.3
$env:NODE_PATH="$env:TEMP\skein-stt-poc\node\node_modules"
cd "$env:TEMP\skein-stt-poc"
node .\poc-streaming-models.cjs kroko 2 short-01,short-02,short-03,tech-01,numbers-01,long-01 ptt 2600
node .\poc-streaming-models.cjs xasr 2 short-02,tech-01,long-01 ptt 900
node .\poc-streaming-models.cjs nemotron 4 short-02,tech-01,long-01 ptt 2600
node .\poc-native.cjs parakeet

# 3. Electron utility process + platform probe
cd "$env:TEMP\skein-stt-poc\electron"
npm install
$env:SKEIN_STT_ROOT="$env:TEMP\skein-stt-poc"
& "C:\work\skein\app\node_modules\.bin\electron.cmd" .

# 4. WASM comparison
& "C:\work\skein\app\node_modules\.bin\electron.cmd" wasm-main.mjs
```

Model sources:

```
Kroko EN 128:
https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06.tar.bz2

Nemotron EN 560 ms int8:
https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemotron-speech-streaming-en-0.6b-560ms-int8-2026-04-25.tar.bz2

Parakeet TDT 0.6B v2 int8:
https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2

X-ASR 480 ms zh/en punct int8:
https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-x-asr-480ms-streaming-zipformer-transducer-zh-en-punct-int8-2026-06-05.tar.bz2

LibriSpeech streaming Zipformer int8:
https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-2023-06-26.tar.bz2

WASM English ASR demo:
https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.7/sherpa-onnx-wasm-simd-v1.13.7-en-asr-zipformer.tar.bz2
```

---

## Appendix B — Licences

| Component | Licence |
|---|---|
| sherpa-onnx, sherpa-onnx-node | Apache-2.0 |
| ONNX Runtime | MIT |
| Kroko Community 128-L | CC-BY-SA per README; HF metadata says `other/test`, LICENSE file empty — **verify** |
| NVIDIA Nemotron Streaming EN 0.6B | NVIDIA Open Model License |
| NVIDIA Parakeet TDT 0.6B v2 | CC-BY-4.0 |
| X-ASR | Apache-2.0 |
| sherpa English streaming Zipformer (2023-06-26) | runtime Apache-2.0; model provenance LibriSpeech, licence not stated in the bundle |
| Moonshine | MIT |
| Vosk | Apache-2.0 (runtime and small models) |
| Whisper / whisper.cpp | MIT |

Shipping checklist: include Apache-2.0/MIT notices, the model licence text, and the Kroko attribution
if used. If the model is bundled, the licence must accompany the installer. If downloaded, show and
store it before download.

---

## Appendix C — Raw transcript samples (final text)

`tech-01` reference: "The Electron sidecar listens on a local WebSocket, and the renderer sends
16 kHz PCM chunks every 200 milliseconds."

- **Kroko:** `The electron sidecar listens on a local web socket, and the renderer sends sixteen
  kilohertz PCM chunks every two hundred milliseconds.`
- **Nemotron:** `The Electron sidecar listens on a local web socket and the renderer sends sixteen
  kHz PCM chunks every two hundred milliseconds`
- **Parakeet:** `The Electron sidecar listens on a local web socket, and the renderer sends 16kHz PCM
  chunks every 200 milliseconds.`
- **X-ASR:** `The electron sidecar listens on a local websocket and the renderer sends sixteen
  kilohertz pcm chunks every two hundred milliseconds`
- **LibriSpeech zipformer:** `THE ELECTRON SIDE CAR LISTENS ON A LOCAL WEB SOCKET AND THE RENDERER
  SENDS SIXTEEN KILLEH...` (WER 50%)
