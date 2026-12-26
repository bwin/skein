// The attachment routes and the send route over real HTTP, with a registry
// whose processes are replaced by a recorder. No CLI is started.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { LiveError } from './live-error.mjs'
import { SessionRegistry } from './session-registry.mjs'
import { createSessionsHttp } from './sessions-http.mjs'
import { AttachmentStore } from './attachments.mjs'
import { PNG, replaceProcess } from './test-http.mjs'
import { sessionsApi } from '../shared/routes.mjs'

/** Replace the process: starts and sends are recorded, `state.failSend` throws. */
function recordProcess(t) {
  const sends = []
  const state = { failSend: null }
  const starts = replaceProcess(t, function send(text, blocks) {
    if (state.failSend) throw state.failSend
    // What Claude is told must be true when it is told.
    for (const block of blocks ?? []) {
      const file = / at (.*)\]$/.exec(block.text ?? '')?.[1]
      if (file) assert.ok(fs.existsSync(file), file)
    }
    sends.push({ text, blocks })
  })
  return { starts, sends, state }
}

/**
 * One HTTP call against 127.0.0.1.
 * @returns {Promise<{ status: number, headers: any, bytes: Buffer, json: any }>}
 */
function request(port, method, url, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const raw = Buffer.isBuffer(body)
    const type = raw ? {} : { 'content-type': 'application/json' }
    const options = { port, host: '127.0.0.1', method, path: url, headers: { ...type, ...headers } }
    const req = http.request(options, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => {
        const bytes = Buffer.concat(chunks)
        const isJson = /json/.test(res.headers['content-type'] ?? '')
        const json = isJson ? JSON.parse(bytes.toString()) : null
        resolve({ status: res.statusCode ?? 0, headers: res.headers, bytes, json })
      })
    })
    req.on('error', reject)
    req.end(raw ? body : body === undefined ? undefined : JSON.stringify(body))
  })
}

/** `listen()` starts a server; a second call is another one on the same folder. */
function setup(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'skein-attach-http-')))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const root = path.join(dir, 'attachments')
  fs.mkdirSync(path.join(dir, 'projects'))

  const listen = async () => {
    const registry = new SessionRegistry({
      claudeBin: path.join(dir, 'no-such-claude.exe'),
      projectsDir: path.join(dir, 'projects'),
      defaultCwd: dir,
    })
    const transport = createSessionsHttp(registry, { attachments: new AttachmentStore({ root }) })
    const server = http.createServer((req, res) => void transport.handler(req, res))
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve(undefined))
    })
    const close = () => {
      transport.close()
      server.close()
      server.closeAllConnections()
    }
    t.after(close)
    const { port } = /** @type {import('node:net').AddressInfo} */ (server.address())
    const call = (method, url, body, headers) => request(port, method, url, body, headers)
    const upload = async (bytes = Buffer.from('hello'), type = 'text/plain', name = 'a b.txt') => {
      const answer = await call('POST', sessionsApi.attachments(), bytes, {
        'content-type': type,
        'x-skein-filename': encodeURIComponent(name),
      })
      assert.equal(answer.status, 200, JSON.stringify(answer.json))
      return answer.json
    }
    const create = async () => (await call('POST', sessionsApi.list(), { cwd: dir })).json.session.id
    return { call, upload, create, registry, port, close }
  }
  return { listen, root, ...recordProcess(t) }
}

test('upload and delete answer as before', async (t) => {
  const { call, upload } = await setup(t).listen()
  const entry = await upload()
  assert.deepEqual(entry, { id: entry.id, name: 'a b.txt', mime: 'text/plain', size: 5, kind: 'file' })
  assert.equal((await call('GET', sessionsApi.attachments())).status, 405)
  assert.equal((await call('GET', sessionsApi.attachment(entry.id))).status, 405)
  assert.deepEqual((await call('DELETE', sessionsApi.attachment(entry.id))).json, { ok: true, id: entry.id })
  assert.equal((await call('DELETE', sessionsApi.attachment(entry.id))).status, 404)
})

test('lookup tells what is known after a restart and leaves unknown ids out', async (t) => {
  const { listen } = setup(t)
  const first = await listen()
  const entry = await first.upload()
  first.close()
  const { call } = await listen()
  const url = sessionsApi.attachmentLookup()
  assert.equal(url, '/api/sessions/attachments/lookup')
  const answer = await call('POST', url, { ids: [randomUUID(), entry.id, '..', null] })
  assert.equal(answer.status, 200)
  assert.deepEqual(answer.json, { attachments: [{ ...entry, sessionId: null }] })
  assert.deepEqual((await call('POST', url, { ids: [] })).json, { attachments: [] })
  assert.equal((await call('POST', url, {})).status, 400)
  assert.equal((await call('POST', url, { ids: Array(1001).fill('x') })).status, 400)
  assert.equal((await call('GET', url)).status, 405)
  assert.equal((await call('POST', url, { ids: [] }, { 'sec-fetch-site': 'cross-site' })).status, 403)
})

test('the image route serves a raster image to the page and nothing else', async (t) => {
  const { call, upload, port } = await setup(t).listen()
  const image = await upload(PNG, 'image/png', 'p.png')
  const url = sessionsApi.attachmentImage(image.id)
  assert.equal(url, `/api/sessions/attachments/${image.id}/image`)
  // What a browser sends for an <img> in the page: no Origin header.
  const page = { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'image' }
  const ok = await call('GET', url, undefined, page)
  assert.equal(ok.status, 200)
  assert.deepEqual(ok.bytes, PNG)
  assert.equal(ok.headers['content-type'], 'image/png')
  assert.equal(ok.headers['content-length'], String(PNG.length))
  assert.equal(ok.headers['x-content-type-options'], 'nosniff')
  assert.equal(ok.headers['cross-origin-resource-policy'], 'same-origin')
  assert.equal(ok.headers['cache-control'], 'no-store')
  assert.equal(ok.headers['content-security-policy'], "default-src 'none'; sandbox")

  for (const headers of [
    { 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-site': 'same-site' },
    { origin: 'http://evil.example' },
    { origin: 'null' },
    { host: `evil.example:${port}` },
  ]) {
    const refused = await call('GET', url, undefined, headers)
    assert.equal(refused.status, 403, JSON.stringify(headers))
    assert.equal(refused.bytes.includes(PNG), false)
  }

  for (const [type, name] of [
    ['text/plain', 'a.txt'],
    ['text/html', 'a.html'],
    ['image/svg+xml', 'a.svg'],
    ['application/pdf', 'a.pdf'],
  ]) {
    const other = await upload(Buffer.from('<svg onload="x"/>'), type, name)
    assert.equal((await call('GET', sessionsApi.attachmentImage(other.id))).status, 404, type)
  }
  assert.equal((await call('GET', sessionsApi.attachmentImage(randomUUID()))).status, 404)
  for (const id of ['..%2F..', '..', '%2e%2e%5csecret']) {
    const odd = await call('GET', `/api/sessions/attachments/${id}/image`)
    assert.ok([400, 404].includes(odd.status), `${id}: ${odd.status}`)
  }
  assert.equal((await call('POST', url, {})).status, 405)
})

test('a file moves to its session on the first send and stays there over a restart', async (t) => {
  const { listen, root, starts, sends } = setup(t)
  const server = await listen()
  const a = await server.create()
  const b = await server.create()
  const entry = await server.upload()
  const send = (id, body) => server.call('POST', sessionsApi.send(id), body)

  const sent = await send(a, { text: 'look', attachments: [entry.id] })
  assert.equal(sent.status, 200, JSON.stringify(sent.json))
  const file = path.join(root, 'sessions', a, entry.id, `${entry.id}.txt`)
  assert.deepEqual(sends, [
    { text: 'look', blocks: [{ type: 'text', text: `[Attached file: a b.txt at ${file}]` }] },
  ])
  // Each process may read its own session's folder and nothing else.
  for (const [index, id] of [a, b].entries()) {
    const args = starts[index].mcpArgs
    const rules = args.filter((arg) => arg.startsWith('Read('))
    assert.equal(rules.length, 1)
    assert.ok(rules[0].endsWith(`/sessions/${id}/**)`), rules[0])
    assert.ok(!args.includes('--add-dir'))
  }

  assert.equal((await send(a, { text: 'again', attachments: [entry.id] })).status, 200)
  const refused = await send(b, { text: 'mine?', attachments: [entry.id] })
  assert.equal(refused.status, 409)
  assert.equal(refused.json.code, 'attachment_other_session')
  assert.equal(sends.length, 2)

  server.close()
  const next = await listen()
  const known = await next.call('POST', sessionsApi.attachmentLookup(), { ids: [entry.id] })
  assert.equal(known.json.attachments[0].sessionId, a)
  assert.equal(fs.readFileSync(file, 'utf8'), 'hello')
})

test('a refused send leaves its file unsent, and the retry works', async (t) => {
  const { listen, state, sends, starts } = setup(t)
  const { call, create, upload, registry } = await listen()
  const a = await create()
  const b = await create()
  const entry = await upload()
  const where = async () => {
    const answer = await call('POST', sessionsApi.attachmentLookup(), { ids: [entry.id] })
    return answer.json.attachments[0]?.sessionId
  }
  const body = { text: 'x', attachments: [entry.id] }
  const send = (id, payload = body) => call('POST', sessionsApi.send(id), payload)

  // Unknown session, unknown file: nothing starts and nothing moves.
  assert.equal((await send(randomUUID())).status, 404)
  assert.equal((await send('not-a-uuid')).status, 400)
  const unknown = await send(a, { text: 'x', attachments: [randomUUID()] })
  assert.equal(unknown.status, 400)
  assert.equal(unknown.json.code, 'attachment_unknown')
  assert.equal(await where(), null)
  assert.equal(starts.length, 2)

  // The project gate answers before the process starts.
  const attach = t.mock.method(registry, 'attach', async () => {
    throw new LiveError('consent', 428)
  })
  assert.equal((await send(a)).status, 428)
  assert.equal(await where(), null)
  attach.mock.restore()

  // The process is gone when the message is written: after the move.
  state.failSend = new LiveError('gone', 409)
  assert.equal((await send(a)).status, 409)
  assert.equal(await where(), null)
  state.failSend = null
  assert.equal((await send(b)).status, 200)
  assert.equal(await where(), b)
  assert.equal(sends.length, 1)
})

test('a text-only send is unchanged, also for a session id that is no UUID', async (t) => {
  const { call, registry } = await setup(t).listen()
  const send = t.mock.method(registry, 'send', async () => ({ ok: 1 }))
  const url = sessionsApi.send('old_session')
  assert.equal((await call('POST', url, { text: 'x' })).status, 200)
  assert.equal((await call('POST', url, { text: 'x', attachments: [] })).status, 200)
  assert.equal(send.mock.calls[0].arguments[2], null)
  assert.equal(send.mock.calls[1].arguments[2], null)
})

test('a transcript shows the size of a file that is still in the store', async (t) => {
  const { listen, root } = setup(t)
  const before = process.env.SKEIN_ATTACHMENTS_DIR
  process.env.SKEIN_ATTACHMENTS_DIR = root
  t.after(() => {
    if (before === undefined) delete process.env.SKEIN_ATTACHMENTS_DIR
    else process.env.SKEIN_ATTACHMENTS_DIR = before
  })
  const { call, create, upload, registry } = await listen()
  const id = await create()
  const entry = await upload()
  assert.equal((await call('POST', sessionsApi.send(id), { text: 'x', attachments: [entry.id] })).status, 200)

  const inStore = path.join(root, 'sessions', id, entry.id, `${entry.id}.txt`)
  const outside = path.join(path.dirname(root), 'outside.txt')
  fs.writeFileSync(outside, 'secret')
  const project = path.join(path.dirname(root), 'projects', 'p')
  fs.mkdirSync(project)
  const content = [inStore, outside].map((file) => ({ type: 'text', text: `[Attached file: n.txt at ${file}]` }))
  const line = { type: 'user', uuid: randomUUID(), sessionId: id, cwd: root, timestamp: '2026-11-21T09:00:20.000Z', message: { role: 'user', content } }
  fs.writeFileSync(path.join(project, `${id}.jsonl`), `${JSON.stringify(line)}\n`)
  await registry.index.scan()
  const { events } = (await call('GET', sessionsApi.session(id))).json
  const files = events.flatMap((item) => item.event.skein_attachments ?? [])
  assert.deepEqual(files.map((file) => file.size), [5, null])
})
