// Local streaming speech-to-text worker (CommonJS).
//
// Runs in an Electron `utilityProcess` in production, or under plain Node
// with child_process IPC for the fixture test. It loads the Kroko
// 128-L English streaming model once, accepts 16 kHz mono Float32 chunks and
// emits partial/final text. No audio is written to disk or sent anywhere.
//
// Protocol
//   in : start { sessionId, sampleRate }
//        audio { sessionId, samples: Float32Array }
//        stop  { sessionId }
//        cancel{ sessionId }
//        preload (opt-in prewarm; loads the model with no session)
//        shutdown
//   out: worker-ready, state, partial, final, cancelled, error
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { performance } = require('node:perf_hooks')

const MODEL_DIR = (process.env.SKEIN_STT_MODEL || '').trim()
const MODEL_FILES = ['encoder.onnx', 'decoder.onnx', 'joiner.onnx', 'tokens.txt']
const SAMPLE_RATE = 16000
const CHUNK_SAMPLES = 1600 // 100 ms
const TAIL_MS = Number(process.env.SKEIN_STT_TAIL_MS || 2600)
const TAIL = new Float32Array(Math.round((SAMPLE_RATE * TAIL_MS) / 1000))

const parentPort = process.parentPort || null
const send = (message) => {
  try {
    if (parentPort) parentPort.postMessage(message)
    else if (process.send) process.send(message)
  } catch (error) {
    // A dead parent must not crash the worker.
    console.error('[stt-worker] send failed', error)
  }
}

let recognizer = null
let loadError = null
let stream = null
let session = null

function nowMs() {
  return performance.now()
}

function modelProblem() {
  if (!MODEL_DIR) {
    return { code: 'MODEL_MISSING', message: 'SKEIN_STT_MODEL is not set.', missing: MODEL_FILES }
  }
  const missing = MODEL_FILES.filter((name) => !fs.existsSync(path.join(MODEL_DIR, name)))
  if (missing.length === 0) return null
  return {
    code: 'MODEL_MISSING',
    message: `Speech model files are missing in ${MODEL_DIR}`,
    missing,
  }
}

function emitError(error, sessionId) {
  send({
    type: 'error',
    sessionId: sessionId || null,
    code: error.code || 'STT_FAILED',
    message: error.message || String(error),
    ...(error.modelPath ? { modelPath: error.modelPath } : {}),
    ...(error.missing ? { missing: error.missing } : {}),
  })
  send({ type: 'state', state: 'error', sessionId: sessionId || null, code: error.code || 'STT_FAILED' })
}

function loadModel() {
  const problem = modelProblem()
  if (problem) {
    const error = new Error(problem.message)
    error.code = problem.code
    error.modelPath = MODEL_DIR
    error.missing = problem.missing
    throw error
  }

  const started = nowMs()
  send({ type: 'state', state: 'loading' })

  // Required lazily so a missing native addon is a normal worker error rather
  // than a crash at process start.
  const { OnlineRecognizer } = require('sherpa-onnx-node')
  recognizer = new OnlineRecognizer({
    featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 },
    modelConfig: {
      transducer: {
        encoder: path.join(MODEL_DIR, 'encoder.onnx'),
        decoder: path.join(MODEL_DIR, 'decoder.onnx'),
        joiner: path.join(MODEL_DIR, 'joiner.onnx'),
      },
      tokens: path.join(MODEL_DIR, 'tokens.txt'),
      numThreads: 2,
      provider: 'cpu',
      debug: 0,
      modelType: '',
    },
    decodingMethod: 'greedy_search',
    maxActivePaths: 4,
    enableEndpoint: false,
  })

  const loadMs = Math.round(nowMs() - started)
  send({ type: 'state', state: 'ready', loadMs })
  console.log(`[stt-worker] model loaded in ${loadMs} ms from ${MODEL_DIR}`)
}

function resetSession() {
  stream = null
  session = null
}

function handleStart(message) {
  const sessionId = typeof message.sessionId === 'string' ? message.sessionId : ''
  if (!sessionId) return

  if (session && session.id !== sessionId) resetSession()
  if (!recognizer) {
    if (loadError) {
      emitError(loadError, sessionId)
      return
    }
    try {
      loadModel()
    } catch (error) {
      loadError = {
        code: error.code || 'MODEL_LOAD_FAILED',
        message: error.message || String(error),
        modelPath: MODEL_DIR,
        ...(error.missing ? { missing: error.missing } : {}),
      }
      emitError(loadError, sessionId)
      return
    }
  }

  try {
    stream = recognizer.createStream()
  } catch (error) {
    emitError(
      { code: 'STREAM_FAILED', message: error.message || String(error) },
      sessionId,
    )
    resetSession()
    return
  }

  session = {
    id: sessionId,
    seq: 0,
    lastText: '',
    audioSamples: 0,
    partials: 0,
    firstPartialMs: null,
    started: nowMs(),
  }
  send({ type: 'state', state: 'listening', sessionId })
}

function handleAudio(message) {
  if (!session || !stream || message.sessionId !== session.id) return
  let samples = message.samples
  if (!(samples instanceof Float32Array)) {
    if (samples instanceof ArrayBuffer) samples = new Float32Array(samples)
    else if (ArrayBuffer.isView(samples)) {
      samples = new Float32Array(samples.buffer, samples.byteOffset, samples.byteLength / 4)
    } else return
  }
  if (samples.length === 0) return

  try {
    const decodeStarted = nowMs()
    stream.acceptWaveform({ samples, sampleRate: SAMPLE_RATE })
    while (recognizer.isReady(stream)) recognizer.decode(stream)
    const decodeMs = nowMs() - decodeStarted
    session.audioSamples += samples.length

    const text = (recognizer.getResult(stream).text || '').trim()
    if (text !== session.lastText) {
      session.lastText = text
      session.seq += 1
      session.partials += 1
      if (session.firstPartialMs === null) {
        session.firstPartialMs = Math.round(nowMs() - session.started)
      }
      send({
        type: 'partial',
        sessionId: session.id,
        seq: session.seq,
        text,
        audioMs: Math.round(session.audioSamples / (SAMPLE_RATE / 1000)),
        decodeMs: Math.round(decodeMs),
      })
    }
  } catch (error) {
    emitError(
      { code: 'DECODE_FAILED', message: error.message || String(error) },
      session.id,
    )
    resetSession()
  }
}

function handleStop(message) {
  if (!session || !stream || message.sessionId !== session.id) return
  const active = session
  send({ type: 'state', state: 'finalizing', sessionId: active.id })

  const started = nowMs()
  try {
    // Kroko's encoder chunk is 1.28 s. The synthetic tail is decoded in normal
    // chunks so the last words and the sentence-final period are committed.
    for (let offset = 0; offset < TAIL.length; offset += CHUNK_SAMPLES) {
      const part = TAIL.subarray(offset, Math.min(offset + CHUNK_SAMPLES, TAIL.length))
      stream.acceptWaveform({ samples: part, sampleRate: SAMPLE_RATE })
      while (recognizer.isReady(stream)) recognizer.decode(stream)
    }
    stream.inputFinished()
    while (recognizer.isReady(stream)) recognizer.decode(stream)
    const text = (recognizer.getResult(stream).text || '').trim()
    const decodeMs = Math.round(nowMs() - started)

    send({
      type: 'final',
      sessionId: active.id,
      text,
      audioMs: Math.round(active.audioSamples / (SAMPLE_RATE / 1000)),
      decodeMs,
      reason: 'release',
      partials: active.partials,
      firstPartialMs: active.firstPartialMs,
    })
  } catch (error) {
    emitError(
      { code: 'FINALIZE_FAILED', message: error.message || String(error) },
      active.id,
    )
  } finally {
    resetSession()
    send({ type: 'state', state: 'idle', sessionId: active.id })
  }
}

function handleCancel(message) {
  if (!session) return
  if (message.sessionId && message.sessionId !== session.id) return
  const sessionId = session.id
  resetSession()
  send({ type: 'cancelled', sessionId })
  send({ type: 'state', state: 'idle', sessionId })
}

function handlePreload() {
  if (recognizer) {
    send({ type: 'state', state: 'ready', prewarmed: true })
    return
  }
  if (loadError) {
    emitError(loadError)
    return
  }
  try {
    loadModel()
  } catch (error) {
    loadError = {
      code: error.code || 'MODEL_LOAD_FAILED',
      message: error.message || String(error),
      modelPath: MODEL_DIR,
      ...(error.missing ? { missing: error.missing } : {}),
    }
    emitError(loadError)
  }
}

function handleMessage(message) {
  if (!message || typeof message !== 'object') return
  switch (message.type) {
    case 'start':
      handleStart(message)
      break
    case 'audio':
      handleAudio(message)
      break
    case 'stop':
      handleStop(message)
      break
    case 'cancel':
      handleCancel(message)
      break
    case 'preload':
      handlePreload()
      break
    case 'shutdown':
      resetSession()
      process.exit(0)
      break
    default:
      break
  }
}

if (parentPort) parentPort.on('message', (event) => handleMessage(event.data))
else process.on('message', handleMessage)

process.on('uncaughtException', (error) => {
  emitError({ code: 'WORKER_CRASH', message: error.stack || String(error) })
})
process.on('unhandledRejection', (reason) => {
  emitError({ code: 'WORKER_CRASH', message: String(reason) })
})

send({
  type: 'worker-ready',
  pid: process.pid,
  modelPath: MODEL_DIR,
  versions: { electron: process.versions.electron, node: process.versions.node },
})
