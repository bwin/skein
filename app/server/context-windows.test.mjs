// The context-window cache: what is recorded and under which key, what is
// refused, how a broken or full cache is read and pruned, where the file is,
// and where the CLI version comes from. The cache lives in a temp folder; the
// version is given, or comes from the stub or a missing binary.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  contextWindowCacheFile,
  contextWindowForModel,
  harvestResultContextWindows,
  recordContextWindows,
} from './context-windows.mjs'
import { STUB_VERSION } from '../scripts/fixture-stub/version.mjs'
import { useStubCli } from './stub-cli.mjs'
import { serverEnv } from './test-http.mjs'

const ROOT = serverEnv('skein-context-windows-')
const VERSION = 'test-cli 1.0'

let made = 0
/** A cache file of its own, in a folder that does not exist yet. */
function cache(content) {
  made += 1
  const cacheFile = path.join(ROOT, `case-${made}`, 'context-windows.json')
  if (content !== undefined) {
    fs.mkdirSync(path.dirname(cacheFile), { recursive: true })
    fs.writeFileSync(cacheFile, typeof content === 'string' ? content : JSON.stringify(content))
  }
  return { cacheFile, cliVersion: VERSION }
}

const read = (options) => JSON.parse(fs.readFileSync(options.cacheFile, 'utf8'))
const usage = (windows) => Object.fromEntries(Object.entries(windows).map(([model, contextWindow]) => [model, { contextWindow }]))
const record = (windows, options) => recordContextWindows(usage(windows), options)

test('a window is recorded under the CLI version and the model, and read back by both', async () => {
  const options = cache()
  assert.equal(await record({ 'claude-a': 200000 }, options), true)
  assert.deepEqual(read(options), { [VERSION]: { 'claude-a': 200000 } })
  assert.equal(await contextWindowForModel('claude-a', options), 200000)
  assert.equal(await contextWindowForModel('claude-b', options), null)
  assert.equal(await contextWindowForModel('claude-a', { ...options, cliVersion: 'test-cli 2.0' }), null)
})

test('the same window again changes nothing; a new window for the model replaces it', async () => {
  const options = cache()
  await record({ 'claude-a': 200000 }, options)
  assert.equal(await record({ 'claude-a': 200000 }, options), false)
  assert.equal(await record({ 'claude-a': 1000000, 'claude-b': 8000 }, options), true)
  assert.deepEqual(read(options), { [VERSION]: { 'claude-a': 1000000, 'claude-b': 8000 } })
})

test('a window that is not a whole number from 1 to 100 million, or an unsafe model name, is not recorded', async () => {
  const options = cache()
  const refused = {
    ...JSON.parse('{"__proto__": {"contextWindow": 5}}'),
    zero: { contextWindow: 0 },
    negative: { contextWindow: -5 },
    fraction: { contextWindow: 1.5 },
    text: { contextWindow: '200000' },
    huge: { contextWindow: 100_000_001 },
    nothing: null,
    constructor: { contextWindow: 5 },
    'bad\u0001name': { contextWindow: 5 },
    [`m${'x'.repeat(160)}`]: { contextWindow: 5 },
    '  ': { contextWindow: 5 },
  }
  assert.equal(await recordContextWindows(refused, options), false)
  assert.equal(await recordContextWindows(null, options), false)
  assert.equal(await recordContextWindows([{ contextWindow: 5 }], options), false)
  assert.equal(fs.existsSync(options.cacheFile), false)
  assert.equal(await record({ largest: 100_000_000 }, options), true)
  assert.equal(await contextWindowForModel('__proto__', options), null)
})

test('a cache that is not JSON, too large or a folder reads as empty', async () => {
  assert.equal(await contextWindowForModel('claude-a', cache('{ not json')), null)
  const large = cache({ [VERSION]: { 'claude-a': 200000 }, padding: 'x'.repeat(70 * 1024) })
  assert.equal(await contextWindowForModel('claude-a', large), null)
  const folder = cache()
  fs.mkdirSync(folder.cacheFile, { recursive: true })
  assert.equal(await contextWindowForModel('claude-a', folder), null)
})

test('the readable part of a mixed cache is used, and the next record writes only that part', async () => {
  const options = cache({
    [VERSION]: { 'claude-a': 200000, 'claude-b': -1, 'claude-c': 'x' },
    list: [1],
    number: 5,
    empty: {},
  })
  assert.equal(await contextWindowForModel('claude-a', options), 200000)
  assert.equal(await contextWindowForModel('claude-b', options), null)
  assert.equal(await record({ 'claude-new': 5 }, options), true)
  assert.deepEqual(read(options), { [VERSION]: { 'claude-a': 200000, 'claude-new': 5 } })
})

/** `{ <prefix>1: value, … <prefix>count: value }`, in that order. */
const numbered = (prefix, count, value) => Object.fromEntries(Array.from({ length: count }, (_, n) => [`${prefix}${n + 1}`, value]))

test('the cache keeps the newest 16 versions and the newest 64 models of a version', async () => {
  const versions = cache(numbered('v', 16, { m: 1000 }))
  assert.equal(await record({ m: 1000 }, { ...versions, cliVersion: 'v17' }), true)
  assert.deepEqual(Object.keys(read(versions)), Object.keys(numbered('v', 17, 0)).slice(1))

  const models = cache({ [VERSION]: numbered('m', 64, 1000) })
  assert.equal(await record({ m65: 1000 }, models), true)
  assert.deepEqual(Object.keys(read(models)[VERSION]), Object.keys(numbered('m', 65, 0)).slice(1))
})

test('the file stays under 64 KB by dropping the oldest versions', async () => {
  const options = cache()
  const long = Object.fromEntries(Array.from({ length: 64 }, (_, n) => [`m${String(n).padStart(3, '0')}-${'x'.repeat(145)}`, 200000]))
  for (let n = 1; n <= 8; n += 1) {
    assert.equal(await recordContextWindows(usage(long), { ...options, cliVersion: `w${n}` }), true)
  }
  assert.ok(fs.statSync(options.cacheFile).size <= 64 * 1024)
  const kept = read(options)
  assert.deepEqual(Object.keys(kept), ['w3', 'w4', 'w5', 'w6', 'w7', 'w8'])
  assert.equal(Object.keys(kept.w8).length, 64)
})

test('a cache file that cannot be written leaves the record false', async () => {
  const blocker = path.join(ROOT, 'a-file')
  fs.writeFileSync(blocker, '')
  const options = { cacheFile: path.join(blocker, 'context-windows.json'), cliVersion: VERSION }
  assert.equal(await record({ 'claude-a': 200000 }, options), false)
})

test('the cache file is the option, else SKEIN_CONTEXT_WINDOWS_FILE, else the temp folder', (t) => {
  const env = process.env.SKEIN_CONTEXT_WINDOWS_FILE
  t.after(() => {
    process.env.SKEIN_CONTEXT_WINDOWS_FILE = env
  })
  assert.equal(contextWindowCacheFile({ cacheFile: ' some/cache.json ' }), path.resolve('some/cache.json'))
  assert.equal(contextWindowCacheFile({ cacheFile: '   ' }), path.join(ROOT, 'context-windows.json'))
  assert.equal(contextWindowCacheFile(), path.join(ROOT, 'context-windows.json'))
  delete process.env.SKEIN_CONTEXT_WINDOWS_FILE
  assert.equal(contextWindowCacheFile(), path.join(os.tmpdir(), 'skein-model-catalog', 'context-windows.json'))
})

test('a CLI version option that is not usable records and finds nothing', async () => {
  const options = cache({ '': { 'claude-a': 5 } })
  assert.equal(await record({ 'claude-a': 200000 }, { ...options, cliVersion: '' }), false)
  assert.equal(await record({ 'claude-a': 200000 }, { ...options, cliVersion: 'bad\u0001version' }), false)
  assert.equal(await contextWindowForModel('claude-a', { ...options, cliVersion: '' }), null)
})

test('without a version option a missing CLI gives no version: nothing is recorded or found', async () => {
  const claudeBin = path.join(ROOT, 'missing-claude.exe')
  const options = { cacheFile: cache({ [STUB_VERSION]: { 'claude-a': 200000 } }).cacheFile, claudeBin }
  assert.equal(await record({ 'claude-b': 8000 }, options), false)
  assert.equal(await contextWindowForModel('claude-a', options), null)
  assert.deepEqual(read(options), { [STUB_VERSION]: { 'claude-a': 200000 } })
})

test('without a version option the version is what claude --version prints', async (t) => {
  useStubCli(t)
  const options = { cacheFile: cache().cacheFile, claudeBin: path.join(ROOT, 'stub-claude.exe') }
  assert.equal(await record({ 'claude-a': 200000 }, options), true)
  assert.deepEqual(read(options), { [STUB_VERSION]: { 'claude-a': 200000 } })
  assert.equal(await contextWindowForModel('claude-a', options), 200000)
})

test('a live result event is harvested into the cache; other events are not', async () => {
  const options = cache()
  const event = (type, windows) => ({ type, modelUsage: usage(windows) })
  assert.equal(harvestResultContextWindows(event('assistant', { 'claude-assistant': 5 }), options), undefined)
  harvestResultContextWindows(null, options)
  harvestResultContextWindows({ type: 'result' }, options)
  harvestResultContextWindows(event('result', { 'claude-h': 300000 }), options)
  // Writes to one cache run in order: this one ends after the harvest's.
  await record({ 'claude-z': 1 }, options)
  assert.deepEqual(read(options), { [VERSION]: { 'claude-h': 300000, 'claude-z': 1 } })
})
