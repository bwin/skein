// The server goes away and comes back: one retry at a time, no flicker, and
// the conversation gets what it missed without a row moving.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loaded, meta, reply, row, settle, startStore, state } from './store-harness.mjs'

const LIST = 'GET /api/sessions'
const SESSION = 'GET /api/sessions/s1'
const DOWN = () => {
  throw new TypeError('Failed to fetch')
}
const UNREACHABLE = 'skein cannot reach its local server.'

/** A connected page; `down()` ends the stream, `up()` lets the list answer. */
async function connected(t, options = {}) {
  const list = reply({ sessions: [meta('s1')] })
  const page = await startStore(t, { ...options, routes: { [LIST]: list, ...options.routes } })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  page.state().connect()
  page.sources[0].onopen()
  await settle()
  page.sent()
  const seen = []
  page.store.subscribe(({ connection }) => {
    if (seen.at(-1) !== connection) seen.push(connection)
  })
  return Object.assign(page, {
    seen,
    async down() {
      page.routes[LIST] = DOWN
      page.sources.at(-1).onerror()
      await settle()
      page.sent()
    },
    up: () => {
      page.routes[LIST] = list
    },
    async wait(ms = 3000) {
      t.mock.timers.tick(ms)
      await settle()
    },
    async back() {
      page.up()
      await page.wait()
      page.sources.at(-1).onopen()
      page.push({ kind: 'hello', sessions: page.alive ?? [] })
      await settle()
    },
  })
}

test('it tries again every three seconds and stops once it is connected', async (t) => {
  const page = await connected(t)
  await page.down()
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.wait(2999)
    assert.deepEqual(page.sent(), [])
    await page.wait(1)
    assert.deepEqual(page.sent(), [LIST])
  }
  // No attempt opens a stream or touches the status while nobody answers.
  assert.equal(page.sources.length, 1)
  assert.deepEqual(page.seen, ['unsupported'])

  page.up()
  await page.wait()
  assert.equal(page.sources.length, 2)
  assert.deepEqual(page.seen, ['unsupported'], 'not "connecting" before the stream is open')
  page.sources[1].onopen()
  await settle()
  assert.deepEqual(page.seen, ['unsupported', 'open'])
  page.sent()
  await page.wait(60_000)
  assert.deepEqual(page.sent(), [], 'no timer is left')
  assert.equal(page.sources.length, 2)
})

test('the button and the timer never run two attempts', async (t) => {
  const page = await connected(t)
  await page.down()
  let answer
  page.routes[LIST] = () => new Promise((resolve) => { answer = resolve })
  page.state().connect()
  page.state().connect()
  await page.wait(10_000)
  assert.deepEqual(page.sent(), [LIST])
  answer(reply({ sessions: [] }))
  await settle()
  page.state().connect()
  await page.wait(10_000)
  assert.equal(page.sources.length, 2)
  // The stream was refused although the list answers: wait, then try again.
  globalThis.EventSource.CLOSED = 2
  page.up()
  page.sources[1].readyState = 2
  page.sources[1].onerror()
  await settle()
  assert.equal(page.sources[1].closed, true)
  await page.wait()
  assert.equal(page.sources.length, 3)
  assert.deepEqual(page.seen, ['unsupported'])
})

test('a request without a server says what the offline message says', async (t) => {
  const page = await connected(t, { routes: { [SESSION]: DOWN } })
  await page.down()
  assert.equal(page.state().error, null, 'losing the connection is not the answer to an action')
  await page.state().selectSession('s1')
  assert.equal(page.state().error, UNREACHABLE)
  await page.wait()
  assert.equal(page.state().error, UNREACHABLE, 'an attempt leaves it')
  // The read that failed is done again, and the error goes.
  page.routes[SESSION] = reply({ session: meta('s1'), events: [], importedCount: 0 })
  await page.back()
  assert.deepEqual([page.state().error, page.state().loaded.s1.loaded], [null, true])
})

// ---- what was missed ----

const at = (second) => new Date(1_000_000 + second * 1000).toISOString()
const say = (uuid, second, text = uuid) => ({
  t: 0,
  event: { type: 'assistant', uuid, timestamp: at(second), message: { role: 'assistant', content: [{ type: 'text', text }] } },
})
const ask = (uuid, second, text, extra = {}) => ({
  t: second * 1000,
  event: { type: 'user', uuid, timestamp: at(second), message: { role: 'user', content: [{ type: 'text', text }] }, ...extra },
})
const result = (uuid, second) => ({ t: second * 1000, event: { type: 'result', uuid } })
const made = { t: 0, event: { type: 'result', uuid: 'imported-result-s1' } }
const uuids = (page, id = 's1') => page.state().loaded[id].events.map((entry) => entry.event.uuid)

/** s1 is open with one turn; the history route answers with `imported` and `live`. */
async function reading(t, { imported, live = [], events, queues = {}, states = {} }) {
  const page = await connected(t, {
    routes: {
      [SESSION]: reply({
        session: meta('s1', { status: live.length ? 'active' : 'idle' }),
        events: [...imported, ...live],
        importedCount: imported.length,
      }),
    },
  })
  page.store.setState({ selectedId: 's1', loaded: { s1: loaded(events) }, queues, states })
  await settle()
  page.sent()
  return page
}

const LOCAL = { skein_local: true }
const FIRST = [ask('local-1', 1, 'go on', LOCAL), say('a1', 2), result('r1', 3)]

test('missed turns are added in the order they happened; nothing else moves', async (t) => {
  const page = await reading(t, {
    events: FIRST,
    imported: [ask('u1', 1, 'go on'), say('a1', 2), ask('u2', 4, 'go on'), say('a2', 5), ask('u3', 7, 'third'), say('a3', 8), made],
    live: [result('r1', 3), result('r2', 6), result('r3', 9)],
  })
  const before = page.state().loaded.s1.events
  page.alive = [state('s1', 'active', { startedAt: 1_000_000 })]
  await page.down()
  await page.back()
  assert.deepEqual(uuids(page), ['local-1', 'a1', 'r1', 'u2', 'a2', 'r2', 'u3', 'a3', 'r3'])
  before.forEach((entry, index) => assert.equal(page.state().loaded.s1.events[index], entry))
  assert.deepEqual(page.sent().filter((name) => name.startsWith('POST')), [])
})

test('nothing missed keeps the very same list', async (t) => {
  const page = await reading(t, { events: FIRST, imported: [ask('u1', 1, 'go on'), say('a1', 2), made] })
  const before = page.state().loaded.s1
  await page.down()
  await page.back()
  assert.equal(page.state().loaded.s1, before)
})

test('the browser reconnecting by itself is the same break', async (t) => {
  const page = await reading(t, { events: FIRST, imported: [say('a1', 2), say('a2', 5)] })
  page.sources[0].onerror()
  await settle()
  assert.equal(page.state().connection, 'connecting')
  page.sources[0].onopen()
  // Delivered by the new stream before the history answers: behind the gap.
  page.push({ kind: 'event', sessionId: 's1', t: 0, event: say('a3', 9).event })
  await settle()
  assert.deepEqual(uuids(page), ['local-1', 'a1', 'r1', 'a2', 'a3'])
})

test('a record that was on disk before the break is not added late', async (t) => {
  const page = await reading(t, {
    events: FIRST,
    imported: [ask('note', 1.5, 'never streamed'), say('a1', 2), say('a2', 5)],
  })
  await page.down()
  await page.back()
  assert.deepEqual(uuids(page), ['local-1', 'a1', 'r1', 'a2'])
})

test('a task that ended with the server ends here; a running one is left alone', async (t) => {
  const task = (uuid, subtype) => ({ t: 0, event: { type: 'system', subtype, uuid, task_id: 't', tool_use_id: 'u', task_type: 'local_agent', timestamp: at(1) } })
  const events = [say('a1', 2), task('live-start', 'task_started')]
  const imported = [task('imported-task-start-t', 'task_started'), task('imported-task-notification-t', 'task_notification'), say('a1', 2), made]
  for (const [live, expected] of [
    [[], ['a1', 'live-start', 'imported-task-notification-t']],
    [[task('live-start', 'task_started')], ['a1', 'live-start']],
  ]) {
    await t.test(`${live.length} live`, async (t) => {
      const page = await reading(t, { events, imported, live })
      await page.down()
      await page.back()
      assert.deepEqual(uuids(page), expected)
    })
  }
})

test('a restarted server: not working any more, the queue waits, nothing is sent', async (t) => {
  const busy = state('s1', 'working', { requesting: true })
  const page = await reading(t, {
    events: FIRST, imported: [say('a1', 2)], queues: { s1: [row('q1')] }, states: { s1: busy },
  })
  page.store.setState({ sessions: [meta('s1', { status: 'working' })] })
  await page.down()
  assert.equal(page.state().states.s1.status, 'working')
  page.sent()
  await page.back()
  assert.equal(page.state().states.s1, undefined)
  assert.equal(page.state().sessions[0].status, 'idle')
  assert.deepEqual(page.state().queues.s1.map((item) => item.state), ['queued'])
  assert.equal(page.state().mcpConsent, null)
  assert.deepEqual(page.sent(), [LIST, LIST, SESSION])
})

test('another loaded session is read again when it is shown', async (t) => {
  const page = await reading(t, { events: FIRST, imported: [say('a1', 2), say('a2', 5)] })
  page.store.setState({ selectedId: null })
  await page.down()
  await page.back()
  assert.deepEqual(uuids(page), ['local-1', 'a1', 'r1'])
  page.sent()
  await page.state().selectSession('s1')
  await settle()
  assert.deepEqual(page.sent(), [SESSION])
  assert.deepEqual(uuids(page), ['local-1', 'a1', 'r1', 'a2'])
  page.state().clearSelection()
  await page.state().selectSession('s1')
  await settle()
  assert.deepEqual(page.sent(), [], 'once')
})

test('a break during the read is closed by the next one', async (t) => {
  const page = await reading(t, { events: FIRST, imported: [] })
  const answer = page.routes[SESSION]
  page.routes[SESSION] = DOWN
  await page.down()
  await page.back()
  assert.equal(page.state().error, null)
  page.push({ kind: 'event', sessionId: 's1', t: 0, event: say('a3', 9).event })
  answer.body = { events: [say('a1', 2), say('a2', 5), say('a3', 9)], importedCount: 3 }
  page.routes[SESSION] = answer
  await page.down()
  await page.back()
  assert.deepEqual(uuids(page), ['local-1', 'a1', 'r1', 'a2', 'a3'])
})

test('a request that is never answered ends after five seconds, and the next one can succeed', async (t) => {
  const page = await connected(t)
  // The real deadline runs on a clock that the mocked timers do not move.
  const deadlines = []
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    const controller = new AbortController()
    deadlines.push(ms)
    setTimeout(() => controller.abort(), ms)
    return controller.signal
  })
  const answer = page.routes[LIST]
  const silent = (_body, signal) =>
    new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason))
    })

  // The look after a stream error is cut off as well.
  page.routes[LIST] = silent
  page.sources[0].onerror()
  await page.wait(4999)
  assert.deepEqual([page.state().connection, page.sent()], ['open', [LIST]])
  await page.wait(1)
  assert.equal(page.state().connection, 'unsupported')

  await page.wait()
  page.state().connect()
  await settle()
  assert.deepEqual(page.sent(), [LIST], 'the button does not add a second request')
  await page.wait(5000)
  page.routes[LIST] = answer
  page.state().connect()
  await settle()
  assert.deepEqual(page.sent(), [LIST])
  page.sources.at(-1).onopen()
  assert.equal(page.state().connection, 'open')
  assert.equal(page.sources.length, 2)
  assert.deepEqual([...new Set(deadlines)], [5000])
})

// ---- a stream that does not open ----

test('a stream that stays silent is given up after five seconds, and the next one can succeed', async (t) => {
  const page = await startStore(t, { routes: { [LIST]: reply({ sessions: [] }) } })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const wait = async (ms) => {
    t.mock.timers.tick(ms)
    await settle()
  }
  const now = () => [page.state().connection, page.sources.map((source) => source.closed)]
  page.state().connect()
  await wait(4999)
  page.state().connect()
  assert.deepEqual(now(), ['connecting', [false]])
  await wait(1)
  assert.deepEqual(now(), ['unsupported', [true]])

  // The retry: the list answers, the stream is silent again.
  await wait(3000)
  page.state().connect()
  await wait(4999)
  assert.deepEqual(now(), ['unsupported', [true, false]], 'no second stream, also by the button')
  await wait(1)
  assert.deepEqual(now(), ['unsupported', [true, true]])

  await wait(3000)
  page.sources[2].onopen()
  await settle()
  page.sent()
  // Late news of the streams that were given up changes nothing.
  for (const old of page.sources.slice(0, 2)) {
    old.onopen()
    old.onerror()
  }
  await wait(60_000)
  assert.deepEqual(now(), ['open', [true, true, false]])
  assert.deepEqual(page.sent(), [], 'no timer is left')
})

test('a late "open" of a stream that was given up does not end the offline state', async (t) => {
  const page = await startStore(t, { routes: { [LIST]: reply({ sessions: [] }) } })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  page.state().connect()
  t.mock.timers.tick(5000)
  page.sources[0].onopen()
  await settle()
  assert.deepEqual([page.state().connection, page.sent()], ['unsupported', []])
})

test('the browser has five seconds to open its stream again, and an open one is left alone', async (t) => {
  const page = await connected(t)
  const [stream] = page.sources
  const breakAndWait = async (ms) => {
    stream.readyState = 0
    stream.onerror()
    await page.wait(ms)
  }
  await breakAndWait(4999)
  assert.equal(page.state().connection, 'connecting')
  stream.readyState = 1
  stream.onopen()
  await page.wait(60_000)
  assert.deepEqual([page.state().connection, stream.closed], ['open', false])

  // Open when the time is up, although its event has not come yet.
  await breakAndWait(4999)
  stream.readyState = 1
  await page.wait(1)
  assert.equal(stream.closed, false)

  // A further error does not give it more time.
  await breakAndWait(3000)
  await breakAndWait(1999)
  assert.equal(stream.closed, false)
  await page.wait(1)
  assert.deepEqual([page.state().connection, stream.closed], ['unsupported', true])
  await page.wait()
  assert.equal(page.sources.length, 2)
  page.sources[1].onopen()
  assert.equal(page.state().connection, 'open')
})
