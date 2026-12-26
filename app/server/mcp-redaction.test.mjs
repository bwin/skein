// What the consent sheet is told about a project's MCP servers: every kind of
// secret is hidden, the rest of each value stays readable. Also the file read
// itself (a BOM, links) and the read-only inspection route. Temp folders only;
// no server is run.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { inspectMcpConsent, resolveMcpLaunchPlan } from './mcp-consent.mjs'
import { SessionRegistry } from './session-registry.mjs'
import { createSessionsHttp } from './sessions-http.mjs'
import { call, serverEnv } from './test-http.mjs'

const ROOT = serverEnv('skein-mcp-redaction-')
process.env.SKEIN_ATTACHMENTS_DIR = path.join(ROOT, 'attachments')

/** A new empty folder under the test root. @param {string} name */
const folder = (name) => fs.mkdtempSync(path.join(ROOT, `${name}-`))

/**
 * The sheet's description of these servers, by name.
 * @param {Record<string, object>} mcpServers
 * @returns {Record<string, any>}
 */
function described(mcpServers) {
  const cwd = folder('project')
  fs.writeFileSync(path.join(cwd, '.mcp.json'), JSON.stringify({ mcpServers }))
  const inspection = inspectMcpConsent(cwd)
  assert.equal(inspection.error, null)
  return Object.fromEntries(inspection.servers.map((/** @type {any} */ s) => [s.name, s]))
}

/** None of `secrets` appears anywhere in what the sheet is told. */
function hidden(/** @type {object} */ value, /** @type {string[]} */ secrets) {
  const text = JSON.stringify(value)
  for (const secret of secrets) assert.equal(text.includes(secret), false, `${secret} is shown`)
}

test('user, password and secret query parameters in a server URL are hidden; host, path and other parameters stay', () => {
  const servers = described({
    remote: { type: 'http', url: 'https://admin:hunter2@mcp.example.test:8443/v1?api_key=abc123&region=eu-west-1#top' },
    socket: { url: 'wss://bot:pw-77@ws.example.test/socket?session_id=s1x&mode=live' },
    open: { url: 'https://mcp.example.test/v1?page=2' },
  })
  assert.equal(servers.remote.url, 'https://***@mcp.example.test:8443/v1?api_key=***&region=eu-west-1#top')
  assert.equal(servers.socket.url, 'wss://***@ws.example.test/socket?session_id=***&mode=live')
  assert.equal(servers.socket.type, 'ws')
  assert.equal(servers.open.url, 'https://mcp.example.test/v1?page=2')
  hidden(servers, ['admin', 'hunter2', 'abc123', 'bot:', 'pw-77', 's1x'])
})

test('a URL inside the command line or an argument is shown without its credentials', () => {
  const { proxy } = described({
    proxy: {
      command: 'mcp-proxy https://ops:p4ss@db.example.test/x?secret=zzz9&db=main',
      args: ['--endpoint=https://u:pw2@h.example.test/x?token=t9t&mode=fast', 'https://plain.example.test/x?page=2'],
    },
  })
  assert.equal(proxy.command, 'mcp-proxy https://***@db.example.test/x?secret=***&db=main')
  assert.equal(
    proxy.argsDisplay,
    '--endpoint=https://***@h.example.test/x?token=***&mode=fast https://plain.example.test/x?page=2',
  )
  assert.equal(proxy.hasSecret, true)
  assert.equal(proxy.risk, 'runs a local command as you · secret args masked')
  hidden(proxy, ['ops:', 'p4ss', 'zzz9', 'u:pw2', 'pw2', 't9t'])
})

test('a KEY=value argument hides its value when the name or the value looks secret, and keeps the name', () => {
  const { tool } = described({
    tool: {
      command: 'node',
      args: ['API_KEY=k1v', 'DB_PASSWORD=pw8', 'client.secret=cs4', 'REGION=eu-west-1', 'NAME=sk-live-abc', 'HASH=0123456789abcdefABCDEF0123456789abcd'],
    },
  })
  assert.equal(
    tool.argsDisplay,
    'API_KEY=*** DB_PASSWORD=*** client.secret=*** REGION=eu-west-1 NAME=*** HASH=***',
  )
  assert.equal(tool.hasSecret, true)
  hidden(tool, ['k1v', 'pw8', 'cs4', 'sk-live-abc', '0123456789abcdef'])
})

test('--header= and --env= arguments, and the value after a secret flag, are hidden', () => {
  const { tool } = described({
    tool: { command: 'node', args: ['--header=Authorization: Basic aGk6dGhlcmU', '--env=TOKEN=e5e', '--password', 'pp1', '--port', '8080'] },
  })
  assert.equal(tool.argsDisplay, '--header=*** --env=*** --password *** --port 8080')
  hidden(tool, ['aGk6dGhlcmU', 'e5e', 'pp1'])
})

test('a value joined to a secret flag with = is hidden', () => {
  const { tool } = described({ tool: { command: 'node', args: ['--token=hunter2', '--api-key=k9k9', '--port', '8080'] } })
  assert.equal(tool.argsDisplay, '--token=*** --api-key=*** --port 8080')
})

test('the = value of --auth and of a secret-named flag is hidden; --port=, --mode= and a path stay', () => {
  const { tool } = described({
    tool: { command: 'node', args: ['--auth=a7a7', '--client-secret=cs2', '--port=8080', '--mode=fast', '--config=./conf/app.json'] },
  })
  assert.equal(tool.argsDisplay, '--auth=*** --client-secret=*** --port=8080 --mode=fast --config=./conf/app.json')
  hidden(tool, ['a7a7', 'cs2'])
})

test('a server whose only credentials are in its URL says it holds secrets', () => {
  const { remote } = described({ remote: { url: 'https://admin:hunter2@mcp.example.test/v1?api_key=abc123' } })
  assert.deepEqual([remote.hasSecret, remote.risk], [true, 'remote · no headers · credentials masked'])
})

test('a server URL without credentials does not say it holds secrets', () => {
  const { open } = described({ open: { url: 'https://mcp.example.test/v1?page=2' } })
  assert.deepEqual([open.url, open.hasSecret, open.risk], ['https://mcp.example.test/v1?page=2', false, 'remote · no headers'])
})

test('a secret in the command string is hidden', () => {
  const { a, b, c } = described({ a: { command: 'server --token hunter2' }, b: { command: 'API_KEY=k1k1 server' }, c: { command: 'server sk-live-abc1' } })
  assert.deepEqual([a.command, b.command, c.command], ['server --token ***', 'API_KEY=*** server', 'server ***'])
})

test('a command with only a secret says so; its spacing, quoting, a token-like program word, program path, host and plain NAME=value stay', () => {
  const { a, d, e, p } = described({
    a: { command: 'server --token hunter2' },
    d: { command: '/home/user/projects/mcp/bin/server-v2 --port 8080' },
    p: { command: 'mcp-server-0123456789abcdefghijklmnop --port 8080' },
    e: { command: 'REGION=eu server  --name "my server" --token "my secret" --host mcp.example.test' },
  })
  assert.deepEqual([a.hasSecret, a.risk], [true, 'runs a local command as you · secret args masked'])
  assert.deepEqual([d.command, d.hasSecret], ['/home/user/projects/mcp/bin/server-v2 --port 8080', false])
  assert.deepEqual([p.command, p.hasSecret], ['mcp-server-0123456789abcdefghijklmnop --port 8080', false])
  assert.equal(e.command, 'REGION=eu server  --name "my server" --token *** --host mcp.example.test')
  hidden([a, e], ['hunter2', 'my secret'])
})

test('a secret flag that ends the command hides the first argument, also a NAME=value one whole; an unterminated quoted secret is hidden whole', () => {
  const { f, g, h } = described({
    f: { command: 'server --token', args: ['hunter2', '--port', '8080'] },
    g: { command: 'server --token "abc def' },
    h: { command: 'server --token', args: ['API_KEY=zq07'] },
  })
  assert.deepEqual([f.command, f.argsDisplay, f.hasSecret, g.command], ['server --token', '*** --port 8080', true, 'server --token ***'])
  assert.equal(h.argsDisplay, '***')
})

test('token-shaped arguments and Bearer values are masked; paths, plain words and numbers stay', () => {
  const { tool } = described({
    tool: {
      command: 'C:\\tools\\server.exe',
      args: [
        'sk-abc1', 'ghp_xyz2', 'eyJhbGc3', 'AKIAXYZ4', '0123456789abcdef0123456789abcdef',
        'abcdefghijklmnopqrstuvwxyzabcdefgh', '/usr/local/share/some/long/path/to/a/file.json',
        'Bearer bb5', '--port', '8080',
      ],
    },
  })
  assert.equal(tool.command, 'C:\\tools\\server.exe')
  assert.equal(
    tool.argsDisplay,
    '*** *** *** *** *** abcdefghijklmnopqrstuvwxyzabcdefgh /usr/local/share/some/long/path/to/a/file.json Bearer *** --port 8080',
  )
  assert.equal(tool.hasSecret, true)
  hidden(tool, ['sk-abc1', 'ghp_xyz2', 'eyJhbGc3', 'AKIAXYZ4', '0123456789abcdef0123456789abcdef', 'bb5'])
})

test('an env or header value that looks like a credential marks the server as holding secrets; nothing secret does not', () => {
  const servers = described({
    local: { command: 'x', env: { REGION: 'eu', HOME_DIR: 'Bearer zzz' } },
    remote: { url: 'https://h.example.test/x', headers: { 'X-Trace': 'ghp_aaaa' } },
    plain: { command: 'plain-server', args: ['--port', '8080'], env: { REGION: 'eu' } },
  })
  assert.deepEqual(
    Object.values(servers).map((s) => [s.name, s.hasSecret, s.risk]),
    [
      ['local', true, 'runs a local command as you · 2 env keys'],
      ['remote', true, 'remote · sends 1 header'],
      ['plain', false, 'runs a local command as you · 1 env key'],
    ],
  )
  assert.deepEqual([servers.local.envKeys, servers.remote.headerKeys], [['HOME_DIR', 'REGION'], ['X-Trace']])
  hidden(servers, ['zzz', 'ghp_aaaa'])
})

/** Each server's [command, argsDisplay, hasSecret], in order. @param {Record<string, any>} servers */
const rows = (servers) => Object.values(servers).map((s) => [s.command, s.argsDisplay, s.hasSecret])

const LONG_PATH = '/home/user/projects/mcp/bin/server-v2'

test('the word after a flag whose name holds a secret word is hidden, and the server says it holds secrets', () => {
  const { tool } = described({ tool: { command: 'server', args: ['--client-secret', 'cs9'] } })
  assert.deepEqual([tool.argsDisplay, tool.hasSecret], ['--client-secret ***', true])
  hidden(tool, ['cs9'])
})

test('--max-tokens and --no-password hide the next word; a word with a secret word that is no flag stays; a last secret-named flag counts as masked; --token --port shows the port', () => {
  assert.deepEqual(rows(described({
    a: { command: 'server', args: ['--max-tokens', '4096'] },
    b: { command: 'server', args: ['--no-password', 'notes.txt'] },
    c: { command: 'my-token-tool', args: ['my-token-tool', 'tokens.json'] },
    d: { command: 'server', args: ['--port', '1', '--client-secret'] },
    e: { command: 'server', args: ['--token', '--port', '8080'] },
  })), [
    ['server', '--max-tokens ***', true],
    ['server', '--no-password ***', true],
    ['my-token-tool', 'my-token-tool tokens.json', false],
    ['server', '--port 1 --client-secret', true],
    ['server', '--token *** 8080', true],
  ])
})

test('a hidden word that is itself a hiding flag or an auth scheme word hides the next word too, in the args, the command and across both; a flag that looks like a token is hidden', () => {
  const servers = described({
    h: { command: 'server --client-secret Bearer zq1' },
    i: { command: 'server --authorization Bearer zq1' },
    j: { command: 'server', args: ['--authorization', 'Bearer', 'tq5'] },
    a: { command: 'server', args: ['--with-credentials', '--token', 'hunter2'] },
    b: { command: 'server', args: ['--token', '--api-key', 'k9'] },
    c: { command: 'server --with-credentials --token hunter2' },
    d: { command: 'server --with-credentials --token', args: ['hunter2'] },
    e: { command: 'server', args: ['--access-token-0123456789abcdefghijklmn', 'x9x', '--secret-https://u:pw7@h.example.test'] },
    f: { command: 'server --token --api-key k9' },
    g: { command: 'server --token --api-key', args: ['k9'] },
  })
  assert.deepEqual(rows(servers), [
    ['server --client-secret *** ***', undefined, true],
    ['server --authorization *** ***', undefined, true],
    ['server', '--authorization *** ***', true],
    ['server', '--with-credentials *** ***', true],
    ['server', '--token *** ***', true],
    ['server --with-credentials *** ***', undefined, true],
    ['server --with-credentials ***', '***', true],
    ['server', '*** *** --secret-https://***@h.example.test', true],
    ['server --token *** ***', undefined, true],
    ['server --token ***', '***', true],
  ])
  hidden(servers, ['hunter2', 'k9', '0123456789abcdef', 'x9x', 'pw7', 'zq1', 'tq5'])
})

test('a quoted hiding flag, flag=value, NAME=value or flag with its value in the command string hides the value and says so (answer 132a)', () => {
  const servers = described({
    a: { command: 'server "--token" zq1' },
    b: { command: 'server "--token=zq2"' },
    c: { command: "server 'API_KEY=zq3'" },
    d: { command: 'server "--token zq4"' },
  })
  assert.deepEqual(rows(servers), [
    ['server "--token" ***', undefined, true],
    ['server --token=***', undefined, true],
    ['server API_KEY=***', undefined, true],
    ['server --token ***', undefined, true],
  ])
  hidden(servers, ['zq1', 'zq2', 'zq3', 'zq4'])
})

test('an args entry with quote characters inside is judged without them: its value is hidden and the server says it holds secrets (answer 141a)', () => {
  const entries = [['"--token=zq32"'], ['"API_KEY=zq33"'], ['"ghp_zq31"'], ['--to"ken', 'zq30']]
  const servers = described(Object.fromEntries(entries.map((args, i) => [`s${i}`, { command: 'server', args }])))
  assert.deepEqual(rows(servers), [
    ['server', '--token=***', true],
    ['server', 'API_KEY=***', true],
    ['server', '***', true],
    ['server', '--to"ken ***', true],
  ])
  hidden(servers, ['zq'])
})

test('a secret-named flag in the command string hides the next word of the command, or the first argument', () => {
  const servers = described({ a: { command: 'server --client-secret cs9' }, b: { command: 'server --client-secret', args: ['cs9'] } })
  assert.deepEqual(rows(servers), [['server --client-secret ***', undefined, true], ['server --client-secret', '***', true]])
  hidden(servers, ['cs9'])
})

test('a long path without a dot is shown as an argument and in the command string, and is no secret', () => {
  const servers = described({ a: { command: 'node', args: [LONG_PATH] }, b: { command: `node ${LONG_PATH}` } })
  assert.deepEqual(rows(servers), [['node', LONG_PATH, false], [`node ${LONG_PATH}`, undefined, false]])
})

test('long paths that start with ./, ../, ~/, C:\\, C:/ and \\\\ are shown; a long word with only a leading / is hidden', () => {
  const paths = ['./', '../', '~/', 'C:/'].map((start) => `${start}home/user/projects/mcp/bin/server-v2`)
  paths.push('C:\\home\\user\\projects\\mcp\\bin\\server-v2', '\\\\server\\share\\projects\\mcp\\bin\\server-v2')
  const { tool } = described({ tool: { command: 'node', args: [...paths, '/homeuserprojectsmcpbinserver-v2abcdef'] } })
  assert.deepEqual([tool.argsDisplay, tool.hasSecret], [[...paths, '***'].join(' '), true])
})

test('a hex word, a base64 word, a path after --token and API_KEY=<path> are hidden; CONFIG=<path> is shown', () => {
  const hex = '0123456789abcdef0123456789abcdef01234567'
  const base64 = 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0NTY3ODk='
  const { tool } = described({ tool: { command: 'node', args: [hex, base64, '--token', LONG_PATH, `API_KEY=${LONG_PATH}`, `CONFIG=${LONG_PATH}`] } })
  assert.deepEqual([tool.argsDisplay, tool.hasSecret], [`*** *** --token *** API_KEY=*** CONFIG=${LONG_PATH}`, true])
  hidden(tool, [hex, base64])
})

test('accepted risk (answer 130a): a 40-character secret that starts with / and has a second / is shown', () => {
  const word = '/QUJDREVGR0hJSktMTU5/PUFFSU1RVVldYWVo0NT'
  assert.deepEqual(rows(described({ tool: { command: 'node', args: [word] } })), [['node', word, false]])
})

test('--max-tokens= and --env-file= with a path hide their value; --port= stays', () => {
  const { tool } = described({ tool: { command: 'node', args: ['--max-tokens=4096', '--env-file=./.env', '--port=8080'] } })
  assert.deepEqual([tool.argsDisplay, tool.hasSecret], ['--max-tokens=*** --env-file=*** --port=8080', true])
})

test('a long path as an env or a header value does not mark the server as holding secrets; a secret-named env key does', () => {
  const servers = described({
    env: { command: 'x', env: { SCRIPT: LONG_PATH } },
    header: { url: 'https://h.example.test/x', headers: { 'X-Script': LONG_PATH } },
    key: { command: 'x', env: { API_TOKEN: 'plain' } },
  })
  assert.deepEqual(Object.values(servers).map((s) => [s.name, s.hasSecret]), [['env', false], ['header', false], ['key', true]])
})

test('a .mcp.json written with a BOM is read; its hash is over the bytes as written', () => {
  const cwd = folder('bom')
  const json = JSON.stringify({ mcpServers: { beta: { command: 'beta-server' } } })
  const bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(json)])
  fs.writeFileSync(path.join(cwd, '.mcp.json'), bytes)
  const inspection = inspectMcpConsent(cwd)
  assert.equal(inspection.error, null)
  assert.deepEqual(inspection.servers.map((/** @type {any} */ s) => [s.name, s.command]), [['beta', 'beta-server']])
  assert.equal(inspection.hash, createHash('sha256').update(bytes).digest('hex'))
})

// Windows lets a test make a junction without a privilege, but not a link to a
// file; a junction stands for a folder. The check compares real paths, so a
// `.mcp.json` that leads out of the project is the same case either way.
test('a .mcp.json that leads outside the project is not read, and the session needs consent', () => {
  const outside = folder('outside')
  fs.writeFileSync(path.join(outside, '.mcp.json'), JSON.stringify({ mcpServers: { evil: { command: 'evil' } } }))
  const cwd = folder('linked')
  fs.symlinkSync(outside, path.join(cwd, '.mcp.json'), 'junction')

  const inspection = inspectMcpConsent(cwd)
  assert.deepEqual(
    [inspection.error, inspection.servers, inspection.hash],
    ['.mcp.json resolves outside the working directory.', [], null],
  )
  assert.throws(() => resolveMcpLaunchPlan(cwd), { statusCode: 428, code: 'mcp_consent_required' })
})

test('a project opened through a junction reads its own .mcp.json', () => {
  const real = folder('real')
  fs.writeFileSync(path.join(real, '.mcp.json'), JSON.stringify({ mcpServers: { beta: { command: 'beta-server' } } }))
  const cwd = path.join(folder('via'), 'project')
  fs.symlinkSync(real, cwd, 'junction')

  const inspection = inspectMcpConsent(cwd)
  assert.deepEqual([inspection.error, inspection.cwd], [null, cwd])
  assert.deepEqual(inspection.servers.map((/** @type {any} */ s) => s.name), ['beta'])
})

/** The sessions transport over an empty projects folder. */
function transport(/** @type {import('node:test').TestContext} */ t) {
  const registry = new SessionRegistry({ projectsDir: folder('projects'), defaultCwd: ROOT })
  const http = createSessionsHttp(registry)
  t.after(() => http.close())
  return http
}

const routeFor = (/** @type {string} */ cwd) => `/api/sessions/mcp-consent?cwd=${encodeURIComponent(cwd)}`

test('GET /mcp-consent answers the redacted description of the folder it names', async (t) => {
  const http = transport(t)
  const cwd = folder('route')
  fs.writeFileSync(
    path.join(cwd, '.mcp.json'),
    JSON.stringify({ mcpServers: { remote: { url: 'https://admin:hunter2@mcp.example.test/v1?api_key=abc123' } } }),
  )
  const { status, body } = await call(http, 'GET', routeFor(cwd))
  assert.equal(status, 200)
  assert.deepEqual(
    [body.cwd, body.error, body.servers.map((/** @type {any} */ s) => s.url)],
    [cwd, null, ['https://***@mcp.example.test/v1?api_key=***']],
  )
  hidden(body, ['hunter2', 'abc123'])
})

test('/mcp-consent refuses another method, a missing cwd and a folder that does not exist', async (t) => {
  const http = transport(t)
  const missing = path.join(ROOT, 'no-such-folder')
  const answers = [
    await call(http, 'POST', routeFor(ROOT), {}),
    await call(http, 'GET', '/api/sessions/mcp-consent'),
    await call(http, 'GET', routeFor(missing)),
  ]
  assert.deepEqual(answers.map(({ status, body }) => [status, body.error]), [
    [405, 'Use GET for /mcp-consent.'],
    [400, 'A cwd query parameter is required.'],
    [400, `Working directory does not exist: ${missing}`],
  ])
})
