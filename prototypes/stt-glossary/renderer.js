'use strict'

// Renderer for the standalone dictation prototype. No framework, no imports.

const SEED_TERMS = [
  'Skein',
  'Claude',
  'MCP',
  'OpenCode',
  'sherpa-onnx',
  'WebSocket',
  'TypeScript',
  'GitHub',
  'Kroko',
  'Electron',
  'Vite',
  'macOS',
]

const TARGET_RATE = 16000
const CHUNK_SAMPLES = 1600
const CAPTURE_CHUNK_MS = 100

const el = {
  terms: document.getElementById('terms'),
  apply: document.getElementById('apply'),
  applyHint: document.getElementById('apply-hint'),
  mic: document.getElementById('mic'),
  liveText: document.getElementById('live-text'),
  statePill: document.getElementById('state-pill'),
  log: document.getElementById('log'),
  copy: document.getElementById('copy'),
  clear: document.getElementById('clear'),
  wav: document.getElementById('wav'),
  wavName: document.getElementById('wav-name'),
  error: document.getElementById('error'),
  statMode: document.getElementById('stat-mode'),
  statTerms: document.getElementById('stat-terms'),
  statLines: document.getElementById('stat-lines'),
  statLoad: document.getElementById('stat-load'),
  statScore: document.getElementById('stat-score'),
  modelPath: document.getElementById('model-path'),
}

const WORKLET_SOURCE = `
class GlossaryCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super()
    const settings = (options && options.processorOptions) || {}
    this.chunkSize = settings.chunkSamples || 1600
    this.buffer = new Float32Array(this.chunkSize)
    this.offset = 0
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0]
    if (!channel) return true
    for (let index = 0; index < channel.length; index += 1) {
      this.buffer[this.offset] = channel[index]
      this.offset += 1
      if (this.offset === this.chunkSize) {
        this.port.postMessage(this.buffer)
        this.buffer = new Float32Array(this.chunkSize)
        this.offset = 0
      }
    }
    return true
  }
}

registerProcessor('glossary-capture', GlossaryCaptureProcessor)
`

const state = {
  appState: 'starting',
  modelReady: false,
  recording: false,
  starting: false,
  releaseRequested: false,
  wavBusy: false,
  loadingReason: 'configure',
  partial: '',
  entries: [],
}

let audioContext = null
let micStream = null
let micSource = null
let micNode = null
let micSink = null
let micPcm = new Float32Array(0)
let applyTimer = 0
let finalizeTimer = 0
let wavTimer = 0
let copyTimer = 0

function setHint(text) {
  el.applyHint.textContent = text
}

function setState(next) {
  state.appState = next
  const labels = {
    starting: 'starting',
    loading: 'loading',
    ready: 'ready',
    listening: 'listening',
    finalizing: 'finishing',
    decoding: 'decoding wav',
    error: 'error',
  }
  el.statePill.textContent = labels[next] || next
  el.statePill.dataset.state = next
  el.mic.setAttribute('aria-pressed', state.recording ? 'true' : 'false')
  syncControls()
}

function syncControls() {
  const busy = state.appState === 'starting' || state.appState === 'loading'
  const canApply =
    !busy &&
    !state.recording &&
    !state.starting &&
    !state.wavBusy &&
    state.appState !== 'listening' &&
    state.appState !== 'finalizing' &&
    state.appState !== 'decoding'
  el.apply.disabled = !canApply
  el.mic.disabled =
    !state.recording &&
    (busy ||
      state.wavBusy ||
      state.appState === 'decoding' ||
      state.appState === 'finalizing')
  el.wav.disabled =
    busy || state.recording || state.starting || state.wavBusy || state.appState === 'finalizing'
  el.copy.disabled = state.entries.length === 0
  el.clear.disabled = state.entries.length === 0
}

function showError(message) {
  el.error.textContent = message
  el.error.classList.remove('hidden')
}

function hideError() {
  el.error.classList.add('hidden')
  el.error.textContent = ''
}

function renderModelPath(dir) {
  if (dir) {
    el.modelPath.textContent = `Model: ${dir}`
  } else {
    el.modelPath.textContent =
      'Model: not found. Set SKEIN_STT_MODEL or install kroko-en-128 under %APPDATA%\\skein-replay\\models\\stt\\.'
  }
}

function updateStats(message) {
  el.statMode.textContent =
    message.mode === 'beam' ? 'beam' : message.mode === 'greedy' ? 'greedy' : '—'
  el.statTerms.textContent = Number.isFinite(message.terms) ? String(message.terms) : '—'
  el.statLines.textContent = Number.isFinite(message.lines) ? String(message.lines) : '—'
  el.statLoad.textContent = Number.isFinite(message.loadMs)
    ? `${(message.loadMs / 1000).toFixed(1)} s`
    : '—'
  el.statScore.textContent = Number.isFinite(message.score)
    ? Number(message.score).toFixed(1)
    : '—'
}

function showLivePlaceholder(text) {
  el.liveText.replaceChildren()
  const placeholder = document.createElement('span')
  placeholder.className = 'placeholder'
  placeholder.textContent = text
  el.liveText.append(placeholder)
}

function resetLive() {
  state.partial = ''
  showLivePlaceholder('Hold the mic and speak.')
}

function updateLive(text) {
  state.partial = text || ''
  if (!text) {
    showLivePlaceholder('Listening…')
    return
  }
  el.liveText.replaceChildren()
  const p = document.createElement('p')
  p.className = 'live-partial'
  p.textContent = text
  el.liveText.append(p)
}

function renderLog() {
  el.log.replaceChildren()
  if (state.entries.length === 0) {
    const empty = document.createElement('p')
    empty.className = 'empty'
    empty.textContent =
      "Final transcripts appear here. Each entry keeps the model's raw text underneath."
    el.log.append(empty)
    syncControls()
    return
  }

  for (const entry of state.entries) {
    const article = document.createElement('article')
    article.className = 'entry'

    const text = document.createElement('p')
    text.className = 'entry-text'
    text.textContent = entry.text

    const raw = document.createElement('p')
    raw.className = 'entry-raw'
    raw.textContent = `raw: ${entry.raw || '—'}`

    const meta = document.createElement('p')
    meta.className = 'entry-meta'
    meta.textContent = `${Math.round(entry.audioMs / 100) / 10}s audio · ${entry.decodeMs}ms decode`

    article.append(text, raw, meta)
    el.log.append(article)
  }
  el.log.scrollTop = el.log.scrollHeight
  syncControls()
}

function handleStatus(message) {
  if (message.state === 'loading') {
    state.loadingReason = message.reason || 'configure'
    setState('loading')
    setHint(
      state.loadingReason === 'start'
        ? 'Loading the recognizer…'
        : 'Rebuilding the recognizer with the new word list…',
    )
    window.clearTimeout(applyTimer)
    applyTimer = window.setTimeout(() => {
      if (state.appState !== 'loading') return
      showError('The recognizer did not finish loading. Check the model path and try again.')
      setState('error')
      setHint('Apply again to retry.')
    }, 60000)
    return
  }

  if (message.state === 'ready') {
    window.clearTimeout(applyTimer)
    state.modelReady = true
    updateStats(message)
    renderModelPath(message.modelDir)
    hideError()
    if (state.wavBusy) {
      setState('decoding')
      setHint('Model ready. Feeding the WAV…')
    } else if (state.recording) {
      setState('listening')
      setHint('Listening… release when done.')
    } else {
      setState('ready')
      setHint(
        `Ready · ${message.terms} term${message.terms === 1 ? '' : 's'} · ${message.lines} hotword line${
          message.lines === 1 ? '' : 's'
        }.`,
      )
    }
  }
}

function handleFinal(message) {
  window.clearTimeout(finalizeTimer)
  window.clearTimeout(wavTimer)
  state.recording = false
  state.starting = false
  state.releaseRequested = false
  state.wavBusy = false
  state.modelReady = true
  showLivePlaceholder(
    message.text ? 'Final transcript added below.' : 'No speech detected in that audio.',
  )
  state.entries.push({
    text: message.text || '(no speech detected)',
    raw: message.raw || '',
    audioMs: Number(message.audioMs) || 0,
    decodeMs: Number(message.decodeMs) || 0,
  })
  renderLog()
  setState('ready')
  setHint(`Final transcript ready · ${Math.round((message.audioMs || 0) / 100) / 10}s audio.`)
}

function handleEvent(message) {
  if (!message || typeof message !== 'object') return
  switch (message.type) {
    case 'status':
      handleStatus(message)
      break
    case 'listening':
      if (state.recording) {
        setState('listening')
        setHint('Listening… release when done.')
      }
      break
    case 'partial':
      if (state.recording) {
        updateLive(message.text)
        setHint('Listening… release when done.')
      }
      break
    case 'final':
      handleFinal(message)
      break
    case 'cancelled':
      state.recording = false
      state.starting = false
      state.releaseRequested = false
      state.wavBusy = false
      resetLive()
      setState(state.modelReady ? 'ready' : 'error')
      setHint(state.modelReady ? 'Ready — hold the mic.' : 'Apply again to retry.')
      break
    case 'error':
      window.clearTimeout(applyTimer)
      window.clearTimeout(finalizeTimer)
      window.clearTimeout(wavTimer)
      state.recording = false
      state.starting = false
      state.releaseRequested = false
      state.wavBusy = false
      void teardownCapture()
      showError(message.message || 'The recognizer reported an error.')
      setState('error')
      setHint('Apply again to retry.')
      break
    default:
      break
  }
}

async function applyTerms() {
  if (!window.sttProto) return
  if (state.recording || state.starting || state.wavBusy) return
  window.clearTimeout(applyTimer)
  hideError()
  setState('loading')
  setHint('Rebuilding the recognizer with the new word list…')
  try {
    const result = await window.sttProto.configure(el.terms.value)
    if (result && result.ok === false) {
      throw new Error(result.message || 'The word list was rejected.')
    }
    applyTimer = window.setTimeout(() => {
      if (state.appState !== 'loading') return
      showError('The recognizer did not finish loading. Check the model path and try again.')
      setState('error')
      setHint('Apply again to retry.')
    }, 60000)
  } catch (error) {
    showError(`Could not apply the word list: ${error.message || error}`)
    setState('error')
    setHint('Apply again to retry.')
  }
}

function resampleLinear(input, fromRate, toRate) {
  if (!input || input.length === 0) return new Float32Array(0)
  if (fromRate === toRate) return input.slice()
  const outLength = Math.max(1, Math.round((input.length * toRate) / fromRate))
  const out = new Float32Array(outLength)
  if (input.length === 1) {
    out.fill(input[0])
    return out
  }
  const step = (input.length - 1) / Math.max(1, outLength - 1)
  for (let index = 0; index < outLength; index += 1) {
    const position = index * step
    const low = Math.floor(position)
    const high = Math.min(low + 1, input.length - 1)
    const mix = position - low
    out[index] = input[low] * (1 - mix) + input[high] * mix
  }
  return out
}

function sendPcm(chunk, sampleRate) {
  if (!chunk || chunk.length === 0) return
  const resampled =
    sampleRate === TARGET_RATE ? chunk.slice() : resampleLinear(chunk, sampleRate, TARGET_RATE)
  if (resampled.length === 0) return
  window.sttProto.audio(resampled)
}

function queuePcm(chunk, sampleRate) {
  if (!chunk || chunk.length === 0) return
  const combined = new Float32Array(micPcm.length + chunk.length)
  combined.set(micPcm, 0)
  combined.set(chunk, micPcm.length)
  micPcm = combined

  const sourceChunk = Math.max(1, Math.round((sampleRate * CAPTURE_CHUNK_MS) / 1000))
  while (micPcm.length >= sourceChunk) {
    const piece = micPcm.slice(0, sourceChunk)
    micPcm = micPcm.slice(sourceChunk)
    sendPcm(piece, sampleRate)
  }
}

async function startAudioCapture() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone capture is not available in this window.')
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  })
  micStream = stream

  let context
  try {
    context = new AudioContext({ sampleRate: TARGET_RATE, latencyHint: 'interactive' })
  } catch {
    context = new AudioContext({ latencyHint: 'interactive' })
  }
  audioContext = context
  if (context.state === 'suspended') await context.resume()

  const source = context.createMediaStreamSource(stream)
  micSource = source
  micPcm = new Float32Array(0)

  const handleChunk = (chunk) => {
    if (!state.recording) return
    queuePcm(chunk, context.sampleRate)
  }

  let node
  try {
    const blob = new Blob([WORKLET_SOURCE], { type: 'application/javascript' })
    const url = URL.createObjectURL(blob)
    try {
      await context.audioWorklet.addModule(url)
    } finally {
      URL.revokeObjectURL(url)
    }
    node = new AudioWorkletNode(context, 'glossary-capture', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
      channelCountMode: 'explicit',
      processorOptions: { chunkSamples: CHUNK_SAMPLES },
    })
    node.port.onmessage = (event) => handleChunk(event.data)
  } catch {
    // ScriptProcessorNode fallback for environments without AudioWorklet.
    node = context.createScriptProcessor(4096, 1, 1)
    let scriptBuffer = new Float32Array(CHUNK_SAMPLES)
    let scriptOffset = 0
    node.onaudioprocess = (event) => {
      if (!state.recording) return
      const input = event.inputBuffer.getChannelData(0)
      for (let index = 0; index < input.length; index += 1) {
        scriptBuffer[scriptOffset] = input[index]
        scriptOffset += 1
        if (scriptOffset === CHUNK_SAMPLES) {
          handleChunk(scriptBuffer)
          scriptBuffer = new Float32Array(CHUNK_SAMPLES)
          scriptOffset = 0
        }
      }
    }
  }

  micNode = node
  const sink = context.createGain()
  sink.gain.value = 0
  micSink = sink
  source.connect(node)
  node.connect(sink)
  sink.connect(context.destination)
}

async function teardownCapture() {
  state.recording = false
  state.starting = false
  micPcm = new Float32Array(0)

  const node = micNode
  micNode = null
  if (node) {
    try {
      if (node.port) node.port.onmessage = null
      if ('onaudioprocess' in node) node.onaudioprocess = null
      node.disconnect()
    } catch {
      // Already disconnected.
    }
  }

  const source = micSource
  micSource = null
  if (source) {
    try {
      source.disconnect()
    } catch {
      // Already disconnected.
    }
  }

  const sink = micSink
  micSink = null
  if (sink) {
    try {
      sink.disconnect()
    } catch {
      // Already disconnected.
    }
  }

  const stream = micStream
  micStream = null
  if (stream) {
    for (const track of stream.getTracks()) {
      try {
        track.stop()
      } catch {
        // Already stopped.
      }
    }
  }

  const context = audioContext
  audioContext = null
  if (context) {
    try {
      await context.close()
    } catch {
      // Already closed.
    }
  }
}

async function beginDictation() {
  if (!window.sttProto || state.recording || state.starting || state.wavBusy) return
  if (state.appState === 'loading') return

  state.starting = true
  state.releaseRequested = false
  hideError()
  setState('starting')
  setHint('Starting the microphone…')

  try {
    const result = await window.sttProto.start()
    if (result && result.ok === false) {
      throw new Error(result.message || 'The recognizer did not start.')
    }
    if (state.releaseRequested || state.appState === 'error') {
      state.releaseRequested = false
      state.starting = false
      await window.sttProto.cancel()
      if (state.appState !== 'error') {
        setState(state.modelReady ? 'ready' : 'error')
        setHint('Hold the mic while you speak.')
      }
      return
    }

    await startAudioCapture()
    if (state.appState === 'error') {
      await teardownCapture()
      return
    }
    state.starting = false
    state.recording = true
    showLivePlaceholder('Listening…')
    setState('listening')
    setHint('Listening… release when done.')

    if (state.releaseRequested) {
      state.releaseRequested = false
      await finishDictation()
    }
  } catch (error) {
    await teardownCapture()
    try {
      await window.sttProto.cancel()
    } catch {
      // The worker may not be available.
    }
    state.starting = false
    showError(`Microphone unavailable: ${error.message || error}`)
    setState(state.modelReady ? 'ready' : 'error')
    setHint(state.modelReady ? 'Ready — hold the mic.' : 'Apply again to retry.')
  }
}

async function finishDictation({ cancel = false } = {}) {
  if (state.starting) {
    state.releaseRequested = true
    return
  }
  if (!state.recording) return

  await teardownCapture()
  window.clearTimeout(finalizeTimer)

  if (cancel) {
    try {
      await window.sttProto.cancel()
    } catch {
      // The worker may already be gone.
    }
    resetLive()
    setState(state.modelReady ? 'ready' : 'error')
    setHint(state.modelReady ? 'Ready — hold the mic.' : 'Apply again to retry.')
    return
  }

  setState('finalizing')
  setHint('Finishing the transcript…')
  window.clearTimeout(finalizeTimer)
  finalizeTimer = window.setTimeout(() => {
    if (state.appState !== 'finalizing') return
    showError('The recognizer did not return a final transcript.')
    setState(state.modelReady ? 'ready' : 'error')
  }, 30000)

  try {
    await window.sttProto.stop()
  } catch (error) {
    window.clearTimeout(finalizeTimer)
    showError(`Could not stop the recognizer: ${error.message || error}`)
    setState(state.modelReady ? 'ready' : 'error')
  }
}

function mixToMono(buffer) {
  const channels = Math.max(1, buffer.numberOfChannels)
  const out = new Float32Array(buffer.length)
  for (let channel = 0; channel < channels; channel += 1) {
    const data = buffer.getChannelData(channel)
    for (let index = 0; index < data.length; index += 1) {
      out[index] += data[index] / channels
    }
  }
  return out
}

async function runWavTest(file) {
  if (!window.sttProto || state.wavBusy) return
  if (state.recording || state.starting) return

  state.wavBusy = true
  hideError()
  setState('decoding')
  setHint('Decoding the WAV file…')
  el.wavName.textContent = file.name
  el.wav.value = ''
  window.clearTimeout(wavTimer)

  let context = null
  try {
    const bytes = await file.arrayBuffer()
    context = new AudioContext()
    const decoded = await context.decodeAudioData(bytes)
    const mono = mixToMono(decoded)
    const samples = resampleLinear(mono, decoded.sampleRate, TARGET_RATE)
    if (samples.length === 0) throw new Error('The WAV file contains no audio.')

    const configured = await window.sttProto.configure(el.terms.value)
    if (configured && configured.ok === false) {
      throw new Error(configured.message || 'The word list was rejected.')
    }
    setHint('Feeding the WAV to the recognizer…')
    await window.sttProto.start()

    for (let offset = 0; offset < samples.length; offset += CHUNK_SAMPLES) {
      window.sttProto.audio(samples.slice(offset, offset + CHUNK_SAMPLES))
    }
    await window.sttProto.stop()

    wavTimer = window.setTimeout(() => {
      if (!state.wavBusy) return
      state.wavBusy = false
      showError('No final transcript came back from the WAV test.')
      setState(state.modelReady ? 'ready' : 'error')
    }, 60000)
  } catch (error) {
    state.wavBusy = false
    showError(`WAV test failed: ${error.message || error}`)
    setState(state.modelReady ? 'ready' : 'error')
    setHint('Ready — load another WAV or hold the mic.')
    try {
      await window.sttProto.cancel()
    } catch {
      // The worker may not be available.
    }
  } finally {
    if (context) {
      try {
        await context.close()
      } catch {
        // Already closed.
      }
    }
  }
}

async function copyTranscript() {
  const text = state.entries.map((entry) => entry.text).join('\n')
  if (!text) return
  let copied = false
  try {
    await navigator.clipboard.writeText(text)
    copied = true
  } catch {
    const helper = document.createElement('textarea')
    helper.className = 'copy-helper'
    helper.value = text
    helper.setAttribute('readonly', '')
    document.body.append(helper)
    helper.select()
    try {
      copied = document.execCommand('copy')
    } catch {
      copied = false
    }
    helper.remove()
  }

  window.clearTimeout(copyTimer)
  el.copy.textContent = copied ? 'Copied' : 'Failed'
  copyTimer = window.setTimeout(() => {
    el.copy.textContent = 'Copy'
  }, 1200)
}

function clearTranscript() {
  state.entries = []
  renderLog()
  resetLive()
  setHint(state.modelReady ? 'Ready — hold the mic.' : 'Apply again to retry.')
}

function bindEvents() {
  if (window.sttProto?.onEvent) {
    window.sttProto.onEvent(handleEvent)
  }

  el.apply.addEventListener('click', () => {
    void applyTerms()
  })

  el.mic.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (state.recording || state.starting) return
    event.preventDefault()
    try {
      el.mic.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture is best-effort.
    }
    void beginDictation()
  })

  const release = (event) => {
    if (!state.recording && !state.starting) return
    if (event) event.preventDefault()
    void finishDictation()
  }
  el.mic.addEventListener('pointerup', release)
  el.mic.addEventListener('pointercancel', release)

  el.mic.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return
    if (event.repeat) {
      event.preventDefault()
      return
    }
    event.preventDefault()
    void beginDictation()
  })

  el.mic.addEventListener('keyup', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return
    event.preventDefault()
    release(event)
  })

  window.addEventListener('blur', () => {
    if (state.recording || state.starting) void finishDictation()
  })

  el.wav.addEventListener('change', () => {
    const file = el.wav.files?.[0]
    if (file) void runWavTest(file)
  })

  el.copy.addEventListener('click', () => {
    void copyTranscript()
  })

  el.clear.addEventListener('click', clearTranscript)

  window.addEventListener('beforeunload', () => {
    if (micStream) {
      for (const track of micStream.getTracks()) {
        try {
          track.stop()
        } catch {
          // Already stopped.
        }
      }
    }
    try {
      window.sttProto?.cancel()
    } catch {
      // Window is going away.
    }
  })
}

async function init() {
  el.terms.value = SEED_TERMS.join('\n')
  bindEvents()
  setState('starting')
  setHint('Starting…')

  if (!window.sttProto) {
    showError('The preload bridge is missing. This window is not running the prototype main process.')
    setState('error')
    return
  }

  try {
    const info = await window.sttProto.info()
    renderModelPath(info?.modelDir || '')
    if (!info?.modelDir) {
      showError(
        `No Kroko model found. Looked in: ${(info?.candidates || []).join(' · ')}. ` +
          'Set SKEIN_STT_MODEL or install the model.',
      )
    }
  } catch (error) {
    showError(`Could not read the model path: ${error.message || error}`)
  }

  // Auto-apply the seed list once so the very first mic press has hotwords.
  await applyTerms()
}

void init()
