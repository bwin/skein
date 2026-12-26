// The queue actions on a live session, the prompts they send, and the actions
// that stop a turn or a process.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  RESULT, SEND, endedNotice, loaded, meta, queueOf, reply, row, settle, startStore, state,
} from './store-harness.mjs'

const OK = { [SEND('s1')]: reply({ state: state('s1', 'working', { revision: 5 }) }) }

async function withQueue(t, queue, { status = 'working', routes = OK, ...seed } = {}) {
  const page = await startStore(t, {
    routes: { ...routes, 'GET /api/sessions/s1': reply({ session: meta('s1'), events: [] }) },
  })
  page.store.setState({
    sessions: [meta('s1')],
    states: { s1: state('s1', status) },
    queues: { s1: queue },
    ...seed,
  })
  await page.state().selectSession('s1')
  page.sent()
  return page
}

const STOP = 'POST /api/sessions/s1/stop'
const ENDED = endedNotice(2)

const queue = queueOf
const rows = (page) =>
  page.state().loaded.s1.events.map(({ event }) => [
    event.uuid, event.skein_queue_state, event.skein_queue_paused === true,
  ])

test('pause and resume move a row between the groups and its transcript row', async (t) => {
  const page = await withQueue(t, [row('a'), row('b'), row('f', { state: 'failed' })])
  assert.equal(page.state().pauseQueued('s1', 'a'), true)
  assert.deepEqual(queue(page), ['b:queued', 'f:failed', 'a:paused'])
  assert.deepEqual(rows(page)[0], ['queued-a', 'queued', true])
  assert.equal(page.state().pauseQueued('s1', 'f'), false)
  assert.equal(page.state().resumeQueued('s1', 'b'), false)
  assert.equal(page.state().resumeQueued('s1', 'a'), true)
  assert.deepEqual(queue(page), ['b:queued', 'a:queued', 'f:failed'])
  assert.deepEqual(rows(page)[0], ['queued-a', 'queued', false])
  // The turn is running: nothing is sent.
  await settle()
  assert.deepEqual(page.sent(), [])
})

test('a paused prompt is held, can be edited in place and keeps its order', async (t) => {
  const page = await withQueue(t, [row('a')])
  assert.equal(page.state().queuePaused('s1', '  '), false)
  assert.equal(page.state().queuePaused('s1', 'held', ['file-1']), true)
  const held = page.state().queues.s1[1]
  assert.deepEqual([held.text, held.paused, held.attachments], ['held', true, ['file-1']])
  assert.equal(page.state().queueNotices.s1, 'paused prompt held · not sent until resumed')
  assert.equal(page.state().updatePausedQueued('s1', 'a', 'x'), false)
  assert.equal(page.state().updatePausedQueued('s1', held.id, 'changed'), true)
  assert.equal(page.state().queues.s1[1].text, 'changed')
  const event = page.state().loaded.s1.events.at(-1).event
  assert.deepEqual(event.message.content, [{ type: 'text', text: 'changed' }])
  assert.equal(event.skein_attachment_count, 1)
  assert.equal(page.state().queueNotices.s1, '')
})

test('files without text can be held, resumed and sent', async (t) => {
  const page = await withQueue(t, [row('a'), row('p', { paused: true })])
  assert.equal(page.state().queuePaused('s1', ' \n', []), false)
  assert.equal(page.state().queuePaused('s1', ' \n', ['file-1', 'file-2']), true)
  const held = page.state().queues.s1[2]
  assert.deepEqual(
    [held.text, held.paused, held.attachments],
    ['', true, ['file-1', 'file-2']],
    'at the end of the paused group',
  )
  assert.equal(page.state().loaded.s1.events.at(-1).event.skein_attachment_count, 2)
  page.state().cancelQueued('s1', 'a')
  page.store.setState({ states: { s1: state('s1', 'active', { revision: 2 }) } })
  assert.equal(page.state().resumeQueued('s1', held.id), true)
  await settle()
  assert.deepEqual(page.requests, [
    { name: SEND('s1'), body: { text: '', attachments: ['file-1', 'file-2'] } },
  ])
  assert.deepEqual(queue(page), ['p:paused'])
})

test('steer and reorder refuse a paused row; on an idle process steer sends that row', async (t) => {
  const page = await withQueue(t, [row('a'), row('b'), row('p', { paused: true })], { status: 'active' })
  assert.equal(page.state().steerQueued('s1', 'p'), false)
  assert.equal(page.state().reorderQueued('s1', 'a', 'p'), false)
  assert.equal(page.state().steerQueued('s1', 'b'), true)
  await settle()
  assert.deepEqual(page.requests, [{ name: SEND('s1'), body: { text: 'prompt b' } }])
  assert.deepEqual(queue(page), ['a:queued', 'p:paused'])
  assert.equal(page.state().states.s1.revision, 5)
})

test('two drains at once send one prompt', async (t) => {
  const page = await withQueue(t, [row('a'), row('b'), row('c')], { status: 'active' })
  page.state().steerQueued('s1', 'b')
  page.state().steerQueued('s1', 'c')
  page.push(RESULT)
  await settle()
  assert.deepEqual(page.sent(), [SEND('s1')])
})

test('edit and cancel on a live idle process let the next prompt go', async (t) => {
  for (const action of ['editQueued', 'cancelQueued']) {
    const page = await withQueue(t, [row('f', { state: 'failed' }), row('a')], { status: 'active' })
    const out = page.state()[action]('s1', 'f')
    assert.equal(out, action === 'editQueued' ? 'prompt f' : true)
    await settle()
    assert.deepEqual(page.sent(), [SEND('s1')])
    assert.deepEqual(queue(page), [])
    assert.equal(page.state().editQueued('s1', 'gone'), null)
  }
})

test('a prompt sent while a drain is in flight waits in the queue', async (t) => {
  const page = await withQueue(t, [row('a', { state: 'sending' })], { status: 'active' })
  assert.equal(await page.state().send('s1', 'later'), true)
  assert.deepEqual(page.sent(), [])
  assert.equal(page.state().queues.s1.length, 2)
  assert.equal(page.state().editQueued('s1', 'a'), null)
  assert.equal(page.state().cancelQueued('s1', 'a'), false)
})

test('stopAll drops the queue before it interrupts', async (t) => {
  const page = await withQueue(t, [row('a'), row('b')], {
    routes: {
      'POST /api/sessions/s1/interrupt': () => {
        assert.deepEqual(page.state().queues.s1, [])
        return reply({ state: state('s1', 'active', { revision: 2 }) })
      },
    },
    states: { s1: state('s1', 'working', { requesting: true }) },
  })
  assert.equal(await page.state().stopAll('s1'), true)
  assert.deepEqual(page.sent(), ['POST /api/sessions/s1/interrupt'])
  assert.equal(page.state().queueNotices.s1, '2 queued messages dropped')
  assert.deepEqual(page.state().loaded.s1.events, [])
  assert.equal(page.state().states.s1.status, 'active')
  // Nothing runs: nothing to interrupt.
  assert.equal(await page.state().stopAll('s1'), true)
  assert.deepEqual(page.sent(), [])
})

test('stop on a process that is gone keeps the queue and says so; a refusal keeps it too', async (t) => {
  const page = await withQueue(t, [row('a'), row('p', { paused: true })], {
    routes: {
      [STOP]: [
        reply({ state: state('s1', 'exited', { revision: 2 }) }),
        reply({ error: 'no process' }, 409),
      ],
    },
  })
  assert.equal(await page.state().stop('s1'), true)
  assert.deepEqual(queue(page), ['a:queued', 'p:paused'])
  assert.equal(page.state().queueNotices.s1, ENDED)
  assert.equal(page.state().states.s1.status, 'exited')
  assert.equal(rows(page).length, 2)
  assert.equal(await page.state().stop('s1'), false)
  assert.equal(page.state().error, 'no process')
  assert.deepEqual(queue(page), ['a:queued', 'p:paused'])
})

/** What the server answers to a stop: stdin is closed, the process still runs. */
const stopping = (revision, extra) =>
  state('s1', 'working', { processStatus: 'running', requesting: true, stopping: true, revision, ...extra })

/** A turn runs, two prompts wait, and the server answers the stop when told to. */
async function stopped(t, queue) {
  let respond
  const page = await withQueue(t, queue, {
    routes: { [STOP]: () => new Promise((resolve) => { respond = resolve }) },
  })
  const done = page.state().stop('s1')
  return Object.assign(page, {
    answer: (value) => (respond(reply({ state: value })), done),
    frame: (value) => page.push({ kind: 'state', state: value }),
  })
}

test('a turn that ends while its process is being stopped sends nothing', async (t) => {
  const page = await stopped(t, [row('a'), row('b')])
  page.frame(stopping(2))
  page.push(RESULT)
  assert.equal(await page.answer(stopping(2)), true)
  assert.equal(page.state().queueNotices.s1 ?? '', '', 'the process still runs')
  page.push(RESULT)
  page.frame(stopping(3, { requesting: false, status: 'active' }))
  await settle()
  assert.deepEqual(page.sent(), [STOP])
  assert.deepEqual(queue(page), ['a:queued', 'b:queued'])
  assert.equal(page.state().queueNotices.s1 ?? '', '')

  page.frame(state('s1', 'exited', { revision: 4 }))
  page.push(RESULT)
  await settle()
  assert.deepEqual(page.sent(), [])
  assert.deepEqual(queue(page), ['a:queued', 'b:queued'])
  assert.equal(page.state().queueNotices.s1, ENDED)
  assert.equal(page.state().error, null)
})

for (const first of ['frame', 'answer']) {
  test(`stop by hand keeps the queue; the ${first} with the end comes first`, async (t) => {
    const page = await stopped(t, [row('a'), row('p', { paused: true })])
    const ended = state('s1', 'exited', { revision: 3 })
    if (first === 'frame') page.frame(ended)
    await page.answer(first === 'frame' ? stopping(2) : ended)
    if (first === 'answer') page.frame(ended)
    assert.equal(page.state().states.s1.status, 'exited')
    assert.deepEqual(queue(page), ['a:queued', 'p:paused'])
    assert.equal(page.state().queueNotices.s1, ENDED)
  })
}

test('what the user does while the process is stopping waits too', async (t) => {
  const page = await stopped(t, [row('a'), row('p', { paused: true })])
  await page.answer(stopping(2))
  assert.equal(page.state().resumeQueued('s1', 'p'), true)
  assert.equal(page.state().steerQueued('s1', 'p'), true)
  page.push(RESULT)
  await settle()
  assert.deepEqual(page.sent(), [STOP])
  assert.deepEqual(queue(page), ['p:queued', 'a:queued'])
  page.frame(state('s1', 'exited', { revision: 3 }))
  assert.equal(page.state().queueNotices.s1, ENDED)
})

test('interrupt fails a running compaction; stopTask returns the answer', async (t) => {
  const page = await withQueue(t, [], {
    routes: {
      'POST /api/sessions/s1/interrupt': [reply({ state: state('s1', 'active', { revision: 2 }) })],
      'POST /api/sessions/s1/tasks/t%201/stop': reply({ ok: true, taskId: 't 1', response: { a: 1 } }),
    },
  })
  page.store.setState({
    compactions: { s1: { phase: 'working', queued: false, at: 1, metadata: null } },
  })
  assert.equal(await page.state().interrupt('s1'), true)
  assert.equal(page.state().compactions.s1.phase, 'failed')
  assert.deepEqual(await page.state().stopTask('s1', ' t 1 '), { ok: true, taskId: 't 1', response: { a: 1 } })
  assert.equal(await page.state().stopTask('s1', ' '), null)
  assert.equal(page.state().error, 'Task id is empty.')
  assert.equal(await page.state().stopTask('s1', 'other'), null)
})

test('a prompt with a file shows at once and is replaced by its echo', async (t) => {
  const page = await startStore(t, {
    files: ['attachments.ts'],
    routes: {
      ...OK,
      'POST /api/sessions/attachments': reply({ id: 'f1', name: 'a.txt', mime: 'text/plain', size: 3, kind: 'file' }),
    },
  })
  const [attachments] = page.extra
  // The fake fetch reads JSON bodies, so the upload body is a JSON string.
  const file = Object.assign(new String('"abc"'), { name: 'a.txt', type: 'text/plain', size: 3 })
  await attachments.uploadAttachment(file)
  page.store.setState({ states: { s1: state('s1', 'active') }, loaded: { s1: loaded() } })

  const sending = page.state().send('s1', 'read it', ['f1'])
  const [optimistic] = page.state().loaded.s1.events
  assert.match(optimistic.event.uuid, /^optimistic-/)
  assert.equal(optimistic.event.skein_pending, true)
  assert.deepEqual(optimistic.event.skein_attachments.map((item) => item.name), ['a.txt'])
  assert.equal(await sending, true)
  assert.deepEqual(page.requests.at(-1).body, { text: 'read it', attachments: ['f1'] })
  page.push({
    kind: 'event',
    sessionId: 's1',
    event: {
      type: 'user', uuid: 'local-1', skein_local: true,
      message: { content: [{ type: 'text', text: 'read it' }] },
    },
  })
  const { events } = page.state().loaded.s1
  assert.deepEqual(events.map((entry) => entry.event.uuid), ['local-1'])
  assert.equal(events[0].event.skein_attachments[0].id, 'f1')

  // A refused send takes the optimistic row away again.
  page.routes[SEND('s1')] = reply({ error: 'no' }, 500)
  page.store.setState({ states: { s1: state('s1', 'active') } })
  assert.equal(await page.state().send('s1', 'again', ['f1']), false)
  assert.equal(page.state().loaded.s1.events.length, 1)
})
