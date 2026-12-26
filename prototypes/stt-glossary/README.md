# STT glossary prototype

A standalone Electron experiment for a dictation word list: type names and
technical terms, apply them as decoding-time hotwords, hold the mic, and watch
partials become a final transcript. The transcript shows both the normalized
text and the recognizer's raw output so the effect of the glossary is visible.

**Standalone prototype, no app files touched.** This folder does not import app
source, does not use React, and does not touch the live Skein app, its preload,
its storybook or its mocks. It reuses only the installed
`sherpa-onnx-node@2.0.3` package and the installed Kroko model.

## What it does

- **Word list** — one term per line. Terms are trimmed, control-stripped,
  limited to 1–40 characters, capped at 100, and deduped case-insensitively.
- **Apply** — rebuilds the recognizer with the current list. When the list is
  non-empty and tokenizable, it uses `modified_beam_search` with an in-memory,
  pretokenized hotword buffer and `maxActivePaths: 4`. Otherwise it uses
  `greedy_search` with no hotwords. Changing the list reloads the model (about
  5–7 s on the dev machine); applying the same list returns immediately.
- **Hold to talk** — press and hold the big mic button (pointer or Space/Enter
  while it is focused). Audio is captured at 16 kHz mono, in 100 ms chunks.
  Live partials are normalized for display.
- **Final transcript** — each final entry keeps the model's raw text in a small
  `raw:` line underneath, so you can compare e.g. `sherpa onnx` with
  `sherpa-onnx`.
- **Load WAV** — decode a `.wav`, resample to 16 kHz, feed it through the same
  start/audio/stop path, and inspect the final. This works without a microphone.
- **Copy / Clear** — copy the normalized transcript or clear the log.
- **Status bar** — decoding mode, term count, hotword line count, load time,
  hotword score, sample rate and the resolved model path.

## Run it

From the repository root:

```sh
cd app
npx electron ../prototypes/stt-glossary/main.cjs
```

The commands assume the dependencies are already installed in `app/`. The
prototype window is 980×760 and stays usable down to 480 px wide.

### Model resolution

The worker picks the first directory that contains `tokens.txt` in this order:

1. `process.env.SKEIN_STT_MODEL`
2. `%APPDATA%\skein-replay\models\stt\kroko-en-128`
3. `%APPDATA%\Skein\models\stt\kroko-en-128`

The resolved path appears at the bottom of the window. If none contains
`tokens.txt`, the window shows an explicit error and lists the paths it tried.

Override the model directory:

```sh
set SKEIN_STT_MODEL=C:\path\to\kroko-en-128
cd app
npx electron ../prototypes/stt-glossary/main.cjs
```

PowerShell: `$env:SKEIN_STT_MODEL = "C:\path\to\kroko-en-128"`.

### Tuning the hotword bias

`sherpa-onnx` uses a hotword score (default here: `2`). Raise it if terms are
still missed, lower it if the recognizer starts forcing terms into unrelated
speech. The value is shown in the status bar.

```sh
set SKEIN_STT_HOTWORDS_SCORE=2.5
```

PowerShell: `$env:SKEIN_STT_HOTWORDS_SCORE = "2.5"`.

## How to play

1. Leave or edit the seed list (`Skein`, `Claude`, `MCP`, `OpenCode`,
   `sherpa-onnx`, `WebSocket`, `TypeScript`, `GitHub`, `Kroko`, `Electron`,
   `Vite`, `macOS`).
2. Press **Apply & reload recognizer**. The mic is disabled until the model is
   ready; the status bar shows `beam` when hotwords are active.
3. Hold the mic, say a sentence that includes a glossary term, release.
4. Compare the normalized final entry with its `raw:` line.
5. No microphone? Click **Load WAV file** and pick a WAV. The prototype decodes
   it locally and shows the same final/raw pair.

The seed list is auto-applied once on first load so the first mic press already
uses hotwords.

## Hotwords implementation

Kroko's release has no `bpe.vocab`, so this prototype uses sherpa's
pretokenized hotword path instead of BPE encoding:

- Each hotword line starts with `▁` (U+2581) and is a space-separated sequence
  of pieces from the model's `tokens.txt`.
- `modelConfig.modelingUnit` is left unset/empty.
- `hotwordsBuf` and `hotwordsBufSize` are passed on the **recognizer config**
  (top level), which is where the node addon reads them — not under
  `modelConfig`.
- `glossary.cjs` enumerates valid segmentations per word, includes greedy-longest
  and per-character spellings, caps each word at 8 segmentations and the whole
  buffer at 500 lines.
- Terms with tokens that start with `:`, `#` or `@` are skipped, so `C#` is
  dropped safely rather than fed to the hotword parser.
- Final-text normalization is separate from the decoder bias: it rewrites
  case-insensitively using Unicode letter/number boundaries, longest term first,
  and accepts split forms such as `web socket`, `sherpa onnx`, `mac os` and
  `github`.

## Attribution

Speech recognition by **Kroko.ai**. The Kroko 128-L model is CC-BY-SA-4.0; see
the model manifest in the installed model directory. `sherpa-onnx` is
Apache-2.0.

## Known limits

- Changing the term list reloads the transducer; expect about **6 s** before the
  recognizer is ready again. The same list is reused without a reload.
- `modified_beam_search` is only used when the list produces at least one
  hotword line. An empty or fully skipped list falls back to `greedy_search`.
- Hotwords are pretokenized from `tokens.txt`; there is no BPE vocabulary.
- Normalization is final-text post-processing (partials are normalized only for
  display); it does not change the recognizer's output. The `raw:` line always
  shows the model's untransformed text.
- Applying a new list while the mic is held is disabled. Stopping capture closes
  the `AudioContext` and stops all tracks.
- The prototype never writes audio to disk and makes no network request. The WAV
  loader is local-only.
