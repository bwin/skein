// Fixture test for the STT worker without a microphone or Electron.
//
//   cd app
//   node electron/stt-fixture-test.cjs [fixture.f32] [--fast]
//
// Feeds 16 kHz mono Float32 in 100 ms chunks on a real-time schedule, then
// sends stop and reports partial/final timing. Uses SKEIN_STT_MODEL when set.
'use strict'

const { fork } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { performance } = require('node:perf_hooks')

const MODEL = (
  process.env.SKEIN_STT_MODEL ||
  path.join(
    os.tmpdir(),
    'skein-stt-poc',
    'models',
    'sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06',
  )
).trim()
const args = process.argv.slice(2)
const fast = args.includes('--fast')
const fixture =
  args.find((arg) => !arg.startsWith('--')) ||
  path.join(os.tmpdir(), 'skein-stt-poc', 'audio', 'short-02.f32')
const WORKER = path.join(__dirname, 'stt-worker.cjs')
const sessionId = `fixture-${Date.now()}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)))

if (!fs.existsSync(fixture)) {
  console.error(`fixture not found: ${fixture}`)
  process.exit(2)
}
const buffer = fs.readFileSync(fixture)
const samples = new Float32Array(
  buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
)
if (samples.length === 0) {
  console.error(`fixture is empty: ${fixture}`)
  process.exit(2)
}

console.log(
  JSON.stringify({
    model: MODEL,
    fixture,
    audioSec: +(samples.length / 16000).toFixed(2),
    mode: fast ? 'fast' : 'realtime',
  }),
)

const child = fork(WORKER, [], {
  env: { ...process.env, SKEIN_STT_MODEL: MODEL },
  stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  serialization: 'advanced',
})

let feedStarted = 0
let partialCount = 0
let firstPartial = null
let decodeTotal = 0
let finished = false

const timeout = setTimeout(() => {
  console.error('TIMEOUT after 120 s')
  child.kill()
  process.exit(1)
}, 120000)

async function feed() {
  feedStarted = performance.now()
  const chunk = 1600
  for (let offset = 0; offset < samples.length; offset += chunk) {
    child.send({
      type: 'audio',
      sessionId,
      samples: samples.subarray(offset, Math.min(offset + chunk, samples.length)),
    })
    if (!fast) await sleep(feedStarted + (offset + chunk) / 16 - performance.now())
  }
  const releaseWall = performance.now()
  child.send({ type: 'stop', sessionId })
  console.log(`release sent at ${Math.round(releaseWall - feedStarted)} ms of wall time`)
}

child.on('message', (message) => {
  if (!message || typeof message !== 'object') return
  switch (message.type) {
    case 'worker-ready':
      console.log(`worker ready pid=${message.pid} node=${message.versions.node}`)
      child.send({ type: 'start', sessionId, sampleRate: 16000 })
      break
    case 'state':
      console.log(`state ${message.state}${message.loadMs ? ` loadMs=${message.loadMs}` : ''}`)
      if (message.state === 'listening') void feed()
      break
    case 'partial':
      partialCount += 1
      decodeTotal += message.decodeMs || 0
      if (firstPartial === null) firstPartial = performance.now() - feedStarted
      console.log(
        `partial +${Math.round(performance.now() - feedStarted)}ms ` +
          `audio=${message.audioMs}ms seq=${message.seq} "${message.text}"`,
      )
      break
    case 'final': {
      if (finished) break
      finished = true
      decodeTotal += message.decodeMs || 0
      clearTimeout(timeout)
      const wallMs = Math.round(performance.now() - feedStarted)
      const summary = {
        ok: Boolean(message.text),
        text: message.text,
        partials: partialCount,
        firstPartialMs: firstPartial === null ? null : Math.round(firstPartial),
        releaseToFinalMs: message.decodeMs,
        totalWallMs: wallMs,
        audioSec: +(samples.length / 16000).toFixed(2),
        decodeWallMs: Math.round(decodeTotal),
        wallRtf: +(decodeTotal / 1000 / (samples.length / 16000)).toFixed(3),
      }
      console.log('FINAL ' + JSON.stringify(summary, null, 2))
      child.kill()
      process.exit(summary.ok ? 0 : 1)
      break
    }
    case 'error':
      clearTimeout(timeout)
      console.error('WORKER ERROR ' + JSON.stringify(message, null, 2))
      child.kill()
      process.exit(1)
      break
    case 'cancelled':
      console.log('cancelled ' + message.sessionId)
      break
    default:
      console.log('event ' + JSON.stringify(message))
  }
})

child.on('exit', (code) => {
  if (!finished) {
    clearTimeout(timeout)
    console.error(`worker exited before final (code ${code})`)
    process.exit(1)
  }
})
