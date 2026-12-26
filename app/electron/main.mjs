// Electron shell for Skein (v3).
// Starts the standalone server on the fixed loopback port DESKTOP_PORT (see
// server-port.mjs; saved data belongs to it), then points one BrowserWindow at
// it. The only preload is the narrow local-dictation bridge.
import {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  session,
  shell,
  utilityProcess,
} from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSkeinServer } from '../server/standalone.mjs'
import { startDesktopServer } from './server-port.mjs'
import { guardNavigation, isAllowedUrl, isTrustedSender } from './guards.mjs'
import {
  ARCHIVE_BYTES,
  MODEL_FILES,
  createSttModelManager,
} from './stt-models.mjs'

const APP_ROOT = fileURLToPath(new URL('..', import.meta.url))
const DIST_DIR = path.join(APP_ROOT, 'dist')
const DEV_URL = (process.env.SKEIN_DEV_URL ?? '').trim()
const OPEN_DEVTOOLS = process.env.SKEIN_DEVTOOLS === '1'
// React DevTools is a devDependency loaded into the default session for
// unpacked runs only (see installReactDevtools). Set SKEIN_SKIP_REACT_DEVTOOLS=1
// to skip the first-run Chrome Web Store download, e.g. offline or in CI.
const SKIP_REACT_DEVTOOLS = process.env.SKEIN_SKIP_REACT_DEVTOOLS === '1'

// Models live under userData. SKEIN_STT_MODEL remains a development override;
// SKEIN_STT_POC_DIR moves the first-launch migration source for tests.
const STT_MODEL_OVERRIDE = (process.env.SKEIN_STT_MODEL ?? '').trim()
const STT_POC_DIR = (process.env.SKEIN_STT_POC_DIR ?? '').trim()
const STT_PREWARM = process.env.SKEIN_STT_PREWARM === '1'
const STT_WORKER_PATH = path.join(APP_ROOT, 'electron', 'stt-worker.cjs')
const STT_PRELOAD_PATH = path.join(APP_ROOT, 'electron', 'stt-preload.cjs')

// Test-only isolation: keeps the user's real %APPDATA%\Skein untouched.
const USER_DATA_OVERRIDE = (process.env.SKEIN_USER_DATA ?? '').trim()
if (USER_DATA_OVERRIDE) {
  app.setPath('userData', path.resolve(USER_DATA_OVERRIDE))
}

let mainWindow = null
let server = null
let allowedOrigin = null
let quitting = false

let sttWorker = null
let sttWorkerSpawned = false
let sttQueue = []
let sttState = 'idle'
let sttModels = null

function focusMainWindow() {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function openExternal(url) {
  if (/^https?:/i.test(url)) {
    void shell.openExternal(url).catch((error) => {
      console.error('[skein] could not open external URL', error)
    })
  }
}

function sttModelInfo() {
  if (!sttModels) {
    return {
      available: false,
      modelPath: '',
      missing: MODEL_FILES,
      state: sttState,
      managed: true,
      override: false,
      install: 'idle',
      progress: null,
      error: null,
      archiveBytes: ARCHIVE_BYTES,
    }
  }
  return sttModels.status()
}

function sendSttEvent(message) {
  if (!mainWindow || mainWindow.isDestroyed()) return
  mainWindow.webContents.send('skein-stt:event', message)
}

function flushSttQueue() {
  sttWorkerSpawned = true
  const worker = sttWorker
  if (!worker) {
    sttQueue = []
    return
  }
  for (const message of sttQueue.splice(0)) {
    try {
      worker.postMessage(message)
    } catch (error) {
      console.error('[skein] could not send STT command', error)
    }
  }
}

function ensureSttWorker() {
  if (sttWorker) return sttWorker
  const worker = utilityProcess.fork(STT_WORKER_PATH, [], {
    serviceName: 'skein-stt',
    env: {
      ...process.env,
      SKEIN_STT_MODEL: sttModels?.getLoadDir() || STT_MODEL_OVERRIDE,
    },
  })
  sttWorker = worker
  sttWorkerSpawned = false
  sttState = 'starting'

  worker.on('spawn', flushSttQueue)
  worker.on('message', (message) => {
    if (!message || typeof message !== 'object') return
    if (message.type === 'worker-ready') flushSttQueue()
    if (message.type === 'state') sttState = message.state
    sendSttEvent(message)
  })
  worker.on('exit', (code) => {
    if (sttWorker === worker) {
      sttWorker = null
      sttWorkerSpawned = false
      sttQueue = []
      sttState = 'idle'
    }
    if (!quitting) {
      console.warn(`[skein] STT worker exited with code ${code}`)
      sendSttEvent({ type: 'state', state: 'idle', code: 'WORKER_EXIT', exitCode: code })
    }
  })
  worker.stderr?.on('data', (chunk) => {
    console.error(`[skein][stt] ${String(chunk).trimEnd()}`)
  })
  worker.stdout?.on('data', (chunk) => {
    console.log(`[skein][stt] ${String(chunk).trimEnd()}`)
  })
  return worker
}

function postSttCommand(message) {
  const worker = sttWorker
  if (!worker) return
  if (!sttWorkerSpawned) {
    sttQueue.push(message)
    return
  }
  try {
    worker.postMessage(message)
  } catch (error) {
    console.error('[skein] could not send STT command', error)
  }
}

function stopSttWorker() {
  const worker = sttWorker
  sttWorker = null
  sttWorkerSpawned = false
  sttQueue = []
  sttState = 'idle'
  if (!worker) return
  try {
    worker.kill()
  } catch (error) {
    console.error('[skein] could not stop STT worker', error)
  }
}

function installSttIpc() {
  ipcMain.handle('skein-stt:info', async (event) => {
    if (!isTrustedSender(event, mainWindow, allowedOrigin)) {
      return {
        available: false,
        modelPath: sttModels?.getLoadDir() || '',
        missing: MODEL_FILES,
        state: sttState,
      }
    }
    return sttModelInfo()
  })

  ipcMain.handle('skein-stt:model-status', async (event) => {
    if (!isTrustedSender(event, mainWindow, allowedOrigin)) {
      return { ok: false, code: 'DENIED', message: 'Untrusted renderer.' }
    }
    return sttModelInfo()
  })

  ipcMain.handle('skein-stt:model-download', async (event) => {
    if (!isTrustedSender(event, mainWindow, allowedOrigin)) {
      return { ok: false, code: 'DENIED', message: 'Untrusted renderer.' }
    }
    if (!sttModels) {
      return { ok: false, code: 'NOT_READY', message: 'The model manager is not ready.' }
    }
    return sttModels.download()
  })

  ipcMain.handle('skein-stt:model-cancel', async (event) => {
    if (!isTrustedSender(event, mainWindow, allowedOrigin)) {
      return { ok: false, code: 'DENIED', message: 'Untrusted renderer.' }
    }
    if (!sttModels) {
      return { ok: false, code: 'NOT_READY', message: 'The model manager is not ready.' }
    }
    return sttModels.cancel()
  })

  ipcMain.handle('skein-stt:model-delete', async (event) => {
    if (!isTrustedSender(event, mainWindow, allowedOrigin)) {
      return { ok: false, code: 'DENIED', message: 'Untrusted renderer.' }
    }
    if (!sttModels) {
      return { ok: false, code: 'NOT_READY', message: 'The model manager is not ready.' }
    }
    return sttModels.deleteModel()
  })

  ipcMain.handle('skein-stt:start', async (event, sessionId) => {
    if (!isTrustedSender(event, mainWindow, allowedOrigin)) {
      return { ok: false, code: 'DENIED', message: 'Untrusted renderer.' }
    }
    if (typeof sessionId !== 'string' || !sessionId) {
      return { ok: false, code: 'BAD_SESSION', message: 'Missing dictation session id.' }
    }
    const info = await sttModelInfo()
    if (!info.available) {
      const managed = info.managed !== false
      const message = managed
        ? 'The local speech model is not installed yet.'
        : `Speech model files are missing in ${info.modelPath}: ${(info.missing || []).join(', ')}`
      const error = {
        type: 'error',
        sessionId,
        code: 'MODEL_MISSING',
        message,
        modelPath: info.modelPath,
        missing: info.missing,
        requiresDownload: managed,
      }
      sendSttEvent(error)
      return { ok: false, ...error }
    }
    // Fork lazily: users who never dictate pay no 244 MB worker cost.
    ensureSttWorker()
    postSttCommand({ type: 'start', sessionId, sampleRate: 16000 })
    return { ok: true }
  })

  ipcMain.on('skein-stt:command', (event, message) => {
    if (!isTrustedSender(event, mainWindow, allowedOrigin)) return
    if (!message || typeof message !== 'object') return
    if (!['audio', 'stop', 'cancel'].includes(message.type)) return
    if (typeof message.sessionId !== 'string' || !message.sessionId) return
    if (message.type === 'audio') {
      const samples = message.samples
      if (!ArrayBuffer.isView(samples)) return
      if (samples.byteLength === 0 || samples.byteLength > 2 * 16000 * 4) return
    }
    postSttCommand(message)
  })
}

function installPermissionHandlers() {
  const appSession = session.defaultSession
  // `media` is the microphone. Allow it only for the app's own origin and only
  // from the main window. Clipboard write is kept so existing copy actions do
  // not regress under an explicit handler.
  const allowed = new Set(['media', 'clipboard-sanitized-write'])

  appSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const url = details?.requestingUrl || webContents?.getURL() || ''
    const ok =
      allowed.has(permission) &&
      isAllowedUrl(url, allowedOrigin) &&
      Boolean(mainWindow) &&
      webContents === mainWindow.webContents
    if (!ok) {
      console.warn(`[skein] denied permission "${permission}" from ${url || 'unknown origin'}`)
    }
    callback(ok)
  })

  appSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    const ok =
      allowed.has(permission) &&
      isAllowedUrl(requestingOrigin, allowedOrigin) &&
      (!webContents || webContents === mainWindow?.webContents)
    if (!ok && permission === 'media') {
      console.warn(`[skein] media permission check denied for ${requestingOrigin}`)
    }
    return ok
  })
}

// DevTools opens detached so the app window is not resized or reflowed, which
// also matches the SKEIN_DEVTOOLS=1 startup behaviour.
function toggleDevTools(contents) {
  if (contents.isDevToolsOpened()) {
    contents.closeDevTools()
    return
  }
  contents.openDevTools({ mode: 'detach' })
}

// Development-only React DevTools. It is a devDependency and is never required
// by packaged builds, so the import stays dynamic and the whole path is skipped
// when packaged. A failed download (offline, store refusal) is only a warning:
// the window still opens and F12 still works.
async function installReactDevtools() {
  if (app.isPackaged || SKIP_REACT_DEVTOOLS) return
  try {
    const mod = await import('electron-devtools-installer')
    // CJS interop: v4 is CommonJS, so the namespace may expose the API either
    // on the default export or as named bindings depending on the loader.
    const installer = mod.default ?? mod
    const installExtension = installer.installExtension ?? mod.installExtension
    const reference = installer.REACT_DEVELOPER_TOOLS ?? mod.REACT_DEVELOPER_TOOLS
    const extension = await installExtension(reference, {
      forceDownload: false,
      loadExtensionOptions: { allowFileAccess: true },
    })
    console.log(`[skein] loaded devtools extension ${extension?.name ?? reference.id}`)
  } catch (error) {
    // Already-installed extensions resolve successfully; anything else here is
    // non-fatal and must not block startup or show a dialog.
    const detail = error instanceof Error ? error.message : String(error)
    console.warn(`[skein] React DevTools not loaded: ${detail}`)
  }
}

function createWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 480,
    minHeight: 400,
    backgroundColor: '#0b1015',
    autoHideMenuBar: true,
    show: false,
    title: 'Skein',
    icon: path.join(APP_ROOT, 'electron', 'icon.ico'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: STT_PRELOAD_PATH,
    },
  })

  const contents = mainWindow.webContents
  let initialLoadFinished = false

  contents.setWindowOpenHandler(({ url: target }) => {
    openExternal(target)
    return { action: 'deny' }
  })

  const guard = (event, target) => guardNavigation(event, target, allowedOrigin, openExternal)
  contents.on('will-navigate', guard)
  contents.on('will-redirect', guard)

  // F12 (and Cmd+Alt+I on macOS, where F12 may be a media key) toggles the
  // detached DevTools. Deliberately not gated on app.isPackaged, so packaged
  // builds can open DevTools too. DevTools itself owns focus while it is open;
  // this shortcut applies when the app window has focus.
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return
    const isF12 = input.key === 'F12' || input.code === 'F12'
    const isMacToggle =
      process.platform === 'darwin' &&
      input.meta &&
      input.alt &&
      input.key?.toLowerCase() === 'i'
    if (!isF12 && !isMacToggle) return
    event.preventDefault()
    toggleDevTools(contents)
  })

  contents.on('did-finish-load', () => {
    initialLoadFinished = true
  })

  contents.on('did-fail-load', (_event, code, description, failedUrl, isMainFrame) => {
    // -3 is ERR_ABORTED and happens during normal navigation.
    if (!isMainFrame || code === -3) return
    console.error(`[skein] failed to load ${failedUrl}: ${code} ${description}`)
    if (!initialLoadFinished) {
      dialog.showErrorBox(
        'Skein could not load the app',
        `${failedUrl}\n${description} (${code})`,
      )
      app.quit()
    }
  })

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return
    mainWindow.show()
    if (OPEN_DEVTOOLS) mainWindow.webContents.openDevTools({ mode: 'detach' })
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  void mainWindow.loadURL(url)
}

async function start() {
  Menu.setApplicationMenu(null)

  // Kick off the extension load while the server boots, then wait before the
  // window is created so the first F12 already has the React tab available.
  const reactDevtoolsReady = installReactDevtools()

  let target = DEV_URL
  if (DEV_URL) {
    try {
      allowedOrigin = new URL(DEV_URL).origin
    } catch {
      throw new Error(`SKEIN_DEV_URL is not a valid URL: ${DEV_URL}`)
    }
  } else {
    server = await startDesktopServer({ create: createSkeinServer, options: { staticDir: DIST_DIR } })
    target = server.url
    allowedOrigin = new URL(target).origin
    console.log(`[skein] electron server ${target}`)
  }

  installSttIpc()
  sttModels = createSttModelManager({
    overridePath: STT_MODEL_OVERRIDE,
    pocDir: STT_POC_DIR,
    onEvent: sendSttEvent,
    workerState: () => sttState,
  })
  // Local first-launch migration only; no model load and no network here.
  sttModels.start()
  installPermissionHandlers()
  await reactDevtoolsReady
  createWindow(target)
  if (STT_PREWARM) {
    // Opt-in only: SKEIN_STT_PREWARM=1 pays the cold load at startup instead of
    // on the first press. Off by default so non-dictation users keep the fast
    // window. Wait for a first-launch migration before loading.
    void sttModels
      .status()
      .then((status) => {
        if (!status.available) return
        ensureSttWorker()
        postSttCommand({ type: 'preload' })
      })
      .catch((error) => console.warn('[skein] STT prewarm skipped', error))
  }
}

function startFailed(error) {
  const message = error instanceof Error ? error.message : String(error)
  console.error('[skein] startup failed', error)
  dialog.showErrorBox('Skein could not start', message)
  app.quit()
}

function beforeQuit(event) {
  if (quitting) return
  quitting = true

  sttModels?.dispose()
  stopSttWorker()

  if (!server) return

  // Hold the quit until the registry has disposed (killing claude children)
  // and the HTTP server is closed.
  event.preventDefault()
  const current = server
  server = null
  const forceQuit = setTimeout(() => {
    console.error('[skein] shutdown timed out; forcing exit')
    app.exit(0)
  }, 8000)
  forceQuit.unref?.()

  void current
    .close()
    .catch((error) => console.error('[skein] server close failed', error))
    .finally(() => {
      clearTimeout(forceQuit)
      app.quit()
    })
}

const gotLock = app.requestSingleInstanceLock()

if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', focusMainWindow)
  app.on('before-quit', beforeQuit)
  app.on('window-all-closed', () => app.quit())

  app.whenReady().then(start).catch(startFailed)
}
