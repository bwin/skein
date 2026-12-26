// The model catalogue (models-catalog.mjs) as the HTTP route gets it, with the
// fixture CLI stub in place of the CLI: the probe order and shape, the cache and
// how a cache file is checked before it is used, the timeouts, and the
// credentials the module keeps from the CLI child. The cache folder is moved
// into this file's temp folder (TEMP), and the stub logs every run it makes.
import test from 'node:test'
import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { ModelCatalogError, getModelCatalog, probeModelCatalog, readCliVersion } from './models-catalog.mjs'
import { useStubCli } from './stub-cli.mjs'
import { serverEnv } from './test-http.mjs'

const ROOT = serverEnv('skein-models-catalog-')
process.env.TEMP = process.env.TMP = path.join(ROOT, 'tmp')
const CACHE = path.join(ROOT, 'tmp', 'skein-model-catalog')
const STUB_LOG = path.join(ROOT, 'stub-runs.log')
process.env.SKEIN_FIXTURE_STUB_LOG = STUB_LOG

const STUB_VERSION = '0.0.0-fixture (Claude Code stub)'
const STRIPPED = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_MODEL', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX']

/** A stub alias entry as the catalogue reports it. @param {string} alias @param {string} id */
const stubModel = (alias, id, context = null, kind = 'model') => ({ alias, id, label: `${alias} (stub)`, context, kind })
const STUB_MODELS = [
  { alias: '', id: 'claude-sonnet-5-5', label: 'Default (stub)', context: null, kind: 'default' },
  stubModel('best', 'claude-stub-best', null, 'best'),
  stubModel('opus', 'claude-stub-opus'),
  stubModel('sonnet', 'claude-stub-sonnet'),
  stubModel('haiku', 'claude-stub-haiku'),
  stubModel('opusplan', 'claude-stub-opusplan', null, 'plan'),
  stubModel('sonnet[1m]', 'claude-stub-sonnet-1m-', '1m'),
  stubModel('opus[1m]', 'claude-stub-opus-1m-', '1m'),
]

// The version is remembered per binary name for a minute; every test gets its own name.
let binCount = 0
const freshBin = () => path.join(ROOT, `claude-${++binCount}.exe`)

/** The argument lists of the stub runs since the log was last cleared. @returns {string[][]} */
const stubRuns = () => (fs.existsSync(STUB_LOG) ? fs.readFileSync(STUB_LOG, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line).args) : [])
const probeRuns = () => stubRuns().filter((args) => args[0] === '-p')
const cacheFiles = () => (fs.existsSync(CACHE) ? fs.readdirSync(CACHE).filter((name) => name.endsWith('.json')) : [])

test.beforeEach(() => {
  fs.rmSync(CACHE, { recursive: true, force: true })
  fs.rmSync(STUB_LOG, { force: true })
})

test('the cache folder is in this test file\'s temp folder', () => {
  assert.equal(os.tmpdir(), path.join(ROOT, 'tmp'))
})

/** Replace `spawn` for the rest of the test. @param {import('node:test').TestContext} t @param {(...args: any[]) => any} impl */
function mockSpawn(t, impl) {
  t.mock.method(childProcess, 'spawn', impl)
  syncBuiltinESMExports()
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
}

/**
 * Every spawn gets a stand-in child that records its arguments and kill signals.
 * `answer(args)` gives its stdout and stderr, written on the next turn before it
 * closes with 0; without `answer` it never answers.
 * @param {import('node:test').TestContext} t
 * @param {(args: string[]) => [string, string]} [answer]
 */
function fakeChildren(t, answer) {
  /** @type {any[]} */
  const children = []
  mockSpawn(t, (/** @type {string} */ bin, /** @type {string[]} */ args) => {
    const child = Object.assign(new EventEmitter(), {
      args,
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      /** @type {string[]} */ signals: [],
      kill(/** @type {string} */ signal = 'SIGTERM') {
        this.signals.push(signal)
        return true
      },
    })
    children.push(child)
    if (answer) {
      const [stdout, stderr] = answer(args)
      setImmediate(() => {
        if (stdout) child.stdout.emit('data', stdout)
        if (stderr) child.stderr.emit('data', stderr)
        child.emit('close', 0)
      })
    }
    return child
  })
  return children
}

/** The stream-json lines a `/model` probe prints. @param {string} model @param {string} text */
const probeOutput = (model, text) => [
  { type: 'system', subtype: 'init', model },
  { type: 'assistant', message: { content: [{ type: 'text', text }] } },
  { type: 'result', result: text, total_cost_usd: 0.25 },
].map((line) => JSON.stringify(line)).join('\n')

test('a cold catalogue: one version run, the default and each available alias probed, and the cache written', async (t) => {
  useStubCli(t)
  const catalog = await getModelCatalog({ claudeBin: freshBin() })
  assert.equal(catalog.source, 'cli')
  assert.deepEqual(catalog.models, STUB_MODELS)
  assert.equal(catalog.cliVersion, STUB_VERSION)
  assert.equal(catalog.partial, false)
  assert.deepEqual(catalog.probeErrors, [])
  assert.equal(catalog.totalCostUsd, 0)
  const runs = stubRuns()
  assert.deepEqual(runs.filter((args) => args[0] === '--version'), [['--version']])
  assert.deepEqual(probeRuns().map((args) => (args.includes('--model') ? args[args.indexOf('--model') + 1] : '')).sort(),
    ['', 'best', 'haiku', 'opus', 'opus[1m]', 'opusplan', 'sonnet', 'sonnet[1m]'])
  assert.equal(runs.length, 9)
  for (const args of probeRuns()) {
    assert.deepEqual(args.slice(0, 6), ['-p', '/model', '--output-format', 'stream-json', '--verbose', '--no-session-persistence'])
  }
  const files = cacheFiles()
  assert.equal(files.length, 1)
  const written = JSON.parse(fs.readFileSync(path.join(CACHE, files[0]), 'utf8'))
  assert.equal(written.cliVersion, STUB_VERSION)
  assert.deepEqual(written.models, STUB_MODELS)
})

test('a warm catalogue comes from the cache and starts no process; refresh probes again', async (t) => {
  useStubCli(t)
  const claudeBin = freshBin()
  await getModelCatalog({ claudeBin })
  fs.rmSync(STUB_LOG)
  const warm = await getModelCatalog({ claudeBin })
  assert.equal(warm.source, 'cache')
  assert.deepEqual(warm.models, STUB_MODELS)
  assert.deepEqual(stubRuns(), [])
  const refreshed = await getModelCatalog({ claudeBin, refresh: true })
  assert.equal(refreshed.source, 'cli')
  assert.deepEqual(refreshed.models, STUB_MODELS)
  assert.equal(stubRuns().length, 9)
})

test('two callers of a cold catalogue share one set of probes', async (t) => {
  useStubCli(t)
  const claudeBin = freshBin()
  const [first, second] = await Promise.all([getModelCatalog({ claudeBin }), getModelCatalog({ claudeBin })])
  assert.deepEqual(first.models, STUB_MODELS)
  assert.deepEqual(second.models, STUB_MODELS)
  assert.equal(probeRuns().length, 8)
})

test('a partial catalogue keeps the app\'s alias order, reports the failed alias, sums the cost and is not cached', async (t) => {
  const children = fakeChildren(t, (args) => {
    if (args[0] === '--version') return ['scripted 1.0\n', '']
    const alias = args.includes('--model') ? args[args.indexOf('--model') + 1] : ''
    if (!alias) return [probeOutput('claude-default-x', 'Current model: `Default`. Available: haiku, opus[1m], default, sonnet, best.'), '']
    if (alias === 'sonnet') return ['', 'no such model\n']
    return [probeOutput(`claude-${alias}-x`, `Current model: \`${alias} label\``), '']
  })
  const claudeBin = freshBin()
  const catalog = await getModelCatalog({ claudeBin })
  assert.equal(catalog.source, 'cli')
  assert.equal(catalog.cliVersion, 'scripted 1.0')
  assert.deepEqual(catalog.models, [
    { alias: '', id: 'claude-default-x', label: 'Default', context: null, kind: 'default' },
    { alias: 'best', id: 'claude-best-x', label: 'best label', context: null, kind: 'best' },
    { alias: 'haiku', id: 'claude-haiku-x', label: 'haiku label', context: null, kind: 'model' },
    { alias: 'opus[1m]', id: 'claude-opus[1m]-x', label: 'opus[1m] label', context: '1m', kind: 'model' },
  ])
  assert.equal(catalog.partial, true)
  assert.deepEqual(catalog.probeErrors, ['sonnet: no system/init.model: no such model'])
  assert.equal(catalog.totalCostUsd, 1)
  assert.deepEqual(cacheFiles(), [])
  const spawned = children.length
  assert.equal((await getModelCatalog({ claudeBin })).source, 'cli')
  assert.equal(children.length - spawned, 5, 'the next read probes again')
})

/** @type {{ name: string, content: any } | null} */
let validCache = null
/** The cache file a cold probe writes: its name and content, made once. @param {import('node:test').TestContext} t */
async function stubCacheFile(t) {
  if (!validCache) {
    await getModelCatalog({ claudeBin: freshBin() })
    const [name] = cacheFiles()
    validCache = { name, content: JSON.parse(fs.readFileSync(path.join(CACHE, name), 'utf8')) }
    fs.rmSync(STUB_LOG)
  }
  t.diagnostic(`cache file ${validCache.name}`)
  fs.mkdirSync(CACHE, { recursive: true })
  return { file: path.join(CACHE, validCache.name), content: validCache.content }
}

const BAD_CACHES = [
  ['not JSON', () => '{"models": ['],
  ['an array', () => '[]'],
  ['of another CLI version', (/** @type {any} */ valid) => JSON.stringify({ ...valid, cliVersion: '9.9.9 (another CLI)' })],
  ['without models', (/** @type {any} */ valid) => JSON.stringify({ ...valid, models: [] })],
  ['without one valid model', (/** @type {any} */ valid) => JSON.stringify({ ...valid, models: valid.models.map((/** @type {any} */ m) => ({ ...m, kind: 'other' })) })],
]

for (const [name, make] of BAD_CACHES) {
  test(`a cache file that is ${name} is not used: the CLI is probed again and the file rewritten`, async (t) => {
    useStubCli(t)
    const cache = await stubCacheFile(t)
    fs.writeFileSync(cache.file, /** @type {(v: any) => string} */ (make)(cache.content))
    const catalog = await getModelCatalog({ claudeBin: freshBin() })
    assert.equal(catalog.source, 'cli')
    assert.deepEqual(catalog.models, STUB_MODELS)
    assert.equal(probeRuns().length, 8)
    const rewritten = JSON.parse(fs.readFileSync(cache.file, 'utf8'))
    assert.equal(rewritten.cliVersion, STUB_VERSION)
    assert.deepEqual(rewritten.models, STUB_MODELS)
  })
}

test('a cache file is cleaned on read: bad models dropped, unknown fields removed, cost, partial and errors made safe', async (t) => {
  useStubCli(t)
  const cache = await stubCacheFile(t)
  const opus = { alias: 'opus', id: 'claude-x', label: 'Opus', context: null, kind: 'model' }
  fs.writeFileSync(cache.file, JSON.stringify({
    ...cache.content,
    models: [
      { ...opus, secret: 'kept out' },
      { ...opus, id: 7 },
      { ...opus, context: '2m' },
      { ...opus, kind: 'other' },
      null,
      { alias: 'opus[1m]', id: 'claude-y', label: 'Opus 1M', context: '1m', kind: 'model' },
    ],
    totalCostUsd: 'free',
    partial: 'yes',
    probeErrors: ['haiku: timed out', 3, null],
  }))
  const catalog = await getModelCatalog({ claudeBin: freshBin() })
  assert.equal(catalog.source, 'cache')
  assert.deepEqual(catalog.models, [opus, { alias: 'opus[1m]', id: 'claude-y', label: 'Opus 1M', context: '1m', kind: 'model' }])
  assert.equal(catalog.totalCostUsd, 0)
  assert.equal(catalog.partial, false)
  assert.deepEqual(catalog.probeErrors, ['haiku: timed out'])
  assert.deepEqual(probeRuns(), [])
})

test('claude --version that does not answer in 10 s is killed and fails with 504', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const children = fakeChildren(t)
  const read =readCliVersion(freshBin(), undefined, true)
  t.mock.timers.tick(9_999)
  assert.deepEqual(children[0].signals, [])
  t.mock.timers.tick(1)
  t.mock.timers.reset()
  await assert.rejects(read, (/** @type {any} */ error) => {
    assert.ok(error instanceof ModelCatalogError)
    assert.equal(error.statusCode, 504)
    assert.equal(error.message, 'claude --version timed out after 10000 ms.')
    return true
  })
  assert.equal(children.length, 1)
  assert.deepEqual(children[0].signals, ['SIGTERM'])
})

test('probes that outlive the probe timeout are killed and reported; with no model left the catalogue fails with 502', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const children = fakeChildren(t)
  /** @type {any} */
  let error = null
  let done = false
  probeModelCatalog({ claudeBin: freshBin(), version: 'silent 1.0', probeTimeoutMs: 5 }).then(
    () => { done = true },
    (/** @type {any} */ thrown) => { error = thrown; done = true },
  )
  t.mock.timers.tick(4)
  assert.deepEqual(children[0].signals, [])
  // Each round of probes waits for the next tick; the module awaits between rounds.
  // About 20 ticks are needed; the bound keeps a broken module from spinning forever.
  for (let ticks = 0; !done && ticks < 200; ticks += 1) {
    t.mock.timers.tick(1)
    await new Promise((resolve) => setImmediate(resolve))
  }
  t.mock.timers.reset()
  assert.ok(done, 'the probe settled')
  assert.ok(error instanceof ModelCatalogError)
  assert.equal(error.statusCode, 502)
  assert.ok(error.message.includes('default: timed out after 5 ms'), error.message)
  const aliases = ['best', 'opus', 'sonnet', 'haiku', 'fable', 'opusplan', 'sonnet[1m]', 'opus[1m]', 'fable[1m]']
  for (const alias of aliases) assert.ok(error.message.includes(`${alias}: timed out after 5 ms`), alias)
  assert.equal(children.length, 10)
  for (const child of children) assert.equal(child.signals[0], 'SIGTERM')
  assert.deepEqual(cacheFiles(), [])
})

test('the CLI child gets the environment without the credential and endpoint variables', async (t) => {
  const out = path.join(ROOT, 'child-env.json')
  const script = path.join(ROOT, 'print-env.mjs')
  fs.writeFileSync(script, [
    "import fs from 'node:fs'",
    'fs.writeFileSync(process.env.SKEIN_TEST_ENV_OUT, JSON.stringify(Object.keys(process.env)))',
    "process.stdout.write('print-env 1.0\\n')",
  ].join('\n'))
  const realSpawn = childProcess.spawn
  mockSpawn(t, (/** @type {string} */ bin, /** @type {string[]} */ args, /** @type {any} */ options) => realSpawn(process.execPath, [script, ...args], options))
  const saved = Object.fromEntries([...STRIPPED, 'SKEIN_TEST_ENV_OUT'].map((key) => [key, process.env[key]]))
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })
  for (const key of STRIPPED) process.env[key] = 'test-value-not-a-credential'
  process.env.SKEIN_TEST_ENV_OUT = out
  assert.equal(await readCliVersion(freshBin(), undefined, true), 'print-env 1.0')
  const names = JSON.parse(fs.readFileSync(out, 'utf8'))
  assert.ok(names.includes('SKEIN_TEST_ENV_OUT'), 'the child got the rest of the environment')
  for (const key of STRIPPED) assert.ok(!names.includes(key), `${key} reached the child`)
  for (const key of STRIPPED) assert.equal(process.env[key], 'test-value-not-a-credential', 'the server keeps its own environment')
})
