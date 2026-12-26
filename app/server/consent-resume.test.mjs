// The project MCP gate when a saved session is resumed, over the HTTP send
// route with the fixture CLI stub: no process without a consent to exactly this
// .mcp.json, only the approved servers in the run's config, and no run config
// left behind by an earlier run. Temp folders only; no MCP server is run.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { SessionRegistry } from './session-registry.mjs'
import { createSessionsHttp } from './sessions-http.mjs'
import { useStubCli } from './stub-cli.mjs'
import {
  argOf,
  call,
  helloTranscript,
  replaceProcess,
  serverEnv,
  stopped,
  tempProject,
  writeTranscript,
} from './test-http.mjs'

const ID = 'a0b1c2d3-0000-4000-8000-0000000000ee'
const ROOT = serverEnv('skein-consent-resume-')
process.env.SKEIN_ATTACHMENTS_DIR = path.join(ROOT, 'attachments')

const MCP = {
  alpha: { command: 'alpha-server', args: ['--token', 'secret-a'] },
  beta: { command: 'beta-server' },
}
const sendUrl = `/api/sessions/${ID}/send`

/**
 * A saved session whose project has MCP servers, and the transport over it.
 * The run configs go under the system's temp folder; for this test that is
 * the project's own folder, so a test sees only its own configs.
 */
function saved(/** @type {import('node:test').TestContext} */ t) {
  const dir = tempProject(ROOT)
  for (const name of ['TEMP', 'TMP', 'TMPDIR']) process.env[name] = dir.root
  configRoot = path.join(dir.root, 'skein-mcp')
  writeTranscript(dir, ID, helloTranscript('default'))
  fs.writeFileSync(path.join(dir.cwd, '.mcp.json'), JSON.stringify({ mcpServers: MCP }))
  const registry = new SessionRegistry(dir.registryOptions)
  const http = createSessionsHttp(registry)
  t.after(() => http.close())
  return { registry, http, cwd: dir.cwd }
}

let configRoot = ''

/** The run config folders of the current test that exist now. */
const runConfigs = () => (fs.existsSync(configRoot) ? fs.readdirSync(configRoot).sort() : [])

/** What the consent sheet would offer for this folder: its hash. */
async function reviewed(/** @type {any} */ http, /** @type {string} */ cwd) {
  const { body } = await call(http, 'GET', `/api/sessions/mcp-consent?cwd=${encodeURIComponent(cwd)}`)
  return body.hash
}

/** The config file a process was started with, and the servers in it. */
function configOf(/** @type {string[]} */ args) {
  const file = argOf(args, '--mcp-config')
  return { file, servers: Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')).mcpServers) }
}

test('a resume without consent is a 428 naming the servers, and no process or run config exists', async (t) => {
  const spawns = useStubCli(t)
  const { registry, http } = saved(t)
  const { status, body } = await call(http, 'POST', sendUrl, { text: 'go' })
  assert.deepEqual([status, body.code], [428, 'mcp_consent_required'])
  assert.deepEqual(body.consent.servers.map((/** @type {any} */ s) => s.name), ['alpha', 'beta'])
  assert.equal(JSON.stringify(body).includes('secret-a'), false)
  assert.deepEqual([spawns.length, registry.records.size, runConfigs()], [0, 0, []])
})

test('a resume with a consent to another revision is a 409, and nothing starts', async (t) => {
  const spawns = useStubCli(t)
  const { registry, http } = saved(t)
  const { status, body } = await call(http, 'POST', sendUrl, { text: 'go', mcpConsent: { hash: 'e'.repeat(64), servers: ['beta'] } })
  assert.deepEqual([status, body.code], [409, 'mcp_consent_changed'])
  assert.deepEqual([spawns.length, registry.records.size, runConfigs()], [0, 0, []])
})

test('a resume with a matching consent starts with --resume and a config of only the approved servers', async (t) => {
  const spawns = useStubCli(t)
  const { registry, http, cwd } = saved(t)
  const hash = await reviewed(http, cwd)
  const { status } = await call(http, 'POST', sendUrl, { text: 'go', mcpConsent: { hash, servers: ['beta'] } })
  assert.equal(status, 200)
  assert.equal(spawns.length, 1)
  assert.equal(argOf(spawns[0], '--resume'), ID)
  assert.ok(spawns[0].includes('--strict-mcp-config'))
  const config = configOf(spawns[0])
  assert.deepEqual(config.servers, ['beta'])

  await stopped(registry.records.get(ID).live)
  assert.deepEqual([fs.existsSync(config.file), runConfigs()], [false, []])
})

test('a stopped session is refused again without consent, and its next run gets a fresh config', async (t) => {
  const spawns = useStubCli(t)
  const { registry, http, cwd } = saved(t)
  const hash = await reviewed(http, cwd)
  await call(http, 'POST', sendUrl, { text: 'go', mcpConsent: { hash, servers: ['beta'] } })
  const first = configOf(spawns[0])
  const { live } = registry.records.get(ID)
  await stopped(live)

  const refused = await call(http, 'POST', sendUrl, { text: 'again' })
  assert.deepEqual([refused.status, refused.body.code, spawns.length], [428, 'mcp_consent_required', 1])
  assert.equal(live.state.status, 'exited')

  await call(http, 'POST', sendUrl, { text: 'again', mcpConsent: { hash, servers: ['alpha', 'beta'] } })
  const second = configOf(spawns[1])
  assert.deepEqual(second.servers, ['alpha', 'beta'])
  assert.notEqual(second.file, first.file)
  assert.deepEqual([fs.existsSync(first.file), runConfigs()], [false, [path.basename(path.dirname(second.file))]])
  await stopped(live)
})

// A process that failed to spawn is in "error" before its close event comes,
// and the close is what removes its config. A resume in that moment must still
// leave only its own config.
test('a resume over a failed run whose close has not come yet removes that run\'s config', async (t) => {
  const starts = replaceProcess(t)
  const { registry, http, cwd } = saved(t)
  const hash = await reviewed(http, cwd)
  await call(http, 'POST', sendUrl, { text: 'go', mcpConsent: { hash, servers: ['beta'] } })
  const first = argOf(starts[0].mcpArgs, '--mcp-config')
  const { live } = registry.records.get(ID)
  live.state = { ...live.state, status: 'error' }

  await call(http, 'POST', sendUrl, { text: 'again', mcpConsent: { hash, servers: ['beta'] } })
  assert.equal(starts.length, 2)
  const second = argOf(starts[1].mcpArgs, '--mcp-config')
  assert.deepEqual([fs.existsSync(first), fs.existsSync(second)], [false, true])
  assert.deepEqual(runConfigs(), [path.basename(path.dirname(second))])
})
