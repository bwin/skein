// Frames of the global event stream: what each one changes, how many store
// updates it makes (components re-render on them) and what stays the same object.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SEND, endedNotice, loaded, meta, reply, row, settle, startStore, state,
} from './store-harness.mjs'

const text = (value) => ({ role: 'assistant', content: [{ type: 'text', text: value }] })
const event = (sessionId, value, t = 0) => ({ kind: 'event', sessionId, t, event: value })
const echo = (value, uuid) =>
  event('s1', {
    type: 'user',
    uuid,
    skein_local: true,
    message: { role: 'user', content: value ? [{ type: 'text', text: value }] : [] },
  })
const RESULT = event('s1', { type: 'result', uuid: 'r1', is_error: false })
const BOUNDARY = event('s1', {
  type: 'system',
  subtype: 'compact_boundary',
  uuid: 'b1',
  compactMetadata: { trigger: 'manual', preTokens: 10, postTokens: 2 },
})

const uuids = (page) => page.state().loaded.s1.events.map((entry) => entry.event.uuid)

/** A page with the live session `s1` and mocked timers. */
async function live(t, { routes, ...seed } = {}) {
  const page = await startStore(t, { routes })
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 })
  page.store.setState({
    sessions: [meta('s1', { status: 'active' }), meta('s2')],
    states: { s1: state('s1', 'active'), s2: state('s2', 'active') },
    loaded: { s1: loaded(), s2: loaded() },
    ...seed,
  })
  page.state().connect()
  return page
}

/** Push a frame; returns the number of updates and the members that changed. */
function observe(page, message) {
  const before = page.state()
  let updates = 0
  const stop = page.store.subscribe(() => {
    updates += 1
  })
  page.push(message)
  stop()
  const after = page.state()
  return {
    updates,
    changed: Object.keys(after).filter((key) => after[key] !== before[key]).sort(),
  }
}

test('hello replaces every state and opens the connection', async (t) => {
  const page = await live(t)
  const seen = observe(page, {
    kind: 'hello',
    defaultCwd: 'D:\\here',
    sessions: [state('s3', 'working'), { broken: true }, state('s4', 'nonsense')],
  })
  assert.deepEqual(seen, { updates: 1, changed: ['connection', 'defaultCwd', 'states'] })
  assert.equal(page.state().connection, 'open')
  assert.deepEqual(Object.keys(page.state().states), ['s3', 's4'])
  assert.equal(page.state().states.s4.status, 'idle')
  assert.deepEqual(page.state().states.s3, state('s3', 'working'))
})

test('index replaces the session list and fills missing fields', async (t) => {
  const page = await live(t)
  const seen = observe(page, {
    kind: 'index',
    sessions: [{ id: 'n1', cwd: 'D:\\a\\b' }, { title: 'no id' }, 7],
  })
  assert.deepEqual(seen, { updates: 1, changed: ['sessions'] })
  assert.deepEqual(page.state().sessions, [
    {
      id: 'n1', title: 'Untitled session', cwd: 'D:\\a\\b', project: 'b', slug: '',
      createdAt: 0, updatedAt: 0, costUsd: null, agents: 0, model: null,
      permissionMode: null, isCurrent: false, status: 'idle',
    },
  ])
})

test('state keeps the newest revision and touches one rail row', async (t) => {
  const page = await live(t)
  const other = page.state().sessions[1]
  const otherState = page.state().states.s2
  const idle = { kind: 'state', state: state('s1', 'active', { revision: 4 }) }
  assert.deepEqual(observe(page, idle), { updates: 1, changed: ['sessions', 'states'] })
  assert.equal(page.state().sessions[1], other)
  assert.equal(page.state().states.s2, otherState)
  assert.equal(page.state().sessions[0].updatedAt, 1_000_000)

  // An older snapshot does not replace the state.
  page.push({ kind: 'state', state: state('s1', 'working', { revision: 3 }) })
  assert.equal(page.state().states.s1.revision, 4)
  page.push({ kind: 'state', state: state('s1', 'working', { revision: 4, updatedAt: 9 }) })
  assert.equal(page.state().states.s1.status, 'working')
})

for (const status of ['exited', 'error']) {
  test(`a process that ended (${status}) keeps its queue and says why it waits`, async (t) => {
    const queue = [row('a'), row('p', { paused: true })]
    const page = await live(t, { queues: { s1: queue, s2: [row('b')] } })
    const seen = observe(page, { kind: 'state', state: state('s1', status, { revision: 2 }) })
    assert.deepEqual(seen, {
      updates: 3,
      changed: ['compactions', 'queueNotices', 'sessions', 'states'],
    })
    assert.equal(page.state().queues.s1, queue)
    assert.equal(page.state().queueNotices.s1, endedNotice(2))
    assert.equal(page.state().queueNotices.s2, undefined)
    // Said once: what the user did since is not talked over.
    page.state().pauseQueued('s1', 'a')
    page.push({ kind: 'state', state: state('s1', status, { revision: 3 }) })
    assert.equal(page.state().queueNotices.s1, '')
  })
}

test('a plain event is one update; a stream event leaves the version alone', async (t) => {
  const page = await live(t)
  const other = page.state().loaded.s2
  const assistant = event('s1', { type: 'assistant', uuid: 'a1', message: text('hi') }, 42)
  assert.deepEqual(observe(page, assistant), { updates: 1, changed: ['loaded'] })
  assert.equal(page.state().loaded.s1.version, 2)
  assert.deepEqual(page.state().loaded.s1.events, [{ t: 42, event: assistant.event }])
  const first = page.state().loaded.s1.events[0]

  const partial = event('s1', { type: 'stream_event', event: { type: 'message_start' } })
  assert.deepEqual(observe(page, partial), { updates: 1, changed: ['loaded'] })
  assert.equal(page.state().loaded.s1.version, 2)
  assert.equal(page.state().loaded.s1.events[0], first)
  assert.equal(page.state().loaded.s2, other)
})

test('frames nobody can use change nothing', async (t) => {
  const page = await live(t)
  for (const message of [
    null, 7, {}, { kind: 'new-kind' }, { kind: 'state', state: {} },
    { kind: 'event', sessionId: '', event: { type: 'assistant' } },
    { kind: 'event', sessionId: 's1', event: {} },
    event('unopened', { type: 'assistant', message: text('x') }),
  ]) {
    assert.deepEqual(observe(page, message), { updates: 0, changed: [] }, JSON.stringify(message))
  }
  page.sources[0].onmessage({ data: '{not json' })
  assert.equal(page.state().loaded.s1.events.length, 0)
})

test("the server's echo replaces the queued row of a drained prompt", async (t) => {
  let release
  const page = await live(t, {
    routes: {
      [SEND('s1')]: () => new Promise((resolve) => {
        release = () => resolve(reply({ state: state('s1', 'working', { revision: 5 }) }))
      }),
    },
    states: { s1: state('s1', 'working') },
  })
  assert.equal(await page.state().send('s1', 'next'), true)
  const [item] = page.state().queues.s1
  assert.deepEqual([item.text, item.state], ['next', 'queued'])
  assert.deepEqual(uuids(page), [`queued-${item.id}`])

  page.push({ kind: 'state', state: state('s1', 'active', { revision: 4 }) })
  const seen = observe(page, RESULT)
  assert.deepEqual(seen, { updates: 3, changed: ['loaded', 'queues'] })
  assert.equal(page.state().queues.s1[0].state, 'sending')
  assert.equal(page.state().loaded.s1.events[0].event.skein_queue_state, 'sending')

  assert.deepEqual(observe(page, echo('next', 'local-1')), { updates: 1, changed: ['loaded'] })
  assert.deepEqual(uuids(page), [`queued-${item.id}`, 'r1', 'local-1'])
  release()
  await settle()
  assert.deepEqual(uuids(page), ['r1', 'local-1'])
  assert.deepEqual(page.state().queues.s1, [])
  assert.equal(page.state().queueNotices.s1, '')
  assert.deepEqual(page.sent(), [SEND('s1')])
})

// A failed row is held as well: queue-failed.test.mjs, "a result sends nothing while a row is failed".
test('a result drains one prompt; a paused head is not sent', async (t) => {
  const routes = { [SEND('s1')]: reply({ state: state('s1', 'working', { revision: 5 }) }) }
  const cases = [
    [[row('a'), row('b')], 1, ['b']],
    [[row('p', { paused: true })], 0, ['p']],
  ]
  for (const [queue, posts, left] of cases) {
    const page = await live(t, { routes, queues: { s1: queue } })
    page.push(RESULT)
    await settle()
    assert.equal(page.sent().length, posts)
    assert.deepEqual(page.state().queues.s1.map((item) => item.id), left)
    t.mock.timers.reset()
  }
})

test('a refused drain marks the row failed and keeps it', async (t) => {
  const page = await live(t, {
    routes: { [SEND('s1')]: reply({ error: 'no' }, 500) },
    queues: { s1: [row('a'), row('b')] },
  })
  page.push(RESULT)
  await settle()
  assert.deepEqual(
    page.state().queues.s1.map((item) => [item.id, item.state, item.error]),
    [['b', 'queued', undefined], ['a', 'failed', 'no']],
  )
  assert.equal(page.state().error, 'no')
})

test('compaction: requested, working, done, gone', async (t) => {
  const page = await live(t, {
    routes: { [SEND('s1')]: reply({ state: state('s1', 'working', { revision: 2 }) }) },
  })
  const phase = () => page.state().compactions.s1?.phase ?? null
  assert.equal(await page.state().send('s1', '/compact'), true)
  assert.deepEqual(page.state().compactions.s1, {
    phase: 'requested', queued: false, at: 1_000_000, metadata: null,
  })
  t.mock.timers.tick(899)
  assert.equal(phase(), 'requested')
  t.mock.timers.tick(1)
  assert.equal(phase(), 'working')

  assert.deepEqual(observe(page, BOUNDARY), { updates: 2, changed: ['compactions', 'loaded'] })
  assert.equal(phase(), 'done')
  assert.equal(page.state().compactions.s1.metadata.preTokens, 10)
  assert.deepEqual(observe(page, RESULT), { updates: 1, changed: ['loaded'] })
  t.mock.timers.tick(11_999)
  assert.equal(phase(), 'done')
  t.mock.timers.tick(1)
  assert.equal(phase(), null)
})

test('compaction: activity promotes it, a result without a boundary fails it', async (t) => {
  const page = await live(t, {
    routes: { [SEND('s1')]: reply({ state: state('s1', 'working', { revision: 2 }) }) },
  })
  await page.state().send('s1', '/compact')
  const side = { type: 'assistant', parent_tool_use_id: 'task', message: text('child') }
  page.push(event('s1', side))
  assert.equal(page.state().compactions.s1.phase, 'requested')
  const main = event('s1', { type: 'assistant', message: text('main') })
  assert.deepEqual(observe(page, main), { updates: 2, changed: ['compactions', 'loaded'] })
  assert.equal(page.state().compactions.s1.phase, 'working')
  assert.deepEqual(observe(page, RESULT), { updates: 2, changed: ['compactions', 'loaded'] })
  assert.equal(page.state().compactions.s1.phase, 'failed')
  // The next prompt dismisses the strip.
  await page.state().send('s1', 'go on')
  assert.equal(page.state().compactions.s1, undefined)
})

test('a queued /compact waits for its own turn and leaves with its row', async (t) => {
  const page = await live(t, { states: { s1: state('s1', 'working') } })
  await page.state().send('s1', '/compact')
  assert.deepEqual([page.state().compactions.s1.phase, page.state().compactions.s1.queued], ['requested', true])
  page.push({ kind: 'state', state: state('s1', 'working', { revision: 2 }) })
  assert.equal(page.state().compactions.s1.phase, 'requested')
  page.state().cancelQueued('s1', page.state().queues.s1[0].id)
  assert.equal(page.state().compactions.s1, undefined)
  assert.equal(page.state().queueNotices.s1, 'queued message cancelled')
})
