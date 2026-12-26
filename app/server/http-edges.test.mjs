// The edges of the loopback HTTP layer: which hosts and origins the guard lets
// through, a request body that is not JSON, and what the standalone server
// answers outside the sessions API (no build, an unknown /api path, a method
// other than GET or HEAD, a HEAD request, a NUL in the path). Everything it
// reads or writes is in a temp folder.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { assertLocalRequest, hostnameOf } from './local-guard.mjs'
import { fakeRequest, serverEnv } from './test-http.mjs'
import { sessionsApi } from '../shared/routes.mjs'

const ROOT = serverEnv('skein-http-edges-')
process.env.SKEIN_ATTACHMENTS_DIR = path.join(ROOT, 'attachments')
process.env.CLAUDE_PROJECTS_DIR = path.join(ROOT, 'projects')
const BUILT = path.join(ROOT, 'built')
fs.mkdirSync(BUILT)
fs.writeFileSync(path.join(BUILT, 'index.html'), '<!doctype html><title>app</title>')
fs.writeFileSync(path.join(BUILT, 'robots.txt'), 'User-agent: *')

// The projects folder is read from the environment when the module loads.
const { createSkeinServer } = await import('./standalone.mjs')
const server = await createSkeinServer({ port: 0, staticDir: BUILT, defaultCwd: ROOT })
test.after(() => server.close())

/** @param {string} url @param {RequestInit} [init] */
const at = (url, init) => fetch(new URL(url, server.url), init)

/**
 * A request as the guard sees it, from a page over http, or https when `secure`.
 * @param {Record<string, string>} headers @param {boolean} [secure]
 */
function from(headers, secure = false) {
  const req = fakeRequest('GET', sessionsApi.list(), undefined, headers)
  req.socket.encrypted = secure
  return req
}

test('the host name drops its port, is lower case and keeps an IPv6 literal in brackets', () => {
  assert.deepEqual(
    ['[::1]:4173', '[::1]', 'LocalHost:5173', '127.0.0.1', '[::1', ' ', undefined].map(hostnameOf),
    ['[::1]', '[::1]', 'localhost', '127.0.0.1', '[::1', '', ''],
  )
})

test('loopback hosts are accepted, with an origin of the same scheme, host and port', () => {
  const accepted = [
    { host: 'localhost' },
    { host: 'localhost:5173', origin: 'http://localhost:5173', 'sec-fetch-site': 'same-origin' },
    { host: '127.0.0.1:4173', 'sec-fetch-site': 'none' },
    { host: '[::1]:4173', origin: 'http://[::1]:4173' },
    { host: '[::1]' },
  ]
  for (const headers of accepted) assert.doesNotThrow(() => assertLocalRequest(from(headers)), JSON.stringify(headers))
  assert.doesNotThrow(() => assertLocalRequest(from({ host: '127.0.0.1:4173', origin: 'https://127.0.0.1:4173' }, true)))
})

test('another host, another site, another port, another scheme and a null origin are refused 403', () => {
  const loopback = 'Skein accepts loopback requests only.'
  const crossOrigin = 'Cross-origin request rejected.'
  /** @type {Array<[Record<string, string>, boolean, string]>} */
  const refused = [
    [{ host: 'example.com' }, false, loopback],
    [{ host: 'localhost.example.com:4173' }, false, loopback],
    [{ host: '127.0.0.2:4173' }, false, loopback],
    [{ host: '[::1:4173' }, false, loopback],
    [{ host: '' }, false, loopback],
    [{ 'sec-fetch-site': 'same-site' }, false, 'Cross-site request rejected.'],
    [{ origin: 'http://127.0.0.1:9999' }, false, crossOrigin],
    [{ origin: 'http://localhost:4173' }, false, crossOrigin],
    [{ origin: 'https://127.0.0.1:4173' }, false, crossOrigin],
    [{ origin: 'http://127.0.0.1:4173' }, true, crossOrigin],
    [{ origin: 'null' }, false, crossOrigin],
  ]
  for (const [headers, secure, message] of refused) {
    assert.throws(() => assertLocalRequest(from(headers, secure)), { name: 'LiveError', statusCode: 403, message }, JSON.stringify(headers))
  }
})

test('a body that is not valid JSON is refused 400 and creates nothing', async () => {
  const json = { 'content-type': 'application/json' }
  for (const [url, body] of [[sessionsApi.list(), '{"cwd": '], [sessionsApi.send('no-such-session'), 'text=hello']]) {
    const answer = await at(url, { method: 'POST', headers: json, body })
    assert.equal(answer.status, 400, url)
    assert.deepEqual(await answer.json(), { error: 'Request body is not valid JSON.' })
  }
  const listed = /** @type {any} */ (await (await at(sessionsApi.list())).json())
  assert.deepEqual(listed.sessions, [])
})

test('an unknown /api path is 404 with its path, whatever the method', async () => {
  for (const [method, url] of [['GET', '/api/nothing'], ['DELETE', '/api/other/thing']]) {
    const answer = await at(url, { method })
    assert.equal(answer.status, 404, url)
    assert.deepEqual(await answer.json(), { error: `Unknown API endpoint: ${url}` })
  }
})

test('outside /api a method other than GET or HEAD is 405 and names both', async () => {
  for (const [method, url] of [['POST', '/'], ['PUT', '/robots.txt'], ['DELETE', '/some/route']]) {
    const answer = await at(url, { method })
    assert.equal(answer.status, 405, `${method} ${url}`)
    assert.equal(answer.headers.get('allow'), 'GET, HEAD')
    assert.equal(await answer.text(), 'Use GET or HEAD.')
  }
})

test('HEAD answers a file\'s headers without its body, and the page\'s for any other path', async () => {
  const file = await at('/robots.txt', { method: 'HEAD' })
  assert.equal(file.status, 200)
  assert.equal(file.headers.get('content-type'), 'text/plain; charset=utf-8')
  assert.equal(file.headers.get('content-length'), String('User-agent: *'.length))
  assert.equal(await file.text(), '')
  const page = await at('/a/route', { method: 'HEAD' })
  assert.equal(page.status, 200)
  assert.deepEqual([page.headers.get('content-type'), page.headers.get('cache-control')], ['text/html; charset=utf-8', 'no-store'])
})

test('a path with a NUL in it is refused 400', async () => {
  const answer = await at('/robots%00.txt')
  assert.equal(answer.status, 400)
  assert.deepEqual(await answer.json(), { error: 'Invalid path.' })
})

test('without a built index.html the server does not start and says which file is missing', async () => {
  const empty = fs.mkdtempSync(path.join(ROOT, 'no-build-'))
  const outcome = await createSkeinServer({ port: 0, staticDir: empty, defaultCwd: ROOT }).then(
    async (started) => {
      await started.close()
      return 'started'
    },
    (/** @type {unknown} */ error) => error,
  )
  assert.ok(outcome instanceof Error, String(outcome))
  assert.equal(outcome.message, `The built app is missing: ${path.join(empty, 'index.html')}. Run "npm run build" first.`)
})
