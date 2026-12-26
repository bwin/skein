// Persisted context-window harvest for replay.
//
// A live `result` event reports `modelUsage[model].contextWindow`. The JSONL
// written to disk keeps only token/cost counters, so replay cannot recover the
// window from the session file. This module records the number when a live
// result passes through and looks it up again for a synthesized replay result.
//
// Keys are the exact `claude --version` text plus the model id from
// `modelUsage`, which is the same id an assistant message carries in
// `message.model`. An alias or a `[1m]` suffix is never stripped or guessed: a
// miss stays a miss and the context ring remains track-only.
//
// The file is best-effort. Every read, merge and write is bounded and
// swallowed, so a missing, malformed or read-only cache cannot disturb the
// live stream or replay.
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readCliVersion } from './models-catalog.mjs'

/** Same OS temp root as the model catalog. */
const CACHE_DIR_NAME = 'skein-model-catalog'
const CACHE_FILE_NAME = 'context-windows.json'

const MAX_BYTES = 64 * 1024
const MAX_VERSIONS = 16
const MAX_MODELS_PER_VERSION = 64
const MAX_VERSION_LENGTH = 200
const MAX_MODEL_LENGTH = 160
const MAX_WINDOW = 100_000_000
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor'])

function cleanKey(value, maxLength) {
  if (typeof value !== 'string') return ''
  const key = value.trim()
  if (!key || key.length > maxLength) return ''
  if (BLOCKED_KEYS.has(key)) return ''
  if (/[\u0000-\u001f]/.test(key)) return ''
  return key
}

function contextWindowValue(value) {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= MAX_WINDOW
    ? value
    : null
}

function versionValue(value) {
  return cleanKey(value, MAX_VERSION_LENGTH)
}

/** Accept only `{ version: { model: positive number } }`. */
function normalizeCache(value) {
  const cache = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return cache

  const versions = Object.keys(value).slice(-MAX_VERSIONS)
  for (const rawVersion of versions) {
    const version = versionValue(rawVersion)
    if (!version) continue
    const rawModels = value[rawVersion]
    if (!rawModels || typeof rawModels !== 'object' || Array.isArray(rawModels)) {
      continue
    }

    const models = {}
    for (const rawModel of Object.keys(rawModels).slice(-MAX_MODELS_PER_VERSION)) {
      const model = cleanKey(rawModel, MAX_MODEL_LENGTH)
      if (!model) continue
      const window = contextWindowValue(rawModels[rawModel])
      if (window === null) continue
      models[model] = window
    }
    if (Object.keys(models).length > 0) cache[version] = models
  }
  return cache
}

function windowsFromModelUsage(value) {
  const windows = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return windows
  for (const [rawModel, entry] of Object.entries(value)) {
    const model = cleanKey(rawModel, MAX_MODEL_LENGTH)
    if (!model || !entry || typeof entry !== 'object') continue
    const window = contextWindowValue(entry.contextWindow)
    if (window === null) continue
    windows[model] = window
  }
  return windows
}

export function contextWindowCacheFile(options = {}) {
  const override =
    typeof options.cacheFile === 'string' && options.cacheFile.trim()
      ? options.cacheFile.trim()
      : process.env.SKEIN_CONTEXT_WINDOWS_FILE
  return override
    ? path.resolve(override)
    : path.join(os.tmpdir(), CACHE_DIR_NAME, CACHE_FILE_NAME)
}

async function readCache(file) {
  try {
    const stat = await fs.stat(file)
    if (!stat.isFile() || stat.size > MAX_BYTES) return {}
    return normalizeCache(JSON.parse(await fs.readFile(file, 'utf8')))
  } catch {
    return {}
  }
}

function pruneCache(cache) {
  const versions = Object.keys(cache)
  while (versions.length > MAX_VERSIONS) {
    delete cache[versions.shift()]
  }
  for (const version of Object.keys(cache)) {
    const models = Object.keys(cache[version])
    while (models.length > MAX_MODELS_PER_VERSION) {
      delete cache[version][models.shift()]
    }
    if (models.length === 0) delete cache[version]
  }
  return cache
}

/** Keep the encoded file under the cap by dropping the oldest entries. */
function encodeCache(cache) {
  pruneCache(cache)
  let text = `${JSON.stringify(cache, null, 2)}\n`
  while (Buffer.byteLength(text, 'utf8') > MAX_BYTES) {
    const versions = Object.keys(cache)
    if (versions.length > 1) {
      delete cache[versions[0]]
    } else if (versions.length === 1) {
      const models = Object.keys(cache[versions[0]])
      if (models.length <= 1) return null
      delete cache[versions[0]][models[0]]
    } else {
      return `${JSON.stringify(cache)}\n`
    }
    text = `${JSON.stringify(cache, null, 2)}\n`
  }
  return text
}

async function writeCache(file, cache) {
  const text = encodeCache(cache)
  if (text === null) return false
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  try {
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(temp, text, 'utf8')
    await fs.rename(temp, file)
    return true
  } catch {
    try {
      await fs.unlink(temp)
    } catch {
      // Best effort.
    }
    return false
  }
}

/**
 * Writes within one process are serialized so two result events cannot read
 * the same file and clobber each other's model entry.
 */
let writeQueue = Promise.resolve()

function serialize(task) {
  const run = writeQueue.then(task, task)
  writeQueue = run.catch(() => {})
  return run
}

async function resolveCliVersion(options) {
  try {
    const bin = options.claudeBin || process.env.CLAUDE_BIN || 'claude.exe'
    return versionValue(await readCliVersion(bin, options.cwd))
  } catch {
    return ''
  }
}

/**
 * An explicit `cliVersion` is authoritative, including when it is malformed:
 * falling back to a probe there would file a caller's bad key under the
 * installed build. Only an absent option falls back to `claude --version`.
 */
async function cliVersionFor(options) {
  if (options.cliVersion !== undefined && options.cliVersion !== null) {
    return versionValue(options.cliVersion)
  }
  return resolveCliVersion(options)
}

/**
 * Merge every positive `modelUsage[model].contextWindow` into the cache. The
 * model id is recorded exactly as the result reports it.
 *
 * @returns {Promise<boolean>} whether the cache changed.
 */
export async function recordContextWindows(modelUsage, options = {}) {
  const windows = windowsFromModelUsage(modelUsage)
  if (Object.keys(windows).length === 0) return false

  // Resolve the target synchronously: version detection awaits, and the
  // destination must be the one in effect when the result was handed over.
  const file = contextWindowCacheFile(options)
  const version = await cliVersionFor(options)
  if (!version) return false

  return serialize(async () => {
    const cache = await readCache(file)
    const current = cache[version] ?? {}
    let changed = false
    for (const [model, window] of Object.entries(windows)) {
      if (current[model] === window) continue
      current[model] = window
      changed = true
    }
    if (!changed) return false
    cache[version] = current
    return writeCache(file, cache)
  }).catch(() => false)
}

/**
 * Fire-and-forget harvest for a live stream. This never throws and never
 * returns a promise the caller has to await.
 */
export function harvestResultContextWindows(event, options = {}) {
  try {
    if (!event || event.type !== 'result') return
    if (Object.keys(windowsFromModelUsage(event.modelUsage)).length === 0) return
    void recordContextWindows(event.modelUsage, options).catch(() => {})
  } catch {
    // A cache problem must not reach the live stream.
  }
}

/**
 * Window for a replay's last main-thread model. Returns null when the cache is
 * empty, the CLI version is unknown, or this version never saw the model.
 *
 * @returns {Promise<number|null>}
 */
export async function contextWindowForModel(modelId, options = {}) {
  const model = cleanKey(modelId, MAX_MODEL_LENGTH)
  if (!model) return null

  const cache = await readCache(contextWindowCacheFile(options))
  if (Object.keys(cache).length === 0) return null

  const version = await cliVersionFor(options)
  if (!version) return null

  const window = cache[version]?.[model]
  return contextWindowValue(window)
}
