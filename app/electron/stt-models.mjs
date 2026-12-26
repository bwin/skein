// Local STT model manager.
//
// Owns the only trusted model location:
//
//   <userData>/models/stt/kroko-en-128/
//     encoder.onnx  decoder.onnx  joiner.onnx  tokens.txt  model.json
//
// The model is never bundled in app.asar and never loaded from an arbitrary
// path. SKEIN_STT_MODEL remains a development override (fixture tests), and a
// first launch migrates the existing PoC copy from %TEMP% atomically, so
// that an existing copy is not downloaded again.
//
// Downloads stream to a `.part` file with a Range resume, hash while writing,
// verify the pinned SHA-256, then extract with the platform `tar`. Windows 10's
// bsdtar is not built with bzip2, so a pure-JS bzip2 fallback (`unbzip2-stream`)
// decompresses to a temporary `.tar` and the same platform tar extracts it.
// Nothing here talks to a speech service; only the pinned model archive is
// fetched, and only when the model is missing.
import { app, net } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const require = createRequire(import.meta.url)

export const MODEL_ID = 'kroko-en-128'
export const MODEL_VERSION = '2025-08-06'
export const MODEL_RUNTIME = 'sherpa-onnx-node@2.0.3'
export const MODEL_FILES = ['encoder.onnx', 'decoder.onnx', 'joiner.onnx', 'tokens.txt']

// Pinned release. Both the archive and every extracted file are pinned; a
// download is rejected before extraction if either does not match.
export const ARCHIVE_URL =
  'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/' +
  'sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06.tar.bz2'
export const ARCHIVE_BYTES = 57_267_600
export const ARCHIVE_SHA256 =
  'c8676e5ff9ac2a85296e53ee0fd4d5fb1db6770e7a7647166eeafe349ade6834'

// Test-only: serve the exact pinned archive from a local range-capable server.
// The SHA-256 and byte count above are still mandatory, and only loopback URLs
// are accepted, so this cannot turn into an arbitrary-download switch.
function pinnedArchiveUrl() {
  const override = (process.env.SKEIN_STT_ARCHIVE_URL ?? '').trim()
  if (!override) return ARCHIVE_URL
  try {
    const parsed = new URL(override)
    const loopback =
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '[::1]'
    if (loopback && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) {
      return override
    }
  } catch {
    // fall through to the pinned URL
  }
  return ARCHIVE_URL
}

export const MODEL_FILE_SPECS = [
  {
    name: 'encoder.onnx',
    bytes: 70_092_599,
    sha256: 'd4881c57449d581e0770fd53fa66c2fdc6cd167d92ece7c715e603defc96d9d4',
  },
  {
    name: 'decoder.onnx',
    bytes: 617_488,
    sha256: '455ba38466fce8d5a57e7db68a323b684079ca4d9e1dd93a740d9b2429aae3b1',
  },
  {
    name: 'joiner.onnx',
    bytes: 336_817,
    sha256: 'd406f616736350e2a7df3e39398b78eb2fc1a2ca6973a19d3853fa3227e25b52',
  },
  {
    name: 'tokens.txt',
    bytes: 6_310,
    sha256: '396dbeb5f4858875690716084f54e90d339679d0ba3e6b5b584f3d7589254d2d',
  },
]

export const MODEL_LICENSE = {
  name: 'CC-BY-SA-4.0',
  url: 'https://huggingface.co/Banafo/Kroko-ASR',
  attribution: 'Speech recognition by Kroko.ai',
}

export const MODEL_INSTALLED_BYTES = MODEL_FILE_SPECS.reduce(
  (total, file) => total + file.bytes,
  0,
)

const DEFAULT_POC_DIR = path.join(
  os.tmpdir(),
  'skein-stt-poc',
  'models',
  'sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06',
)

const ACTIVE_PHASES = new Set([
  'migrating',
  'downloading',
  'verifying',
  'extracting',
  'installing',
])

const PROGRESS_INTERVAL_MS = 200

function nowIso() {
  return new Date().toISOString()
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

function isAbort(error, signal) {
  return Boolean(
    signal?.aborted ||
      error?.name === 'AbortError' ||
      error?.code === 'ABORT_ERR',
  )
}

async function fileSize(file) {
  try {
    const stat = await fsp.stat(file)
    return stat.isFile() ? stat.size : null
  } catch {
    return null
  }
}

async function hashFile(file, onBytes) {
  const hash = crypto.createHash('sha256')
  let bytes = 0
  for await (const chunk of fs.createReadStream(file)) {
    hash.update(chunk)
    bytes += chunk.length
    if (onBytes) onBytes(chunk.length)
  }
  return { bytes, sha256: hash.digest('hex') }
}

/** Seed a running SHA-256 with the bytes already on disk (resume). */
async function seedHash(file) {
  const hash = crypto.createHash('sha256')
  let bytes = 0
  for await (const chunk of fs.createReadStream(file)) {
    hash.update(chunk)
    bytes += chunk.length
  }
  return { hash, bytes }
}

async function copyFileHashed(source, target, onBytes) {
  const hash = crypto.createHash('sha256')
  let bytes = 0
  const tap = new Transform({
    transform(chunk, _encoding, callback) {
      hash.update(chunk)
      bytes += chunk.length
      if (onBytes) onBytes(chunk.length)
      callback(null, chunk)
    },
  })
  await pipeline(fs.createReadStream(source), tap, fs.createWriteStream(target))
  return { bytes, sha256: hash.digest('hex') }
}

async function removeDir(dir) {
  await fsp.rm(dir, { recursive: true, force: true, maxRetries: 3 })
}

async function pathExists(target) {
  try {
    await fsp.access(target)
    return true
  } catch {
    return false
  }
}

async function findModelRoot(root) {
  const queue = [root]
  let visited = 0
  while (queue.length > 0 && visited < 200) {
    const dir = queue.shift()
    visited += 1
    let entries
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    const names = new Set(entries.filter((entry) => entry.isFile()).map((entry) => entry.name))
    if (MODEL_FILES.every((name) => names.has(name))) return dir
    for (const entry of entries) {
      if (entry.isDirectory()) queue.push(path.join(dir, entry.name))
    }
  }
  return null
}

function runTar(args, { signal, onChild } = {}) {
  return new Promise((resolve, reject) => {
    let child
    try {
      child = spawn('tar', args, { windowsHide: true })
    } catch (error) {
      reject(error)
      return
    }
    if (onChild) onChild(child)
    let stderr = ''
    let settled = false
    const finish = (error) => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', onAbort)
      if (onChild) onChild(null)
      if (error) reject(error)
      else resolve()
    }
    const onAbort = () => {
      try {
        child.kill('SIGTERM')
      } catch {
        // already gone
      }
      finish(new Error('Cancelled.'))
    }
    child.stderr?.on('data', (chunk) => {
      stderr = (stderr + String(chunk)).slice(-4000)
    })
    child.on('error', (error) => {
      finish(new Error(`Could not run tar: ${errorMessage(error)}`))
    })
    child.on('close', (code) => {
      if (code === 0) finish(null)
      else finish(new Error(`tar exited with ${code}: ${stderr.trim() || 'no output'}`))
    })
    if (signal?.aborted) onAbort()
    else signal?.addEventListener('abort', onAbort, { once: true })
  })
}

async function bunzip2ToTar(archive, target, signal) {
  let unbzip2
  try {
    unbzip2 = require('unbzip2-stream')
  } catch {
    throw new Error(
      'bzip2 extraction is unavailable: the platform tar cannot open .bz2 and the bundled fallback is missing.',
    )
  }
  await pipeline(
    fs.createReadStream(archive),
    unbzip2(),
    fs.createWriteStream(target),
    { signal },
  )
}

async function extractArchive(archive, destination, signal, onChild, log) {
  await fsp.mkdir(destination, { recursive: true })
  try {
    await runTar(['-xjf', archive, '-C', destination], { signal, onChild })
    return
  } catch (first) {
    if (isAbort(first, signal)) throw first
    log(`[stt] tar -j failed (${errorMessage(first)}); trying local bzip2 fallback`)
  }
  const tarPath = `${archive}.tar`
  try {
    await bunzip2ToTar(archive, tarPath, signal)
    await runTar(['-xf', tarPath, '-C', destination], { signal, onChild })
  } finally {
    await fsp.rm(tarPath, { force: true }).catch(() => {})
  }
}

function manifestFor(source, archive) {
  return {
    id: MODEL_ID,
    version: MODEL_VERSION,
    runtime: MODEL_RUNTIME,
    source,
    installedAt: nowIso(),
    archive: archive ?? null,
    files: MODEL_FILE_SPECS.map((file) => ({ ...file })),
    license: { ...MODEL_LICENSE },
  }
}

function validManifest(manifest) {
  return Boolean(
    manifest &&
      manifest.id === MODEL_ID &&
      manifest.version === MODEL_VERSION &&
      Array.isArray(manifest.files) &&
      MODEL_FILE_SPECS.every((spec) =>
        manifest.files.some(
          (file) =>
            file &&
            file.name === spec.name &&
            file.bytes === spec.bytes &&
            typeof file.sha256 === 'string' &&
            file.sha256.toLowerCase() === spec.sha256,
        ),
      ),
  )
}

/**
 * @param {{
 *   overridePath?: string,
 *   pocDir?: string,
 *   onEvent?: (message: object) => void,
 *   workerState?: () => string,
 *   logger?: Pick<Console, 'log' | 'warn' | 'error'>,
 * }} options
 */
export function createSttModelManager({
  overridePath = '',
  pocDir = '',
  onEvent = () => {},
  workerState = () => 'idle',
  logger = console,
} = {}) {
  let rootDir = ''
  let modelDir = ''
  let stagingDir = ''
  let extractDir = ''
  let partFile = ''
  let loadDir = ''
  const sourcePocDir = (pocDir || DEFAULT_POC_DIR).trim()

  const state = {
    install: 'idle',
    progress: null,
    error: null,
  }

  let task = null
  let startupTask = null
  let abortController = null
  let tarChild = null
  let started = false
  let disposed = false
  let lastManifest = null

  function log(...args) {
    logger.log(...args)
  }

  function initPaths() {
    if (rootDir) return
    rootDir = path.join(app.getPath('userData'), 'models', 'stt')
    modelDir = path.join(rootDir, MODEL_ID)
    stagingDir = path.join(rootDir, `.${MODEL_ID}.staging-${process.pid}`)
    extractDir = path.join(rootDir, `.${MODEL_ID}.extract-${process.pid}`)
    partFile = path.join(rootDir, `${MODEL_ID}.tar.bz2.part`)
    loadDir = (overridePath || modelDir).trim()
  }

  function emit(extra = {}) {
    if (disposed) return
    const progress = state.progress
    try {
      onEvent({
        type: 'model-progress',
        phase: state.install,
        receivedBytes: progress?.receivedBytes ?? 0,
        totalBytes: progress?.totalBytes ?? ARCHIVE_BYTES,
        percent: progress?.percent ?? null,
        bytesPerSecond: progress?.bytesPerSecond ?? null,
        resumed: progress?.resumed ?? false,
        message: state.error?.message ?? extra.message,
        error: state.error ?? undefined,
        ...extra,
      })
    } catch (error) {
      logger.warn('[stt] model progress listener failed', error)
    }
  }

  function setProgress(next) {
    state.progress = next
  }

  function setPhase(phase) {
    state.install = phase
    if (phase !== 'error') state.error = null
  }

  async function inspectDir(dir, { requireManifest }) {
    const missing = []
    let bytes = 0
    for (const spec of MODEL_FILE_SPECS) {
      const size = await fileSize(path.join(dir, spec.name))
      if (size === null || size !== spec.bytes) {
        missing.push(spec.name)
      } else {
        bytes += size
      }
    }
    if (missing.length > 0) return { ok: false, missing, bytes }
    if (requireManifest) {
      try {
        const manifest = JSON.parse(await fsp.readFile(path.join(dir, 'model.json'), 'utf8'))
        if (!validManifest(manifest)) {
          return { ok: false, missing: ['model.json'], bytes, manifestError: 'invalid manifest' }
        }
        lastManifest = manifest
      } catch {
        return { ok: false, missing: ['model.json'], bytes, manifestError: 'missing manifest' }
      }
    }
    return { ok: true, missing: [], bytes, manifest: lastManifest }
  }

  async function inspectInstalled() {
    initPaths()
    if (overridePath) return inspectDir(loadDir, { requireManifest: false })
    return inspectDir(modelDir, { requireManifest: true })
  }

  async function pocReady() {
    if (!sourcePocDir) return false
    const result = await inspectDir(sourcePocDir, { requireManifest: false })
    return result.ok
  }

  async function writeManifest(dir, source, archive) {
    const manifest = manifestFor(source, archive)
    await fsp.writeFile(path.join(dir, 'model.json'), `${JSON.stringify(manifest, null, 2)}\n`)
    lastManifest = manifest
  }

  async function commitStaging(staging) {
    await removeDir(modelDir)
    await fsp.rename(staging, modelDir)
  }

  async function migrate() {
    if (disposed) return
    setPhase('migrating')
    setProgress({
      phase: 'migrating',
      receivedBytes: 0,
      totalBytes: MODEL_INSTALLED_BYTES,
      percent: 0,
      bytesPerSecond: null,
      resumed: true,
    })
    emit({ message: 'Copying the existing local model…' })
    await removeDir(stagingDir)
    await fsp.mkdir(stagingDir, { recursive: true })

    let copied = 0
    let lastEmit = 0
    const startedAt = Date.now()
    try {
      for (const spec of MODEL_FILE_SPECS) {
        const source = path.join(sourcePocDir, spec.name)
        const target = path.join(stagingDir, spec.name)
        const result = await copyFileHashed(source, target, (bytes) => {
          copied += bytes
          const now = Date.now()
          if (now - lastEmit < PROGRESS_INTERVAL_MS) return
          lastEmit = now
          const elapsed = Math.max(1, now - startedAt)
          setProgress({
            phase: 'migrating',
            receivedBytes: copied,
            totalBytes: MODEL_INSTALLED_BYTES,
            percent: Math.min(100, Math.round((copied / MODEL_INSTALLED_BYTES) * 100)),
            bytesPerSecond: Math.round((copied / elapsed) * 1000),
            resumed: true,
          })
          emit()
        })
        if (result.bytes !== spec.bytes || result.sha256.toLowerCase() !== spec.sha256) {
          throw new Error(`local copy of ${spec.name} did not match the pinned model`)
        }
      }
      await writeManifest(stagingDir, 'poc-migration', null)
      await commitStaging(stagingDir)
      setPhase('ready')
      setProgress({
        phase: 'ready',
        receivedBytes: MODEL_INSTALLED_BYTES,
        totalBytes: MODEL_INSTALLED_BYTES,
        percent: 100,
        bytesPerSecond: null,
        resumed: true,
      })
      emit({ message: 'Local model ready.' })
      log(`[stt] migrated PoC model into ${modelDir}`)
    } catch (error) {
      await removeDir(stagingDir)
      setPhase('idle')
      setProgress(null)
      // A corrupt PoC is not fatal: the first-use panel offers a download.
      log(`[stt] PoC migration skipped: ${errorMessage(error)}`)
      emit({ message: 'The existing model copy could not be used; download is available.' })
    }
  }

  function pocLooksPresent() {
    if (!sourcePocDir) return false
    try {
      return MODEL_FILE_SPECS.every((spec) =>
        fs.existsSync(path.join(sourcePocDir, spec.name)),
      )
    } catch {
      return false
    }
  }

  function start() {
    initPaths()
    if (started || disposed) return
    started = true
    if (overridePath) return
    // Claim the first-use state synchronously so a click cannot race the
    // asynchronous migration into starting a download at the same time.
    if (
      !fs.existsSync(path.join(modelDir, 'model.json')) &&
      pocLooksPresent()
    ) {
      setPhase('migrating')
      setProgress({
        phase: 'migrating',
        receivedBytes: 0,
        totalBytes: MODEL_INSTALLED_BYTES,
        percent: 0,
        bytesPerSecond: null,
        resumed: true,
      })
      emit({ message: 'Preparing the existing local model…' })
    }
    startupTask = (async () => {
      await cleanupLeftovers()
      const installed = await inspectInstalled()
      if (installed.ok) {
        setPhase('ready')
        return
      }
      if (state.install === 'error') return
      if (await pocReady()) {
        await migrate()
      } else if (state.install === 'migrating') {
        setPhase('idle')
        setProgress(null)
        emit({ message: 'Download the local model to enable dictation.' })
      }
    })()
    startupTask.catch((error) => {
      log(`[stt] model check failed: ${errorMessage(error)}`)
    })
  }

  async function cleanupLeftovers() {
    try {
      const entries = await fsp.readdir(rootDir, { withFileTypes: true })
      for (const entry of entries) {
        const name = entry.name
        const stale =
          entry.isDirectory() &&
          (name.startsWith(`.${MODEL_ID}.staging-`) ||
            name.startsWith(`.${MODEL_ID}.extract-`))
        if (stale) {
          await removeDir(path.join(rootDir, name)).catch(() => {})
        }
      }
    } catch {
      // No models directory yet.
    }
    await fsp.rm(`${partFile}.tar`, { force: true }).catch(() => {})
  }

  async function status() {
    initPaths()
    start()
    const installed = await inspectInstalled()
    if (!installed.ok && state.install === 'ready') setPhase('idle')
    const missing = installed.ok ? [] : installed.missing
    const install = installed.ok
      ? 'ready'
      : state.install === 'ready'
        ? 'idle'
        : state.install
    return {
      available: installed.ok,
      modelPath: loadDir,
      missing,
      state: workerState(),
      managed: !overridePath,
      override: Boolean(overridePath),
      modelId: MODEL_ID,
      modelVersion: MODEL_VERSION,
      runtime: MODEL_RUNTIME,
      installedBytes: installed.bytes || 0,
      expectedBytes: MODEL_INSTALLED_BYTES,
      archiveBytes: ARCHIVE_BYTES,
      license: { ...MODEL_LICENSE },
      install,
      progress: state.progress,
      error: state.error,
    }
  }

  async function writeResponse(stream, existingBytes, signal, hash) {
    let written = existingBytes
    let lastEmit = 0
    let windowBytes = existingBytes
    let windowAt = Date.now()
    setProgress({
      phase: 'downloading',
      receivedBytes: existingBytes,
      totalBytes: ARCHIVE_BYTES,
      percent: Math.min(100, Math.round((existingBytes / ARCHIVE_BYTES) * 100)),
      bytesPerSecond: null,
      resumed: existingBytes > 0,
    })
    emit()

    const tap = new Transform({
      transform(chunk, _encoding, callback) {
        hash.update(chunk)
        written += chunk.length
        const now = Date.now()
        if (now - lastEmit >= PROGRESS_INTERVAL_MS) {
          lastEmit = now
          const elapsed = Math.max(1, now - windowAt)
          const rate = Math.round(((written - windowBytes) / elapsed) * 1000)
          windowBytes = written
          windowAt = now
          setProgress({
            phase: 'downloading',
            receivedBytes: written,
            totalBytes: ARCHIVE_BYTES,
            percent: Math.min(100, Math.round((written / ARCHIVE_BYTES) * 100)),
            bytesPerSecond: rate,
            resumed: existingBytes > 0,
          })
          emit()
        }
        callback(null, chunk)
      },
    })

    await pipeline(
      Readable.fromWeb(stream),
      tap,
      fs.createWriteStream(partFile, { flags: existingBytes > 0 ? 'a' : 'w' }),
      { signal },
    )
    return { written, hash: hash.digest('hex') }
  }

  async function downloadArchive(signal) {
    const downloadUrl = pinnedArchiveUrl()
    await fsp.mkdir(rootDir, { recursive: true })
    let existing = (await fileSize(partFile)) ?? 0
    if (existing > ARCHIVE_BYTES) {
      await fsp.rm(partFile, { force: true })
      existing = 0
    }

    let seeded = crypto.createHash('sha256')
    if (existing > 0) {
      const seed = await seedHash(partFile)
      existing = seed.bytes
      seeded = seed.hash
    }

    let attempt = 0
    let digest = null
    for (;;) {
      attempt += 1
      if (signal.aborted) throw Object.assign(new Error('Cancelled.'), { name: 'AbortError' })
      setPhase('downloading')
      const headers = {}
      if (existing > 0) headers.Range = `bytes=${existing}-`
      emit({ message: existing > 0 ? 'Resuming the model download…' : 'Downloading the local model…' })

      let response
      try {
        response = await net.fetch(downloadUrl, { headers, signal })
      } catch (error) {
        if (signal.aborted) throw Object.assign(new Error('Cancelled.'), { name: 'AbortError' })
        throw new Error(`Could not reach the model host: ${errorMessage(error)}`)
      }

      if (response.status === 416 && existing > 0) {
        await response.body?.cancel().catch(() => {})
        if (existing === ARCHIVE_BYTES) break
        await fsp.rm(partFile, { force: true })
        existing = 0
        seeded = crypto.createHash('sha256')
        continue
      }
      if (existing > 0 && response.status !== 206) {
        // The host ignored Range. Restart cleanly rather than appending twice.
        await response.body?.cancel().catch(() => {})
        await fsp.rm(partFile, { force: true })
        existing = 0
        seeded = crypto.createHash('sha256')
        if (attempt > 3) throw new Error('The model host rejected a ranged download.')
        continue
      }
      if (!response.ok || !response.body) {
        await response.body?.cancel().catch(() => {})
        throw new Error(`Model download failed with HTTP ${response.status}.`)
      }

      if (existing > 0) {
        const match = /bytes\s+\d+-\d+\/(\d+)/i.exec(
          response.headers.get('content-range') || '',
        )
        if (match && Number(match[1]) !== ARCHIVE_BYTES) {
          await response.body.cancel().catch(() => {})
          await fsp.rm(partFile, { force: true })
          throw new Error(
            `The model host returned ${match[1]} bytes, expected ${ARCHIVE_BYTES}.`,
          )
        }
      } else {
        const length = Number(response.headers.get('content-length') || 0)
        if (length > 0 && length !== ARCHIVE_BYTES) {
          await response.body.cancel().catch(() => {})
          throw new Error(
            `The model host returned ${length} bytes, expected ${ARCHIVE_BYTES}.`,
          )
        }
      }

      const result = await writeResponse(response.body, existing, signal, seeded)
      if (result.written !== ARCHIVE_BYTES) {
        throw new Error(
          `The model archive is ${result.written} bytes, expected ${ARCHIVE_BYTES}.`,
        )
      }
      digest = result.hash
      break
    }

    if (!digest) {
      const whole = await hashFile(partFile)
      digest = whole.sha256
      if (whole.bytes !== ARCHIVE_BYTES) {
        throw new Error(
          `The model archive is ${whole.bytes} bytes, expected ${ARCHIVE_BYTES}.`,
        )
      }
    }
    if (digest.toLowerCase() !== ARCHIVE_SHA256) {
      throw Object.assign(
        new Error(
          `The model archive failed its SHA-256 check (got ${digest.slice(0, 12)}…).`,
        ),
        { code: 'HASH_MISMATCH' },
      )
    }
    return { bytes: ARCHIVE_BYTES, sha256: ARCHIVE_SHA256 }
  }

  async function installFromArchive(signal) {
    const downloadUrl = pinnedArchiveUrl()
    setPhase('verifying')
    setProgress({
      phase: 'verifying',
      receivedBytes: ARCHIVE_BYTES,
      totalBytes: ARCHIVE_BYTES,
      percent: 100,
      bytesPerSecond: null,
      resumed: false,
    })
    emit({ message: 'Verifying the model archive…' })

    setPhase('extracting')
    setProgress({
      phase: 'extracting',
      receivedBytes: ARCHIVE_BYTES,
      totalBytes: ARCHIVE_BYTES,
      percent: null,
      bytesPerSecond: null,
      resumed: false,
    })
    emit({ message: 'Extracting the model…' })
    await removeDir(extractDir)
    await extractArchive(partFile, extractDir, signal, (child) => {
      tarChild = child
    }, log)

    const found = await findModelRoot(extractDir)
    if (!found) throw new Error('The model archive did not contain the four model files.')

    setPhase('installing')
    setProgress({
      phase: 'installing',
      receivedBytes: MODEL_INSTALLED_BYTES,
      totalBytes: MODEL_INSTALLED_BYTES,
      percent: null,
      bytesPerSecond: null,
      resumed: false,
    })
    emit({ message: 'Installing the model…' })
    await removeDir(stagingDir)
    await fsp.mkdir(stagingDir, { recursive: true })
    for (const spec of MODEL_FILE_SPECS) {
      const source = path.join(found, spec.name)
      const target = path.join(stagingDir, spec.name)
      const result = await copyFileHashed(source, target)
      if (result.bytes !== spec.bytes || result.sha256.toLowerCase() !== spec.sha256) {
        throw Object.assign(new Error(`${spec.name} failed its SHA-256 check.`), {
          code: 'HASH_MISMATCH',
        })
      }
    }
    await writeManifest(stagingDir, 'download', {
      url: downloadUrl,
      bytes: ARCHIVE_BYTES,
      sha256: ARCHIVE_SHA256,
    })
    await commitStaging(stagingDir)
    lastManifest = null
  }

  async function runDownload(signal) {
    try {
      await downloadArchive(signal)
      try {
        await installFromArchive(signal)
      } catch (error) {
        if (!isAbort(error, signal) && error?.code !== 'HASH_MISMATCH') {
          error.code = 'EXTRACT_FAILED'
        }
        throw error
      }
      await fsp.rm(partFile, { force: true }).catch(() => {})
      setPhase('ready')
      setProgress({
        phase: 'ready',
        receivedBytes: ARCHIVE_BYTES,
        totalBytes: ARCHIVE_BYTES,
        percent: 100,
        bytesPerSecond: null,
        resumed: false,
      })
      emit({ message: 'Local model ready.' })
      log(`[stt] installed model into ${modelDir}`)
    } catch (error) {
      await removeDir(stagingDir).catch(() => {})
      await removeDir(extractDir).catch(() => {})
      if (isAbort(error, signal)) {
        setPhase('idle')
        setProgress(null)
        emit({ message: 'Download cancelled.' })
        return
      }
      const code = error?.code || 'DOWNLOAD_FAILED'
      // A corrupt or unextractable archive is not resumable. Network errors
      // keep the `.part` so Download can resume it.
      const keepPart = !['HASH_MISMATCH', 'EXTRACT_FAILED', 'INSTALL_FAILED'].includes(code)
      if (!keepPart) await fsp.rm(partFile, { force: true }).catch(() => {})
      state.install = 'error'
      state.error = {
        code,
        message: errorMessage(error),
      }
      setProgress(null)
      emit({ message: state.error.message })
      logger.warn(`[stt] model install failed: ${errorMessage(error)}`)
    } finally {
      tarChild = null
      abortController = null
    }
  }

  async function download() {
    initPaths()
    if (overridePath) {
      return {
        ok: false,
        code: 'OVERRIDE',
        message: 'SKEIN_STT_MODEL is set; the managed downloader is disabled.',
      }
    }
    if (disposed) {
      return { ok: false, code: 'DISPOSED', message: 'The app is closing.' }
    }
    start()
    // Let a first-launch migration finish (or fail) before starting a download.
    if (startupTask) await startupTask.catch(() => {})
    if (disposed) {
      return { ok: false, code: 'DISPOSED', message: 'The app is closing.' }
    }
    if (task) {
      return { ok: false, code: 'BUSY', message: 'A model install is already running.' }
    }
    if (ACTIVE_PHASES.has(state.install)) {
      return {
        ok: false,
        code: 'BUSY',
        message: 'A model install is already running.',
      }
    }
    const installed = await inspectInstalled()
    if (installed.ok) {
      setPhase('ready')
      setProgress({
        phase: 'ready',
        receivedBytes: MODEL_INSTALLED_BYTES,
        totalBytes: MODEL_INSTALLED_BYTES,
        percent: 100,
        bytesPerSecond: null,
        resumed: false,
      })
      emit({ message: 'Local model already installed.' })
      return { ok: true, alreadyInstalled: true }
    }
    abortController = new AbortController()
    state.error = null
    setPhase('downloading')
    setProgress({
      phase: 'downloading',
      receivedBytes: 0,
      totalBytes: ARCHIVE_BYTES,
      percent: 0,
      bytesPerSecond: null,
      resumed: false,
    })
    emit({ message: 'Starting the model download…' })
    task = runDownload(abortController.signal).finally(() => {
      task = null
    })
    return { ok: true, started: true }
  }

  async function cancel() {
    if (!task) {
      return { ok: false, code: 'NOT_RUNNING', message: 'No model install is running.' }
    }
    abortController?.abort()
    if (tarChild) {
      try {
        tarChild.kill('SIGTERM')
      } catch {
        // already gone
      }
    }
    return { ok: true }
  }

  async function deleteModel() {
    if (overridePath) {
      return {
        ok: false,
        code: 'OVERRIDE',
        message: 'SKEIN_STT_MODEL is set; delete the model at that path instead.',
      }
    }
    initPaths()
    start()
    if (startupTask) await startupTask.catch(() => {})
    if (task) {
      abortController?.abort()
      if (tarChild) {
        try {
          tarChild.kill('SIGTERM')
        } catch {
          // already gone
        }
      }
      await task.catch(() => {})
    }
    await removeDir(modelDir)
    await removeDir(stagingDir)
    await removeDir(extractDir)
    await fsp.rm(partFile, { force: true }).catch(() => {})
    await fsp.rm(`${partFile}.tar`, { force: true }).catch(() => {})
    lastManifest = null
    setPhase('idle')
    setProgress(null)
    emit({ message: 'Local model deleted.' })
    return { ok: true }
  }

  function dispose() {
    disposed = true
    abortController?.abort()
    if (tarChild) {
      try {
        tarChild.kill('SIGTERM')
      } catch {
        // already gone
      }
    }
  }

  return {
    start,
    status,
    download,
    cancel,
    deleteModel,
    dispose,
    getLoadDir: () => {
      initPaths()
      return loadDir
    },
    getModelDir: () => {
      initPaths()
      return modelDir
    },
    getOverridePath: () => overridePath,
    constants: {
      modelId: MODEL_ID,
      version: MODEL_VERSION,
      files: MODEL_FILES,
      archiveBytes: ARCHIVE_BYTES,
      archiveSha256: ARCHIVE_SHA256,
      installedBytes: MODEL_INSTALLED_BYTES,
      license: MODEL_LICENSE,
    },
  }
}
