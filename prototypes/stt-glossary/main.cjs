'use strict'

// Electron main process for the standalone STT glossary prototype.
//
// One window, one narrow IPC bridge, one lazily forked utility process. The
// renderer never gets Node, and no network request is made. The utility process
// receives 16 kHz mono Float32 chunks and returns partial/final text.

const { app, BrowserWindow, ipcMain, session, utilityProcess } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const WORKER_PATH = path.join(__dirname, 'worker.cjs')
const PRELOAD_PATH = path.join(__dirname, 'preload.cjs')
const INDEX_PATH = path.join(__dirname, 'index.html')
const SAMPLE_RATE = 16000
const MAX_CHUNK_SAMPLES = SAMPLE_RATE * 2 // 2 s per IPC message
const MAX_TERM_INPUT = 20000
const MAX_TERM_ITEMS = 200

let mainWindow = null
let worker = null
let workerSpawned = false
let workerQueue = []
let latestReady = null
let quitting = false

function modelCandidates() {
  const dirs = []
  const override = (process.env.SKEIN_STT_MODEL || '').trim()
  if (override) dirs.push(override)
  const appData = app.getPath('appData')
  dirs.push(path.join(appData, 'skein-replay', 'models', 'stt', 'kroko-en-128'))
  dirs.push(path.join(appData, 'Skein', 'models', 'stt', 'kroko-en-128'))
  return [...new Set(dirs)]
}

function resolveModelDir() {
  for (const dir of modelCandidates()) {
    try {
      if (fs.existsSync(path.join(dir, 'tokens.txt'))) return dir
    } catch {
      // Ignore unreadable candidates and keep looking.
    }
  }
  return ''
}

function hotwordScore() {
  const raw = process.env.SKEIN_STT_HOTWORDS_SCORE
  const value = Number(raw === undefined || raw === '' ? 2 : raw)
  return Number.isFinite(value) && value >= 0 ? value : 2
}

function sendToRenderer(message) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue
    win.webContents.send('stt:event', message)
  }
}

function flushQueue() {
  if (!worker || !workerSpawned) return
  for (const message of workerQueue.splice(0)) {
    try {
      worker.postMessage(message)
    } catch (error) {
      console.error('[stt-glossary] could not send queued command', error)
    }
  }
}

function stopWorker() {
  const active = worker
  worker = null
  workerSpawned = false
  workerQueue = []
  if (!active) return
  try {
    active.kill()
  } catch (error) {
    console.error('[stt-glossary] could not stop worker', error)
  }
}

function ensureWorker() {
  if (worker) return worker

  const modelDir = resolveModelDir()
  const forked = utilityProcess.fork(WORKER_PATH, [], {
    serviceName: 'skein-stt-glossary',
    env: {
      ...process.env,
      SKEIN_STT_MODEL: modelDir,
    },
  })
  worker = forked
  workerSpawned = false

  forked.on('spawn', () => {
    if (worker !== forked) return
    workerSpawned = true
    flushQueue()
  })

  forked.on('message', (message) => {
    if (!message || typeof message !== 'object') return
    if (message.type === 'worker-ready') {
      console.log(
        `[stt-glossary] worker ready (pid ${message.pid}) model: ${message.modelDir || 'not found'}`,
      )
    }
    if (message.type === 'status' && message.state === 'ready') {
      latestReady = message
    }
    if (message.type === 'error') {
      console.error('[stt-glossary] worker error:', message.message)
    }
    sendToRenderer(message)
  })

  forked.on('exit', (code) => {
    if (worker === forked) {
      worker = null
      workerSpawned = false
      workerQueue = []
      latestReady = null
    }
    if (!quitting) {
      console.warn(`[stt-glossary] worker exited with code ${code}`)
      sendToRenderer({
        type: 'error',
        message: `Recognition worker exited with code ${code}.`,
      })
    }
  })

  forked.stderr?.on('data', (chunk) => {
    console.error(`[stt-glossary][worker] ${String(chunk).trimEnd()}`)
  })
  forked.stdout?.on('data', (chunk) => {
    console.log(`[stt-glossary][worker] ${String(chunk).trimEnd()}`)
  })

  return forked
}

function postCommand(message) {
  const active = ensureWorker()
  if (!workerSpawned) {
    workerQueue.push(message)
    return
  }
  try {
    active.postMessage(message)
  } catch (error) {
    console.error('[stt-glossary] could not send command', error)
  }
}

function toFloat32(value) {
  if (value instanceof Float32Array) return value
  if (value instanceof ArrayBuffer) return new Float32Array(value)
  if (ArrayBuffer.isView(value)) {
    if (value.byteLength % 4 !== 0) return null
    return new Float32Array(value.buffer, value.byteOffset, value.byteLength / 4)
  }
  if (Array.isArray(value)) {
    if (value.length > MAX_CHUNK_SAMPLES) return null
    return Float32Array.from(value)
  }
  return null
}

function normalizeTermInput(value) {
  if (typeof value === 'string') {
    return value.length <= MAX_TERM_INPUT ? value : null
  }
  if (Array.isArray(value)) {
    if (value.length > MAX_TERM_ITEMS) return null
    if (!value.every((item) => typeof item === 'string' && item.length <= 1000)) return null
    return value
  }
  return null
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 980,
    height: 760,
    minWidth: 420,
    minHeight: 560,
    title: 'STT Glossary Prototype',
    backgroundColor: '#0d1016',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  void mainWindow.loadFile(INDEX_PATH)
}

ipcMain.handle('stt:info', () => ({
  modelDir: latestReady?.modelDir || resolveModelDir(),
  candidates: modelCandidates(),
  score: latestReady?.score ?? hotwordScore(),
  sampleRate: SAMPLE_RATE,
  status: latestReady,
}))

ipcMain.handle('stt:configure', (_event, words) => {
  const value = normalizeTermInput(words)
  if (value === null) {
    return { ok: false, code: 'INVALID_TERMS', message: 'Terms must be a string or an array of strings.' }
  }
  postCommand({ type: 'configure', words: value })
  return { ok: true }
})

ipcMain.handle('stt:start', () => {
  postCommand({ type: 'start' })
  return { ok: true }
})

ipcMain.handle('stt:stop', () => {
  postCommand({ type: 'stop' })
  return { ok: true }
})

ipcMain.handle('stt:cancel', () => {
  postCommand({ type: 'cancel' })
  return { ok: true }
})

ipcMain.on('stt:audio', (_event, samples) => {
  const value = toFloat32(samples)
  if (!value || value.length === 0 || value.length > MAX_CHUNK_SAMPLES) return
  postCommand({ type: 'audio', samples: value })
})

app.on('before-quit', () => {
  quitting = true
  stopWorker()
})

app.on('window-all-closed', () => {
  quitting = true
  stopWorker()
  app.quit()
})

app.whenReady().then(() => {
  // getUserMedia only; the prototype makes no other permission requests.
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => {
    callback(permission === 'media')
  })
  session.defaultSession.setPermissionCheckHandler((_contents, permission) => {
    return permission === 'media'
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})
