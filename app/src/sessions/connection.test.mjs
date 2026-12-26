// The one event stream of a page: opened once, probed when it fails.
import test from 'node:test'
import assert from 'node:assert/strict'
import { meta, reply, settle, startStore } from './store-harness.mjs'

const LIST = 'GET /api/sessions'

test('connect opens one stream and reads the index when it is up', async (t) => {
  const page = await startStore(t, {
    routes: { [LIST]: reply({ sessions: [meta('s1'), { no: 'id' }], defaultCwd: 'D:\\here' }) },
  })
  page.state().connect()
  page.state().connect()
  assert.deepEqual(page.sources.map((source) => source.url), ['/api/sessions/events'])
  assert.equal(page.state().connection, 'connecting')
  page.sources[0].onopen()
  await settle()
  assert.equal(page.state().connection, 'open')
  assert.deepEqual(page.sent(), [LIST])
  assert.deepEqual(page.state().sessions.map((session) => session.id), ['s1'])
  assert.equal(page.state().defaultCwd, 'D:\\here')
  assert.equal(page.state().lastCwd, 'D:\\here')
})

test('a stream error probes the API once; a reachable one stays connecting', async (t) => {
  const page = await startStore(t, { routes: { [LIST]: reply({ sessions: [] }) } })
  page.state().connect()
  page.sources[0].onerror()
  page.sources[0].onerror()
  await settle()
  assert.deepEqual(page.sent(), [LIST])
  assert.equal(page.state().connection, 'connecting')
  assert.equal(page.sources[0].closed, false)
  page.sources[0].readyState = 1
  page.sources[0].onerror()
  await settle()
  assert.equal(page.state().connection, 'open')
})

test('without the API the stream is closed and its late frames are ignored', async (t) => {
  const page = await startStore(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  page.state().connect()
  const [first] = page.sources
  first.onerror()
  await settle()
  assert.equal(first.closed, true)
  assert.deepEqual([page.state().connection, page.state().error], ['unsupported', null])
  first.onmessage({ data: JSON.stringify({ kind: 'index', sessions: [meta('late')] }) })
  first.onopen()
  assert.deepEqual(page.state().sessions, [])
  assert.equal(page.state().connection, 'unsupported')
})

test('a browser without EventSource is unsupported', async (t) => {
  const page = await startStore(t)
  delete globalThis.EventSource
  page.state().connect()
  assert.equal(page.state().connection, 'unsupported')
  assert.equal(page.state().error, 'This browser does not support EventSource.')
  assert.deepEqual([page.sources, page.sent()], [[], []], 'no stream and no request')
})

test('a failed index read is quiet, unless the API is missing', async (t) => {
  const missing = { ok: false }
  const page = await startStore(t, {
    routes: { [LIST]: [reply({ error: 'busy' }, 500), reply(missing, 404)] },
  })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  await page.state().refreshIndex()
  assert.deepEqual([page.state().connection, page.state().error], ['disconnected', null])
  await page.state().refreshIndex()
  assert.equal(page.state().connection, 'unsupported')
})
