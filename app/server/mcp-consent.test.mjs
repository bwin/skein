// The check that stands before a project's `.mcp.json`: no server of it starts
// without a consent to exactly this file. Temp folders only; no server is run.
import test from 'node:test'
import assert from 'node:assert/strict'
import nodeFs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import path from 'node:path'
import { inspectMcpConsent, resolveMcpLaunchPlan } from './mcp-consent.mjs'
import { SessionRegistry } from './session-registry.mjs'
import { useStubCli } from './stub-cli.mjs'
import { serverEnv, stopped } from './test-http.mjs'

const fs = nodeFs
const ROOT = serverEnv('skein-mcp-test-')
// The module keeps its configs under the system's temp folder; here that is ours.
for (const name of ['TEMP', 'TMP', 'TMPDIR']) process.env[name] = ROOT
process.env.SKEIN_ATTACHMENTS_DIR = path.join(ROOT, 'attachments')

const SERVERS = {
  alpha: { command: 'alpha-server', args: ['--token', 'secret-a'], env: { KEY: 'secret-env' } },
  beta: { command: 'beta-server' },
  gamma: { type: 'http', url: 'https://example.test/mcp', headers: { Authorization: 'Bearer secret-c' } },
}

/** A project folder with the given servers, or without the file. */
function project(/** @type {object | null} */ servers = SERVERS) {
  const cwd = fs.mkdtempSync(path.join(ROOT, 'project-'))
  if (servers) write(cwd, servers)
  return cwd
}

const write = (/** @type {string} */ cwd, /** @type {object} */ servers) =>
  fs.writeFileSync(path.join(cwd, '.mcp.json'), JSON.stringify({ mcpServers: servers }))

const hashOf = (/** @type {string} */ cwd) => inspectMcpConsent(cwd).hash

/** The run folders that exist now; every test leaves none. */
function configs() {
  const dir = path.join(ROOT, 'skein-mcp')
  return fs.existsSync(dir) ? fs.readdirSync(dir) : []
}

const refused = (/** @type {string} */ cwd, /** @type {any} */ consent, /** @type {object} */ error) => {
  assert.throws(() => resolveMcpLaunchPlan(cwd, consent), error)
  assert.deepEqual(configs(), [])
}

test('a project without servers needs no consent and gets no flags', () => {
  for (const servers of [null, {}]) {
    const { args, selected } = resolveMcpLaunchPlan(project(servers))
    assert.deepEqual([args, selected], [[], []])
  }
})

test('no consent is a 428 that describes the servers without their secrets', () => {
  const cwd = project()
  refused(cwd, null, (/** @type {any} */ error) => {
    assert.deepEqual([error.statusCode, error.code], [428, 'mcp_consent_required'])
    assert.deepEqual(error.consent.servers.map((/** @type {any} */ s) => s.name), ['alpha', 'beta', 'gamma'])
    assert.doesNotMatch(JSON.stringify(error.consent), /secret-/)
    return true
  })
  // A file that cannot be read as servers is not "no servers".
  fs.writeFileSync(path.join(cwd, '.mcp.json'), '{ broken')
  refused(cwd, null, { statusCode: 428 })
})

test('a wrong hash, and a file changed after the review, are refused', () => {
  const cwd = project()
  const changed = { statusCode: 409, code: 'mcp_consent_changed' }
  refused(cwd, { hash: 'f'.repeat(64), servers: ['beta'] }, changed)
  refused(cwd, { hash: null, servers: ['beta'] }, changed)

  const reviewed = hashOf(cwd)
  write(cwd, { ...SERVERS, beta: { command: 'something-else' } })
  refused(cwd, { hash: reviewed, servers: ['beta'] }, (/** @type {any} */ error) => {
    assert.deepEqual([error.statusCode, error.code], [409, 'mcp_consent_changed'])
    // The refusal carries what is to be reviewed now.
    assert.equal(error.consent.hash, hashOf(cwd))
    assert.equal(error.consent.servers[1].command, 'something-else')
    return true
  })
})

test('a file that changes between the check and the start is refused', (t) => {
  const cwd = project()
  const consent = { hash: hashOf(cwd), servers: ['beta'] }
  const real = nodeFs.readFileSync
  let reads = 0
  t.mock.method(nodeFs, 'readFileSync', (/** @type {any[]} */ ...args) => {
    if (String(args[0]).endsWith('.mcp.json') && (reads += 1) === 2) {
      write(cwd, { beta: { command: 'swapped-in' } })
    }
    return /** @type {any} */ (real)(...args)
  })
  syncBuiltinESMExports()
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
  refused(cwd, consent, { statusCode: 409, code: 'mcp_consent_changed' })
})

test('an unknown name and a malformed consent are a 400', () => {
  const cwd = project()
  const hash = hashOf(cwd)
  refused(cwd, { hash, servers: ['beta', 'delta'] }, { statusCode: 400, message: /not defined in \.mcp\.json: delta/ })
  for (const consent of ['yes', { hash }, { hash, servers: [7] }, { servers: ['beta'] }]) {
    refused(cwd, consent, { statusCode: 400 })
  }
})

test('a selection starts only the selected servers, with their full definitions', () => {
  const cwd = project()
  const plan = resolveMcpLaunchPlan(cwd, { hash: hashOf(cwd), servers: ['gamma', 'alpha'] })
  const [strict, flag, file, ...rest] = plan.args
  assert.deepEqual([strict, flag, rest], ['--strict-mcp-config', '--mcp-config', []])
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), {
    mcpServers: { alpha: SERVERS.alpha, gamma: SERVERS.gamma },
  })
  assert.deepEqual(plan.selected, ['alpha', 'gamma'])

  plan.cleanup()
  plan.cleanup()
  assert.deepEqual(configs(), [])
})

test('an empty selection starts no server at all', () => {
  const cwd = project()
  const plan = resolveMcpLaunchPlan(cwd, { hash: hashOf(cwd), servers: [] })
  assert.deepEqual([plan.args, plan.selected], [['--strict-mcp-config'], []])
  assert.deepEqual(configs(), [])
})

test('a session: nothing starts before the consent, and its config goes with the process', async (t) => {
  const spawns = useStubCli(t)
  const cwd = project()
  const registry = new SessionRegistry({ projectsDir: path.join(ROOT, 'projects'), defaultCwd: cwd })
  t.after(() => registry.dispose())

  await assert.rejects(registry.create({ cwd }), { statusCode: 428 })
  assert.deepEqual([spawns.length, registry.records.size], [0, 0])

  const { session } = await registry.create({ cwd, mcpConsent: { hash: hashOf(cwd), servers: ['beta'] } })
  const args = spawns[0]
  const file = args[args.indexOf('--mcp-config') + 1]
  assert.ok(args.includes('--strict-mcp-config'))
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')).mcpServers), ['beta'])

  await stopped(registry.records.get(session.id).live)
  assert.equal(fs.existsSync(file), false)
  assert.deepEqual(configs(), [])
})
