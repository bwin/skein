// The local speech model manager (stt-models.mjs) without Electron and without
// the network. The module imports `app` and `net` from 'electron'; a module hook
// answers that one specifier with a stand-in whose `app.getPath` is a temporary
// folder and whose `net.fetch` is the test's fake. Nothing else is replaced.
// The pinned archive (57,267,600 bytes) cannot be produced, so a successful
// extract and install is out of reach; everything before it is tested here.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import { registerHooks } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const STAND_IN = 'skein-test:electron-stand-in'
const fake = { userData: '', fetch: null, calls: [] }
globalThis.skeinSttFake = fake
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'electron') return { url: STAND_IN, shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url !== STAND_IN) return next(url, context)
    const source = [
      'const fake = globalThis.skeinSttFake',
      'export const app = { getPath: () => fake.userData }',
      'export const net = { fetch: (url, init) => { fake.calls.push({ url, init }); return fake.fetch(url, init) } }',
    ].join('\n')
    return { format: 'module', source, shortCircuit: true }
  },
})
delete process.env.SKEIN_STT_ARCHIVE_URL
const stt = await import('./stt-models.mjs')

const PINNED_URL =
  'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/' +
  'sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06.tar.bz2'
const ARCHIVE_BYTES = 57_267_600
const INSTALLED_BYTES = 71_053_214
const CHUNK = 1 << 20
const LIMIT = { timeout: 60_000 }
const quiet = { log() {}, warn() {}, error() {} }

function eventLog() {
  const events = []
  const waiters = []
  return {
    events,
    onEvent(message) {
      events.push(message)
      for (const waiter of [...waiters]) {
        if (!waiter.match(message)) continue
        waiters.splice(waiters.indexOf(waiter), 1)
        waiter.resolve(message)
      }
    },
    until(match) {
      const seen = events.find(match)
      if (seen) return Promise.resolve(seen)
      return new Promise((resolve) => waiters.push({ match, resolve }))
    },
  }
}

/** A manager on a fresh temporary userData folder; a missing PoC folder by default. */
async function openManager(t, { overridePath = '' } = {}) {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'skein-stt-models-'))
  fake.userData = path.join(root, 'userData')
  fake.calls = []
  fake.fetch = () => Promise.reject(new Error('no download in this test'))
  const log = eventLog()
  const manager = stt.createSttModelManager({
    overridePath,
    pocDir: path.join(root, 'poc'),
    onEvent: log.onEvent,
    logger: quiet,
  })
  t.after(async () => {
    await manager.deleteModel()
    manager.dispose()
    await fsp.rm(root, { recursive: true, force: true, maxRetries: 3 })
  })
  const rootDir = path.join(fake.userData, 'models', 'stt')
  return { root, rootDir, modelDir: path.join(rootDir, 'kroko-en-128'), manager, ...log }
}

/** The four model files at their pinned sizes, all zeros. */
async function placeModelFiles(dir, sizes = {}) {
  await fsp.mkdir(dir, { recursive: true })
  for (const spec of stt.MODEL_FILE_SPECS) {
    const file = path.join(dir, spec.name)
    await fsp.writeFile(file, '')
    await fsp.truncate(file, sizes[spec.name] ?? spec.bytes)
  }
}

async function writeManifest(dir, changes = {}) {
  const manifest = {
    id: 'kroko-en-128',
    version: '2025-08-06',
    files: stt.MODEL_FILE_SPECS.map((file) => ({ ...file })),
    ...changes,
  }
  await fsp.writeFile(path.join(dir, 'model.json'), JSON.stringify(manifest))
}

/** A response body of zeros; after `holdAfter` bytes it stays open until cancelled. */
function zeroArchive(total, { holdAfter = Infinity } = {}) {
  let sent = 0
  let markCancelled
  const cancelled = new Promise((resolve) => {
    markCancelled = resolve
  })
  const body = new ReadableStream({
    pull(controller) {
      if (sent >= holdAfter) return new Promise(() => {})
      const size = Math.min(CHUNK, total - sent)
      sent += size
      controller.enqueue(new Uint8Array(size))
      if (sent >= total) controller.close()
      return undefined
    },
    cancel() {
      markCancelled()
    },
  })
  const response = new Response(body, {
    status: 200,
    headers: { 'content-length': String(total) },
  })
  return { response, cancelled }
}

function exists(target) {
  return fs.existsSync(target)
}

/** No model folder, and no staging or extract folder of any install. */
async function assertNoInstall(rootDir, modelDir) {
  assert.equal(exists(modelDir), false)
  const leftovers = (await fsp.readdir(rootDir)).filter((name) => name.startsWith('.kroko-en-128.'))
  assert.deepEqual(leftovers, [])
}

test('status reports a model with a valid manifest as installed', LIMIT, async (t) => {
  const { manager, modelDir } = await openManager(t)
  await placeModelFiles(modelDir)
  await writeManifest(modelDir)
  const status = await manager.status()
  assert.equal(status.available, true)
  assert.equal(status.install, 'ready')
  assert.deepEqual(status.missing, [])
  assert.equal(status.installedBytes, INSTALLED_BYTES)
  assert.equal(status.managed, true)
})

test('status accepts manifest hashes written in upper case', LIMIT, async (t) => {
  const { manager, modelDir } = await openManager(t)
  await placeModelFiles(modelDir)
  const files = stt.MODEL_FILE_SPECS.map((file) => ({ ...file, sha256: file.sha256.toUpperCase() }))
  await writeManifest(modelDir, { files })
  assert.equal((await manager.status()).available, true)
})

test('status rejects a missing or invalid manifest as a missing model.json', LIMIT, async (t) => {
  const { manager, modelDir } = await openManager(t)
  await placeModelFiles(modelDir)
  const wrongHash = stt.MODEL_FILE_SPECS.map((file, index) =>
    index === 1 ? { ...file, sha256: '0'.repeat(64) } : { ...file },
  )
  const wrongSize = stt.MODEL_FILE_SPECS.map((file, index) =>
    index === 2 ? { ...file, bytes: file.bytes + 1 } : { ...file },
  )
  const cases = [
    ['no manifest', null],
    ['not JSON', 'not json'],
    ['another id', { id: 'kroko-en-64' }],
    ['another version', { version: '2025-01-01' }],
    ['no file list', { files: 'all' }],
    ['a wrong hash', { files: wrongHash }],
    ['a wrong size', { files: wrongSize }],
    ['a missing file entry', { files: stt.MODEL_FILE_SPECS.slice(1) }],
  ]
  for (const [label, changes] of cases) {
    const target = path.join(modelDir, 'model.json')
    await fsp.rm(target, { force: true })
    if (typeof changes === 'string') await fsp.writeFile(target, changes)
    else if (changes) await writeManifest(modelDir, changes)
    const status = await manager.status()
    assert.equal(status.available, false, label)
    assert.deepEqual(status.missing, ['model.json'], label)
    assert.notEqual(status.install, 'ready', label)
  }
})

test('status lists a model file of the wrong size as missing', LIMIT, async (t) => {
  const { manager, modelDir } = await openManager(t)
  await placeModelFiles(modelDir, { 'joiner.onnx': 10 })
  await fsp.rm(path.join(modelDir, 'tokens.txt'))
  await writeManifest(modelDir)
  const status = await manager.status()
  assert.equal(status.available, false)
  assert.deepEqual(status.missing, ['joiner.onnx', 'tokens.txt'])
})

test('an override folder needs the files but no manifest', LIMIT, async (t) => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'skein-stt-override-'))
  t.after(() => fsp.rm(root, { recursive: true, force: true, maxRetries: 3 }))
  await placeModelFiles(root)
  const { manager } = await openManager(t, { overridePath: root })
  const status = await manager.status()
  assert.equal(status.available, true)
  assert.equal(status.managed, false)
  assert.equal(status.modelPath, root)
  assert.equal((await manager.download()).code, 'OVERRIDE')
  assert.deepEqual(fake.calls, [])
})

test('a downloaded archive with the wrong SHA-256 ends in HASH_MISMATCH and drops the .part', LIMIT, async (t) => {
  const { manager, rootDir, modelDir, until } = await openManager(t)
  fake.fetch = async () => zeroArchive(ARCHIVE_BYTES).response
  assert.deepEqual(await manager.download(), { ok: true, started: true })
  const failed = await until((event) => event.phase === 'error')
  assert.equal(failed.error.code, 'HASH_MISMATCH')
  assert.match(failed.error.message, /failed its SHA-256 check/)
  assert.equal(fake.calls.length, 1)
  assert.equal(fake.calls[0].url, PINNED_URL)
  assert.deepEqual(fake.calls[0].init.headers, {})
  const status = await manager.status()
  assert.equal(status.install, 'error')
  assert.equal(status.available, false)
  assert.equal(exists(path.join(rootDir, 'kroko-en-128.tar.bz2.part')), false)
  await assertNoInstall(rootDir, modelDir)
})

test('cancel stops a running download and returns the manager to idle', LIMIT, async (t) => {
  const { manager, rootDir, modelDir, until } = await openManager(t)
  assert.equal((await manager.cancel()).code, 'NOT_RUNNING')
  const archive = zeroArchive(ARCHIVE_BYTES, { holdAfter: CHUNK })
  fake.fetch = async () => archive.response
  await manager.download()
  await until((event) => event.phase === 'downloading' && event.receivedBytes === CHUNK)
  assert.deepEqual(await manager.cancel(), { ok: true })
  const ended = await until((event) => event.message === 'Download cancelled.' || event.phase === 'error')
  assert.equal(ended.message, 'Download cancelled.')
  assert.equal(ended.phase, 'idle')
  await archive.cancelled
  const status = await manager.status()
  assert.equal(status.install, 'idle')
  assert.equal(status.error, null)
  assert.equal(status.progress, null)
  assert.equal(status.available, false)
  await assertNoInstall(rootDir, modelDir)
})

test('start removes the staging and extract folders of a cut-off install', LIMIT, async (t) => {
  const { manager, rootDir, until } = await openManager(t)
  const staging = path.join(rootDir, '.kroko-en-128.staging-999999')
  const extract = path.join(rootDir, '.kroko-en-128.extract-999999')
  const unrelated = path.join(rootDir, 'keep-me')
  for (const dir of [staging, extract, unrelated]) await fsp.mkdir(dir, { recursive: true })
  await fsp.writeFile(path.join(staging, 'encoder.onnx'), 'partial')
  const part = path.join(rootDir, 'kroko-en-128.tar.bz2.part')
  await fsp.writeFile(part, 'resumable bytes')
  await fsp.writeFile(`${part}.tar`, 'half a tar')
  // download() waits for the start-up task, so its clean-up has run when it returns.
  assert.deepEqual(await manager.download(), { ok: true, started: true })
  assert.equal(exists(staging), false)
  assert.equal(exists(extract), false)
  assert.equal(exists(`${part}.tar`), false)
  assert.equal(exists(unrelated), true)
  const failed = await until((event) => event.phase === 'error')
  assert.equal(failed.error.code, 'DOWNLOAD_FAILED')
  assert.match(failed.error.message, /Could not reach the model host/)
  assert.deepEqual(fake.calls[0].init.headers, { Range: 'bytes=15-' })
  assert.equal(await fsp.readFile(part, 'utf8'), 'resumable bytes')
})

test('a local model copy with the wrong content is not migrated and its staging is removed', LIMIT, async (t) => {
  const { manager, root, rootDir, modelDir, until } = await openManager(t)
  await placeModelFiles(path.join(root, 'poc'))
  manager.start()
  await until((event) => event.message === 'Preparing the existing local model…')
  const ended = await until((event) => event.phase !== 'migrating')
  assert.equal(ended.message, 'The existing model copy could not be used; download is available.')
  const status = await manager.status()
  assert.equal(status.available, false)
  assert.equal(status.install, 'idle')
  assert.equal(exists(modelDir), false)
  assert.equal(exists(path.join(rootDir, `.kroko-en-128.staging-${process.pid}`)), false)
  assert.deepEqual(fake.calls, [])
})
