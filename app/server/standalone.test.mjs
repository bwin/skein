// The standalone server over real HTTP: which static files it gives out, which
// request bodies it takes, and what a message is answered when the CLI cannot
// be started. Everything it reads or writes is in a temp folder.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { sessionsApi } from '../shared/routes.mjs'
import { serverEnv } from './test-http.mjs'

const ROOT = serverEnv('skein-standalone-')
const DIST = path.join(ROOT, 'dist')
const CLI = process.env.CLAUDE_BIN
process.env.CLAUDE_PROJECTS_DIR = path.join(ROOT, 'projects')
process.env.SKEIN_ATTACHMENTS_DIR = path.join(ROOT, 'attachments')
fs.mkdirSync(path.join(DIST, 'assets'), { recursive: true })
fs.mkdirSync(path.join(ROOT, 'dist-old'))
fs.writeFileSync(path.join(DIST, 'index.html'), 'the page')
fs.writeFileSync(path.join(DIST, 'assets', 'app.js'), 'the script')
fs.writeFileSync(path.join(ROOT, 'secret.txt'), 'a secret')
fs.writeFileSync(path.join(ROOT, 'dist-old', 'secret.txt'), 'a secret')

// The projects folder is read from the environment when the module loads.
const { createSkeinServer } = await import('./standalone.mjs')
const { MAX_JSON_BODY_BYTES } = await import('./http-json.mjs')
const server = await createSkeinServer({ port: 0, staticDir: DIST, defaultCwd: ROOT })
test.after(() => server.close())

/**
 * One request. The path goes out as written: `fetch` would resolve the dots.
 * @param {string} method @param {string} url @param {string} [body] @param {string} [type]
 * @returns {Promise<{ status: number | undefined, text: string }>}
 */
function call(method, url, body, type = 'application/json') {
  return new Promise((resolve, reject) => {
    const headers = body === undefined ? {} : { 'content-type': type }
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: url, headers }, (res) => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => (text += chunk))
      res.on('end', () => resolve({ status: res.statusCode, text }))
    })
    req.on('error', reject)
    req.end(body)
  })
}

const post = async (/** @type {string} */ url, /** @type {unknown} */ body) => {
  const { status, text } = await call('POST', url, JSON.stringify(body))
  return { status, body: JSON.parse(text) }
}

test('files inside dist are given out; an unknown path is the page', async () => {
  assert.deepEqual(await call('GET', '/assets/app.js'), { status: 200, text: 'the script' })
  assert.deepEqual(await call('GET', '/some/route'), { status: 200, text: 'the page' })
})

test('a file outside dist is refused, however the path is written', async () => {
  const paths = ['/..%2fsecret.txt', '/assets%2f..%2f..%2fsecret.txt', '/..%2fdist-old%2fsecret.txt']
  if (process.platform === 'win32') paths.push('/..%5csecret.txt')
  for (const url of paths) {
    const { status, text } = await call('GET', url)
    assert.equal(status, 403, url)
    assert.equal(text.includes('a secret'), false, url)
  }
})

test('a JSON body over the limit is answered 413 with its text', async () => {
  const body = JSON.stringify({ text: 'x'.repeat(2 * MAX_JSON_BODY_BYTES) })
  const { status, text } = await call('POST', sessionsApi.send('no-such-session'), body)
  assert.equal(status, 413)
  assert.deepEqual(JSON.parse(text), { error: 'Request body is too large.' })
})

test('a JSON body of exactly the limit is read', async () => {
  const empty = JSON.stringify({ text: '' }).length
  const body = JSON.stringify({ text: 'x'.repeat(MAX_JSON_BODY_BYTES - empty) })
  assert.equal(body.length, MAX_JSON_BODY_BYTES)
  assert.equal((await call('POST', sessionsApi.send('no-such-session'), body)).status, 404)
})

test('a body that is not declared as JSON is refused unread', async () => {
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data']) {
    const { status, text } = await call('POST', sessionsApi.list(), '{"cwd":"."}', type)
    assert.equal(status, 415, type)
    assert.deepEqual(JSON.parse(text), { error: 'Use Content-Type: application/json.' })
  }
})

test('a CLI that cannot be started: the answer to the message says why', async () => {
  const refusal = { error: `Could not start ${CLI}: spawn ${CLI} ENOENT` }
  const { body } = await post(sessionsApi.list(), { cwd: ROOT })
  const id = body.session.id
  // Twice: a retry starts again and fails the same way.
  for (let turn = 0; turn < 2; turn += 1) {
    assert.deepEqual(await post(sessionsApi.send(id), { text: 'hello' }), { status: 409, body: refusal })
  }

  // Its file is not used up by it.
  const upload = await call('POST', sessionsApi.attachments(), 'note', 'text/plain')
  const file = JSON.parse(upload.text).id
  assert.deepEqual(await post(sessionsApi.send(id), { text: 'hello', attachments: [file] }), { status: 409, body: refusal })
  const { body: found } = await post(sessionsApi.attachmentLookup(), { ids: [file] })
  assert.equal(found.attachments[0].sessionId, null)
})
