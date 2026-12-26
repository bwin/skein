'use strict'

// Standalone dictation worker (CommonJS).
//
// Runs inside an Electron `utilityProcess`. It is intentionally a copy of the
// production worker's decoding approach, not an import: 16 kHz mono Float32
// input, Kroko 128-L transducer, and a 2.6 s synthetic silence tail. Hotwords
// are built in memory from tokens.txt and rebuilt only when the glossary
// changes. No audio is written to disk or sent over the network.
//
// Protocol
//   in : configure { words: string|string[] }
//        start
//        audio { samples: Float32Array }
//        stop
//        cancel
//        shutdown
//   out: status { state: 'loading'|'ready', ... }
//        listening
//        partial { text, raw, audioMs }
//        final   { text, raw, audioMs, decodeMs }
//        cancelled
//        error   { message }
//        worker-ready

const fs = require('node:fs')
const path = require('node:path')
const { performance } = require('node:perf_hooks')
const {
  buildHotwords,
  normalizeText,
  parseTerms,
  readTokens,
} = require('./glossary.cjs')

const SHERPA_PATH = path.join(
  __dirname,
  '..',
  '..',
  'app',
  'node_modules',
  'sherpa-onnx-node',
)
const SAMPLE_RATE = 16000
const CHUNK_SAMPLES = 1600 // 100 ms
const TAIL_MS = Number(process.env.SKEIN_STT_TAIL_MS || 2600)
const TAIL = new Float32Array(Math.round((SAMPLE_RATE * TAIL_MS) / 1000))
const MODEL_FILES = ['encoder.onnx', 'decoder.onnx', 'joiner.onnx', 'tokens.txt']

const parentPort = process.parentPort || null
const send = (message) => {
  try {
    if (parentPort) parentPort.postMessage(message)
    else if (process.send) process.send(message)
  } catch (error) {
    // A dead parent must not crash the worker.
    console.error('[stt-glossary-worker] send failed', error)
  }
}

let terms = []
let recognizer = null
let recognizerKey = null
let recognizerInfo = null
let stream = null
let session = null
let pendingAudio = new Float32Array(0)
let sessionSeq = 0

function nowMs() {
  return performance.now()
}

function appDataDir() {
  if (process.env.APPDATA) return process.env.APPDATA
  if (process.platform === 'darwin' && process.env.HOME) {
    return path.join(process.env.HOME, 'Library', 'Application Support')
  }
  if (process.env.XDG_CONFIG_HOME) return process.env.XDG_CONFIG_HOME
  if (process.env.HOME) return path.join(process.env.HOME, '.config')
  return ''
}

function candidateModelDirs() {
  const dirs = []
  const override = (process.env.SKEIN_STT_MODEL || '').trim()
  if (override) dirs.push(override)
  const appData = appDataDir()
  if (appData) {
    dirs.push(path.join(appData, 'skein-replay', 'models', 'stt', 'kroko-en-128'))
    dirs.push(path.join(appData, 'Skein', 'models', 'stt', 'kroko-en-128'))
  }
  return [...new Set(dirs)]
}

function resolveModelDir() {
  for (const dir of candidateModelDirs()) {
    if (dir && fs.existsSync(path.join(dir, 'tokens.txt'))) return dir
  }
  return ''
}

function modelProblem(modelDir) {
  if (!modelDir) {
    return (
      'No Kroko model found. Looked in: ' +
      (candidateModelDirs().join('; ') || '(no candidate paths)') +
      '. Set SKEIN_STT_MODEL to a model directory containing tokens.txt.'
    )
  }
  const missing = MODEL_FILES.filter((name) => !fs.existsSync(path.join(modelDir, name)))
  if (missing.length === 0) return null
  return `Model is incomplete in ${modelDir}: missing ${missing.join(', ')}.`
}

function hotwordScore() {
  const raw = process.env.SKEIN_STT_HOTWORDS_SCORE
  const value = Number(raw === undefined || raw === '' ? 2 : raw)
  return Number.isFinite(value) && value >= 0 ? value : 2
}

function termsKey(list) {
  return list.join('\u0000')
}

function emitError(message) {
  const text = message instanceof Error ? message.message || String(message) : String(message)
  console.error('[stt-glossary-worker]', text)
  send({ type: 'error', message: text })
}

function resetSession() {
  stream = null
  session = null
  pendingAudio = new Float32Array(0)
}

function emitReady() {
  if (!recognizerInfo) return
  send({
    type: 'status',
    state: 'ready',
    mode: recognizerInfo.mode,
    terms: terms.length,
    lines: recognizerInfo.lines,
    loadMs: recognizerInfo.loadMs,
    modelDir: recognizerInfo.modelDir,
    score: recognizerInfo.score,
  })
}

function buildRecognizer() {
  const modelDir = resolveModelDir()
  const problem = modelProblem(modelDir)
  if (problem) throw new Error(problem)

  const started = nowMs()
  const table = readTokens(path.join(modelDir, 'tokens.txt'))
  const hotwords = buildHotwords(terms, table)
  const mode = hotwords ? 'beam' : 'greedy'
  const score = hotwordScore()

  const modelConfig = {
    transducer: {
      encoder: path.join(modelDir, 'encoder.onnx'),
      decoder: path.join(modelDir, 'decoder.onnx'),
      joiner: path.join(modelDir, 'joiner.onnx'),
    },
    tokens: path.join(modelDir, 'tokens.txt'),
    numThreads: 2,
    provider: 'cpu',
    debug: 0,
    modelType: '',
  }

  const config = {
    featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 },
    modelConfig,
    decodingMethod: mode === 'beam' ? 'modified_beam_search' : 'greedy_search',
    enableEndpoint: false,
  }

  if (mode === 'beam') {
    config.maxActivePaths = 4
    // The node addon reads hotwordsBuf/hotwordsBufSize on the recognizer
    // config itself (see streaming-asr.cc), not inside modelConfig.
    config.hotwordsBuf = hotwords
    config.hotwordsBufSize = Buffer.byteLength(hotwords, 'utf8')
    config.hotwordsScore = score
  }

  // Required lazily so a missing native addon is a normal worker error rather
  // than a crash at process start.
  const { OnlineRecognizer } = require(SHERPA_PATH)
  const next = new OnlineRecognizer(config)
  const loadMs = Math.round(nowMs() - started)

  return {
    recognizer: next,
    info: {
      mode,
      lines: hotwords ? hotwords.split('\n').length : 0,
      loadMs,
      modelDir,
      score,
    },
  }
}

function ensureRecognizer(reason) {
  const key = termsKey(terms)
  if (recognizer && recognizerKey === key) {
    emitReady()
    return
  }

  // Applying a different list invalidates any in-flight stream.
  resetSession()
  send({ type: 'status', state: 'loading', reason, terms: terms.length })

  recognizer = null
  recognizerKey = null
  recognizerInfo = null

  try {
    const built = buildRecognizer()
    recognizer = built.recognizer
    recognizerKey = key
    recognizerInfo = built.info
  } catch (error) {
    recognizer = null
    recognizerKey = null
    recognizerInfo = null
    throw error
  }

  emitReady()
  console.log(
    `[stt-glossary-worker] ${recognizerInfo.mode} recognizer loaded in ${recognizerInfo.loadMs} ms ` +
      `(${terms.length} terms, ${recognizerInfo.lines} hotword lines) from ${recognizerInfo.modelDir}`,
  )
}

function handleConfigure(message) {
  const nextTerms = parseTerms(message.words)
  const nextKey = termsKey(nextTerms)
  terms = nextTerms

  if (recognizer && recognizerKey === nextKey) {
    emitReady()
    return
  }

  try {
    ensureRecognizer('configure')
  } catch (error) {
    emitError(error)
  }
}

function handleStart() {
  const key = termsKey(terms)
  if (!recognizer || recognizerKey !== key) {
    try {
      ensureRecognizer('start')
    } catch (error) {
      emitError(error)
      return
    }
  }
  if (!recognizer) {
    emitError('The recognizer is not available.')
    return
  }

  resetSession()
  try {
    stream = recognizer.createStream()
  } catch (error) {
    emitError(error.message || String(error))
    return
  }

  sessionSeq += 1
  session = {
    id: sessionSeq,
    received: 0,
    lastText: null,
  }
  send({ type: 'listening' })
}

function toFloat32(samples) {
  if (samples instanceof Float32Array) return samples
  if (samples instanceof ArrayBuffer) return new Float32Array(samples)
  if (ArrayBuffer.isView(samples)) {
    if (samples.byteLength % 4 !== 0) return null
    return new Float32Array(samples.buffer, samples.byteOffset, samples.byteLength / 4)
  }
  if (Array.isArray(samples)) return Float32Array.from(samples)
  return null
}

function decodeChunk(samples) {
  stream.acceptWaveform({ samples, sampleRate: SAMPLE_RATE })
  while (recognizer.isReady(stream)) recognizer.decode(stream)
}

function emitPartial() {
  if (!recognizer || !stream || !session) return
  const raw = (recognizer.getResult(stream).text || '').trim()
  const text = normalizeText(raw, terms)
  if (text === session.lastText) return
  session.lastText = text
  send({
    type: 'partial',
    text,
    raw,
    audioMs: Math.round(session.received / (SAMPLE_RATE / 1000)),
  })
}

function handleAudio(message) {
  if (!session || !stream) return
  const samples = toFloat32(message.samples)
  if (!samples || samples.length === 0) return

  try {
    session.received += samples.length
    const combined = new Float32Array(pendingAudio.length + samples.length)
    combined.set(pendingAudio, 0)
    combined.set(samples, pendingAudio.length)

    let offset = 0
    while (combined.length - offset >= CHUNK_SAMPLES) {
      decodeChunk(combined.subarray(offset, offset + CHUNK_SAMPLES))
      offset += CHUNK_SAMPLES
    }
    pendingAudio = combined.slice(offset)
    emitPartial()
  } catch (error) {
    emitError(error.message || String(error))
    resetSession()
  }
}

function handleStop() {
  if (!session || !stream) return
  const active = session
  const started = nowMs()

  try {
    if (pendingAudio.length > 0) {
      decodeChunk(pendingAudio)
      pendingAudio = new Float32Array(0)
    }

    // Kroko's encoder chunk is 1.28 s. Decode the synthetic tail in normal
    // 100 ms chunks so the last words and the final punctuation commit.
    for (let offset = 0; offset < TAIL.length; offset += CHUNK_SAMPLES) {
      decodeChunk(TAIL.subarray(offset, Math.min(offset + CHUNK_SAMPLES, TAIL.length)))
    }
    stream.inputFinished()
    while (recognizer.isReady(stream)) recognizer.decode(stream)

    const raw = (recognizer.getResult(stream).text || '').trim()
    const text = normalizeText(raw, terms)
    const decodeMs = Math.round(nowMs() - started)

    send({
      type: 'final',
      text,
      raw,
      audioMs: Math.round(active.received / (SAMPLE_RATE / 1000)),
      decodeMs,
    })
  } catch (error) {
    emitError(error.message || String(error))
  } finally {
    resetSession()
  }
}

function handleCancel() {
  resetSession()
  send({ type: 'cancelled' })
}

function handleMessage(message) {
  if (!message || typeof message !== 'object') return
  try {
    switch (message.type) {
      case 'configure':
        handleConfigure(message)
        break
      case 'start':
        handleStart()
        break
      case 'audio':
        handleAudio(message)
        break
      case 'stop':
        handleStop()
        break
      case 'cancel':
        handleCancel()
        break
      case 'shutdown':
        resetSession()
        process.exit(0)
        break
      default:
        break
    }
  } catch (error) {
    emitError(error)
    resetSession()
  }
}

if (parentPort) parentPort.on('message', (event) => handleMessage(event.data))
else process.on('message', handleMessage)

process.on('uncaughtException', (error) => {
  emitError(error.stack || String(error))
})
process.on('unhandledRejection', (reason) => {
  emitError(String(reason))
})

send({
  type: 'worker-ready',
  pid: process.pid,
  modelDir: resolveModelDir(),
  candidates: candidateModelDirs(),
  versions: {
    electron: process.versions.electron,
    node: process.versions.node,
  },
})
