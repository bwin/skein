// The global event stream of the sessions transport as a client receives it,
// served on loopback, with the fixture CLI stub in place of `claude`: its
// frames and their order, a client that goes away, a transport that closes,
// an interrupt over HTTP and an error that is not a refusal.
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import http from 'node:http'
import path from 'node:path'
import { SessionRegistry } from './session-registry.mjs'
import { createSessionsHttp } from './sessions-http.mjs'
import { once, useStubCli } from './stub-cli.mjs'
import { call, exited, fakeRequest, fakeResponse, replaceProcess, serverEnv, stopped, tempProject } from './test-http.mjs'
import { sessionsApi } from '../shared/routes.mjs'

const ROOT = serverEnv('skein-sessions-stream-')
process.env.SKEIN_ATTACHMENTS_DIR = path.join(ROOT, 'attachments')

/** A registry over a temp project and its transport, served on loopback until the test ends. */
async function served(/** @type {import('node:test').TestContext} */ t) {
  const dir = tempProject(ROOT)
  const registry = new SessionRegistry(dir.registryOptions)
  const transport = createSessionsHttp(registry)
  const server = http.createServer((req, res) => void transport.handler(req, res))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(null)))
  t.after(() => {
    transport.close()
    server.closeAllConnections()
    return new Promise((resolve) => server.close(resolve))
  })
  const address = /** @type {import('node:net').AddressInfo} */ (server.address())
  /** @param {string} url @param {unknown} [body] */
  const post = async (url, body = {}) => {
    const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    const answer = await fetch(`http://127.0.0.1:${address.port}${url}`, init)
    return { status: answer.status, body: /** @type {any} */ (await answer.json()) }
  }
  return { registry, transport, cwd: dir.cwd, port: address.port, post }
}

/**
 * Open the event stream. `blocks` are the raw blocks, `frames` the parsed
 * `data:` frames, both in arrival order; `frame(test)` is the first frame that
 * passes, now or later; `ended` emits `end` when the server ends the stream.
 * @param {import('node:test').TestContext} t @param {number} port
 */
async function subscribe(t, port) {
  const abort = new AbortController()
  t.after(() => abort.abort())
  const response = await fetch(`http://127.0.0.1:${port}${sessionsApi.events()}`, { signal: abort.signal })
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  const ended = new EventEmitter()
  /** @type {string[]} */
  const blocks = []
  /** @type {any[]} */
  const frames = []
  void (async () => {
    let text = ''
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      text += read.value
      for (let cut = text.indexOf('\n\n'); cut >= 0; cut = text.indexOf('\n\n')) {
        const block = text.slice(0, cut)
        text = text.slice(cut + 2)
        blocks.push(block)
        if (!block.startsWith('data: ')) continue
        frames.push(JSON.parse(block.slice(6)))
        ended.emit('frame', frames.at(-1))
      }
    }
    ended.emit('end')
  })().catch(() => {})
  /** @param {(frame: any) => boolean} test */
  const frame = (test) => {
    const found = frames.find(test)
    return found ? Promise.resolve(found) : once(ended, 'frame', test)
  }
  return { response, blocks, frames, frame, ended, close: () => abort.abort() }
}

/** `system:init`, `user`, … for the event frames of one session, in order. @param {any[]} frames @param {string} id */
const eventsOf = (frames, id) =>
  frames
    .filter((frame) => frame.kind === 'event' && frame.sessionId === id)
    .map(({ event }) => (event.subtype ? `${event.type}:${event.subtype}` : event.type))

test('the stream opens with a comment and a hello frame, then carries a session\'s state, index and events in order', async (t) => {
  useStubCli(t)
  const { registry, cwd, port, post } = await served(t)
  const stream = await subscribe(t, port)
  assert.equal(stream.response.status, 200)
  assert.equal(stream.response.headers.get('content-type'), 'text/event-stream; charset=utf-8')
  assert.equal(stream.response.headers.get('cache-control'), 'no-cache, no-transform')
  await stream.frame((frame) => frame.kind === 'hello')
  assert.equal(stream.blocks[0], ': skein sessions')
  assert.deepEqual(stream.frames[0], { kind: 'hello', sessions: [], defaultCwd: cwd })

  const created = await post(sessionsApi.list(), { cwd })
  assert.equal(created.status, 200)
  const id = created.body.session.id
  await stream.frame((frame) => frame.kind === 'event' && frame.event.subtype === 'init')
  const listed = await stream.frame((frame) => frame.kind === 'index')
  assert.deepEqual(listed.sessions.map((/** @type {any} */ session) => session.id), [id])
  assert.equal(listed.defaultCwd, cwd)

  assert.equal((await post(sessionsApi.send(id), { text: 'hello stream' })).status, 200)
  const result = await stream.frame((frame) => frame.kind === 'event' && frame.event.type === 'result')
  assert.equal(result.event.result, 'Stub reply 1: no model is running. You said: hello stream')
  assert.deepEqual(eventsOf(stream.frames, id), ['system:init', 'user', 'system:status', 'assistant', 'result:success'])
  const user = stream.frames.find((frame) => frame.kind === 'event' && frame.event.type === 'user')
  assert.deepEqual(user.event.message.content, [{ type: 'text', text: 'hello stream' }])
  assert.ok(stream.frames.filter((frame) => frame.kind === 'event').every((frame) => typeof frame.t === 'number'))

  // A session's states run from starting to running before its first event.
  const states = stream.frames.filter((frame) => frame.kind === 'state' && frame.sessionId === id)
  const statuses = states.map((frame) => frame.state.processStatus)
  assert.equal(statuses[0], 'starting')
  const firstEvent = stream.frames.findIndex((frame) => frame.kind === 'event')
  assert.ok(stream.frames.findIndex((frame) => frame.kind === 'state' && frame.sessionId === id) < firstEvent)
  assert.ok(statuses.includes('running'))
  await stopped(registry.records.get(id).live)
})

/**
 * A stream request straight into the handler; `sent()` is every chunk its
 * response was given, in order. @param {import('node:test').TestContext} t
 * @param {{ handler: (req: any, res: any) => Promise<unknown> }} transport
 */
async function streamTo(t, transport) {
  const req = fakeRequest('GET', sessionsApi.events())
  const res = Object.assign(new EventEmitter(), fakeResponse())
  const writes = t.mock.method(res, 'write')
  await transport.handler(req, res)
  return { req, res, sent: () => writes.mock.calls.map((write) => String(write.arguments[0])) }
}

test('a stream that closed or was destroyed gets no keep-alive and no frame; an open one gets both', async (t) => {
  replaceProcess(t)
  t.mock.timers.enable({ apis: ['setInterval'] })
  const { transport, cwd } = await served(t)
  const open = await streamTo(t, transport)
  const responseClosed = await streamTo(t, transport)
  const requestClosed = await streamTo(t, transport)
  const destroyedEarly = await streamTo(t, transport)
  const destroyedLate = await streamTo(t, transport)
  const hello = `data: ${JSON.stringify({ kind: 'hello', sessions: [], defaultCwd: cwd })}\n\n`
  assert.deepEqual(open.sent(), [': skein sessions\n\n', hello])
  // Closed, though neither reports itself ended or destroyed.
  responseClosed.res.emit('close')
  requestClosed.req.emit('close')
  // Destroyed without a close event: one before the keep-alive, one after it.
  destroyedEarly.res.destroyed = true
  t.mock.timers.tick(15000)
  destroyedLate.res.destroyed = true

  const id = (await call(transport, 'POST', sessionsApi.list(), { cwd })).body.session.id
  for (const gone of [responseClosed, requestClosed, destroyedEarly]) {
    assert.deepEqual(gone.sent(), [': skein sessions\n\n', hello])
  }
  assert.deepEqual(destroyedLate.sent(), [': skein sessions\n\n', hello, ': keep-alive\n\n'])
  const [keepAlive, state] = open.sent().slice(2)
  assert.equal(keepAlive, ': keep-alive\n\n')
  assert.deepEqual([JSON.parse(state.slice(6)).kind, JSON.parse(state.slice(6)).sessionId], ['state', id])
})

test('closing the transport ends every stream and process, drops its registry listeners and answers 503 after', async (t) => {
  useStubCli(t)
  const { registry, transport, cwd, port, post } = await served(t)
  const stream = await subscribe(t, port)
  const id = (await post(sessionsApi.list(), { cwd })).body.session.id
  await stream.frame((frame) => frame.kind === 'event' && frame.event.subtype === 'init')
  const pid = registry.records.get(id).live.child.pid
  const end = once(stream.ended, 'end')
  transport.close()
  assert.equal(transport.isClosed(), true)
  assert.deepEqual(['event', 'state', 'index'].map((name) => registry.listenerCount(name)), [0, 0, 0])
  const refusal = { status: 503, body: { error: 'The sessions transport has been closed. Reload the app.' } }
  assert.deepEqual(await call(transport, 'GET', sessionsApi.list()), refusal)
  assert.deepEqual(await call(transport, 'GET', sessionsApi.events()), refusal)
  assert.deepEqual(await post(sessionsApi.send(id), { text: 'after the close' }), refusal)
  await end
  assert.ok(await exited(pid), `process ${pid} still runs`)
  transport.close()
  assert.equal(transport.isClosed(), true)
})

test('an interrupt over HTTP answers 200 with the open turn\'s state and ends that turn; an unknown session is 409', async (t) => {
  useStubCli(t)
  const { registry, cwd, post } = await served(t)
  const id = (await post(sessionsApi.list(), { cwd })).body.session.id
  const live = registry.records.get(id).live
  const result = once(registry, 'event', ({ event }) => event.type === 'result')
  assert.equal((await post(sessionsApi.send(id), { text: '[stub:hold] work' })).status, 200)
  const answer = await post(sessionsApi.interrupt(id))
  assert.equal(answer.status, 200)
  assert.equal(answer.body.ok, true)
  assert.deepEqual([answer.body.state.sessionId, answer.body.state.requesting], [id, true])
  const ended = await result
  assert.equal(ended.event.result, 'Stub reply 1: no model is running. You said: [stub:hold] work')
  assert.equal(live.state.status, 'running')
  assert.deepEqual(await post(sessionsApi.interrupt('no-such-session')), {
    status: 409,
    body: { error: 'Session is not attached: no-such-session' },
  })
  await stopped(live)
})

test('an error that is not a refusal is answered 500 with its message or its text, and logged', async (t) => {
  const { registry, transport } = await served(t)
  const logged = t.mock.method(console, 'error', () => {})
  const failure = new Error('the index cannot be read')
  t.mock.method(registry, 'list', async () => {
    throw failure
  })
  t.mock.method(registry, 'history', () => Promise.reject(Object.assign(Object.create(null), { toString: () => 'not an Error' })))
  assert.deepEqual(await call(transport, 'GET', sessionsApi.list()), { status: 500, body: { error: 'the index cannot be read' } })
  assert.deepEqual(await call(transport, 'GET', sessionsApi.session('s-1')), { status: 500, body: { error: 'not an Error' } })
  assert.deepEqual(logged.mock.calls.map((entry) => entry.arguments[0]), ['[sessions] request failed', '[sessions] request failed'])
  assert.equal(logged.mock.calls[0].arguments[1], failure)
})

test('the event stream answers only GET', async (t) => {
  const { transport } = await served(t)
  for (const method of ['POST', 'DELETE']) {
    assert.deepEqual(await call(transport, method, sessionsApi.events()), { status: 405, body: { error: 'Use GET for /events.' } })
  }
})
