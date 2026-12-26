// Decisions 59 and 64: prompts whose process is gone wait. Nothing is sent by
// itself; the next message, or a row the user lets run, takes them up again.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CONSENT, NO_SERVERS, RESULT, SEND, endedNotice, liveQueue, meta, reply, row, settle, state,
} from './store-harness.mjs'

const frame = (status, revision, extra) => ({ kind: 'state', state: state('s1', status, { revision, ...extra }) })
const NOTICE = endedNotice

/** `s1` works on a turn with this queue; every send is answered with a new state. */
async function working(t, queue, seed = {}) {
  const page = await liveQueue(t, queue, {
    status: 'working',
    process: { requesting: true },
    routes: { 'GET /api/sessions/s1': reply({ session: meta('s1'), events: [], importedCount: 0 }) },
    timers: { apis: ['setTimeout'] },
    seed,
  })
  page.state().connect()
  const ends = page.turnEnds
  /** The running turn ends; the result drains. */
  page.turnEnds = async () => {
    ends()
    await settle()
  }
  return page
}

test('with a failed row among the kept ones the next message takes none of them', async (t) => {
  const page = await working(t, [row('a'), row('b'), row('f', { state: 'failed' }), row('p', { paused: true })])
  page.push(frame('exited', 2))
  assert.equal(page.state().queueNotices.s1, NOTICE(4, 'retry or cancel the failed one'))
  page.routes[CONSENT] = reply(NO_SERVERS)
  assert.equal(await page.state().send('s1', 'go on'), true)
  assert.equal(page.state().error, null, 'the inspection was read: no servers')
  await page.turnEnds()
  assert.deepEqual(page.texts(), ['go on'])
  assert.deepEqual(page.queue(), ['a:queued', 'b:queued', 'f:failed', 'p:paused'])
})

test('the next message starts a process that takes the kept rows in order', async (t) => {
  const page = await working(t, [row('a'), row('b'), row('p', { paused: true })])
  page.push(frame('exited', 2))
  page.push(RESULT)
  await settle()
  assert.deepEqual(page.texts(), [], 'a late result sends nothing')
  assert.deepEqual(page.queue(), ['a:queued', 'b:queued', 'p:paused'])
  assert.equal(page.state().queueNotices.s1, NOTICE(3))

  page.routes[CONSENT] = reply(NO_SERVERS)
  assert.equal(await page.state().send('s1', 'go on'), true)
  assert.equal(page.state().error, null, 'the inspection was read: no servers')
  assert.deepEqual(page.texts(), ['go on'])
  assert.equal(page.state().queueNotices.s1, '')
  await page.turnEnds()
  await page.turnEnds()
  await page.turnEnds()
  assert.deepEqual(page.texts(), ['prompt a', 'prompt b'])
  assert.deepEqual(page.queue(), ['p:paused'])
})

test('a row that is on its way when the process ends follows its own answer', async (t) => {
  for (const accepted of [true, false]) {
    const page = await working(t, [row('a'), row('b')], { states: { s1: state('s1', 'active') } })
    let respond
    page.routes[SEND('s1')] = () => new Promise((resolve) => { respond = resolve })
    page.push(RESULT)
    page.push(frame('exited', 4))
    assert.deepEqual(page.queue(), ['a:sending', 'b:queued'])
    respond(
      accepted
        ? reply({ state: state('s1', 'working', { revision: 3 }) })
        : reply({ error: 'No live session is running.' }, 409),
    )
    await settle()
    assert.deepEqual(page.queue(), accepted ? ['b:queued'] : ['b:queued', 'a:failed'])
    assert.equal(page.state().queueNotices.s1, accepted ? NOTICE(1) : NOTICE(2, 'retry or cancel the failed one'), 'the rest still waits')
    assert.equal(page.state().states.s1.status, 'exited')
    assert.equal(page.texts().length, 1)
    t.mock.timers.reset()
  }
})

test('an old frame about the last process says nothing about the new one', async (t) => {
  const page = await working(t, [row('a')], { states: { s1: state('s1', 'working', { revision: 7 }) } })
  page.push(frame('exited', 5))
  assert.equal(page.state().states.s1.status, 'working')
  assert.equal(page.state().queueNotices.s1, undefined)
})

test('a waiting /compact keeps its row; its strip is back when it runs', async (t) => {
  const page = await working(t, [])
  await page.state().send('s1', '/compact')
  assert.equal(page.state().compactions.s1.queued, true)
  page.push(frame('error', 2))
  assert.equal(page.state().compactions.s1, undefined, 'no turn it could be waiting for')
  assert.deepEqual(page.state().queues.s1.map((item) => item.text), ['/compact'])
  page.push(frame('active', 5))
  page.push(RESULT)
  await settle()
  assert.deepEqual(page.texts(), ['/compact'])
  assert.deepEqual([page.state().compactions.s1.phase, page.state().compactions.s1.queued], ['working', false])
})

for (const [name, sessions] of [
  ['is not in the snapshot', []],
  ['is there as ended', [state('s1', 'exited', { revision: 9 })]],
]) {
  test(`after a break a session that ${name} keeps its queue and says why`, async (t) => {
    const page = await working(t, [row('a'), row('p', { paused: true })])
    page.sources[0].onerror()
    page.sources[0].onopen()
    page.push({ kind: 'hello', sessions })
    await settle()
    assert.deepEqual(page.queue(), ['a:queued', 'p:paused'])
    assert.equal(page.state().queueNotices.s1, NOTICE(2))
    assert.deepEqual(page.texts(), [])
  })
}

test('after a break a process that is still there keeps its notice and its queue', async (t) => {
  const page = await working(t, [row('a')])
  page.push({ kind: 'hello', sessions: [state('s1', 'active', { revision: 9 })] })
  await settle()
  assert.deepEqual([page.queue(), page.state().queueNotices.s1, page.texts()], [['a:queued'], undefined, []])
})
