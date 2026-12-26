// The /api/models route (models-http.mjs): what a request from the app's own
// page gets, when it probes again, and what the guard refuses before any CLI
// process starts. The fixture CLI stub stands in for the CLI and logs each run;
// the catalogue cache is moved into this file's temp folder (TEMP).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createModelsHttp } from './models-http.mjs'
import { useStubCli } from './stub-cli.mjs'
import { fakeRequest, fakeResponse, serverEnv } from './test-http.mjs'

const ROOT = serverEnv('skein-models-http-')
const TEMP = path.join(ROOT, 'tmp')
process.env.TEMP = process.env.TMP = TEMP
const RUN_LOG = path.join(ROOT, 'runs.log')
process.env.SKEIN_FIXTURE_STUB_LOG = RUN_LOG

/** The CLI runs the stub logged since the test began. */
const runCount = () => (fs.existsSync(RUN_LOG) ? fs.readFileSync(RUN_LOG, 'utf8').trim().split('\n').filter(Boolean).length : 0)

test.beforeEach(() => {
  fs.rmSync(TEMP, { recursive: true, force: true })
  fs.rmSync(RUN_LOG, { force: true })
})

// A transport per test, each with its own binary name: the CLI version is remembered per name.
let transports = 0
const transport = () => createModelsHttp({ cwd: ROOT, claudeBin: path.join(ROOT, `cli-${++transports}.exe`) })

/**
 * One request with the headers a test gives; the response also keeps headers set one by one.
 * @param {{ handler: (req: any, res: any) => Promise<void> }} route
 * @param {string} method @param {string} url @param {object} [headers]
 */
async function request(route, method, url, headers) {
  const res = Object.assign(fakeResponse(), {
    /** @type {Record<string, string>} */ headers: {},
    setHeader(/** @type {string} */ name, /** @type {string} */ value) {
      this.headers[name] = value
    },
  })
  await route.handler(fakeRequest(method, url, undefined, headers), res)
  return { status: res.statusCode, body: res.body(), headers: res.headers }
}

const STUB_IDS = ['claude-sonnet-5-5', 'claude-stub-best', 'claude-stub-opus', 'claude-stub-sonnet', 'claude-stub-haiku',
  'claude-stub-opusplan', 'claude-stub-sonnet-1m-', 'claude-stub-opus-1m-']

test('the cache folder is in this test file\'s temp folder', () => {
  assert.equal(os.tmpdir(), TEMP)
})

test('GET from the app\'s own page returns the catalogue; the next GET is served from the cache with no CLI run', async (t) => {
  useStubCli(t)
  const route = transport()
  const headers = { origin: 'http://127.0.0.1:4173', 'sec-fetch-site': 'same-origin' }
  const cold = await request(route, 'GET', '/api/models', headers)
  assert.equal(cold.status, 200)
  assert.equal(cold.body.source, 'cli')
  assert.deepEqual(cold.body.models.map((/** @type {any} */ m) => m.id), STUB_IDS)
  assert.equal(cold.body.cliVersion, '0.0.0-fixture (Claude Code stub)')
  assert.equal(runCount(), 9)
  const warm = await request(route, 'GET', '/api/models/', { host: 'localhost:5173' })
  assert.equal(warm.status, 200)
  assert.equal(warm.body.source, 'cache')
  assert.deepEqual(warm.body.models, cold.body.models)
  assert.equal(runCount(), 9)
})

test('POST and ?refresh=1 probe the CLI again over a warm cache; ?refresh=0 does not', async (t) => {
  useStubCli(t)
  const route = transport()
  await request(route, 'GET', '/api/models')
  fs.rmSync(RUN_LOG)
  const posted = await request(route, 'POST', '/api/models')
  assert.equal(posted.status, 200)
  assert.equal(posted.body.source, 'cli')
  assert.equal(runCount(), 9)
  const refreshed = await request(route, 'GET', '/api/models?refresh=1')
  assert.equal(refreshed.body.source, 'cli')
  assert.equal(runCount(), 18)
  const plain = await request(route, 'GET', '/api/models?refresh=0')
  assert.equal(plain.body.source, 'cache')
  assert.equal(runCount(), 18)
})

const REFUSED = [
  ['another host', { host: 'evil.example:4173' }, 'Skein accepts loopback requests only.'],
  ['a cross-site fetch', { 'sec-fetch-site': 'cross-site' }, 'Cross-site request rejected.'],
  ['another origin', { origin: 'http://evil.example' }, 'Cross-origin request rejected.'],
]

for (const [name, headers, message] of REFUSED) {
  test(`a request from ${name} is refused with 403 and starts no CLI process`, async (t) => {
    useStubCli(t)
    for (const method of ['GET', 'POST']) {
      const answer = await request(transport(), method, '/api/models', /** @type {object} */ (headers))
      assert.equal(answer.status, 403)
      assert.equal(answer.body.error, message)
      assert.equal(answer.body.source, 'error')
      assert.deepEqual(answer.body.models, [])
    }
    assert.equal(runCount(), 0)
  })
}

test('a method other than GET or POST is refused with 405 and Allow: GET, POST, and starts no CLI process', async (t) => {
  useStubCli(t)
  for (const method of ['PUT', 'DELETE', 'PATCH']) {
    const answer = await request(transport(), method, '/api/models')
    assert.equal(answer.status, 405)
    assert.equal(answer.headers.Allow, 'GET, POST')
    assert.equal(answer.body.error, 'Use GET or POST for /api/models.')
  }
  assert.equal(runCount(), 0)
})

test('an unknown path under /api/models is 404 and starts no CLI process', async (t) => {
  useStubCli(t)
  const answer = await request(transport(), 'GET', '/api/models/refresh')
  assert.equal(answer.status, 404)
  assert.equal(answer.body.error, 'Unknown models endpoint: /refresh')
  assert.equal(runCount(), 0)
})

test('a missing CLI binary answers 503 with an empty error catalogue', async () => {
  const route = createModelsHttp({ cwd: ROOT, claudeBin: process.env.CLAUDE_BIN })
  const answer = await request(route, 'GET', '/api/models')
  assert.equal(answer.status, 503)
  const { error, ...rest } = answer.body
  assert.match(error, /^Could not run .*no-such-claude\.exe --version: .*ENOENT/)
  assert.deepEqual(rest, {
    models: [],
    cliVersion: null,
    cachedAt: null,
    source: 'error',
    durationMs: 0,
    totalCostUsd: 0,
    partial: false,
    probeErrors: [],
  })
})
