// A stop races the turn it ends: a result may come before the server has
// answered the stop. The queue is held until that answer, and only until then.
import test from 'node:test'
import assert from 'node:assert/strict'
import { RESULT, endedNotice, liveQueue, reply, row, settle, state } from './store-harness.mjs'

const STOP = 'POST /api/sessions/s1/stop'
const INTERRUPT = 'POST /api/sessions/s1/interrupt'

/** A turn runs on `s1` and two prompts wait; `routes` answer the stop. */
const turnWithTwoWaiting = (t, routes) =>
  liveQueue(t, [row('a'), row('b')], { status: 'working', process: { requesting: true }, routes })

test('a result that comes before the stop is answered sends no queued prompt', async (t) => {
  let answerStop
  const page = await turnWithTwoWaiting(t, {
    [STOP]: () => new Promise((resolve) => { answerStop = resolve }),
  })
  const stopped = page.state().stop('s1')
  // No state frame says "stopping" yet: only the hold keeps the queue.
  page.push(RESULT)
  await settle()
  assert.equal(page.state().states.s1.stopping, false)
  assert.deepEqual(page.texts(), [])
  assert.deepEqual(page.queue(), ['a:queued', 'b:queued'])

  answerStop(reply({
    state: state('s1', 'working', { processStatus: 'running', stopping: true, revision: 30 }),
  }))
  assert.equal(await stopped, true)
  page.push({ kind: 'state', state: state('s1', 'exited', { revision: 31 }) })
  await settle()
  assert.deepEqual(page.texts(), [])
  assert.deepEqual(page.queue(), ['a:queued', 'b:queued'])
  assert.equal(page.state().queueNotices.s1, endedNotice(2))
})

test('a refused stop releases the hold: the next result sends the next prompt', async (t) => {
  const page = await turnWithTwoWaiting(t, { [STOP]: reply({ error: 'cannot stop now' }, 409) })
  assert.equal(await page.state().stop('s1'), false)
  assert.equal(page.state().error, 'cannot stop now')
  assert.deepEqual(page.queue(), ['a:queued', 'b:queued'])
  page.turnEnds()
  await settle()
  assert.deepEqual(page.texts(), ['prompt a'])
  assert.deepEqual(page.queue(), ['b:queued'])
})

test('a refused interrupt in stop-all is reported and the dropped queue stays dropped', async (t) => {
  const page = await turnWithTwoWaiting(t, { [INTERRUPT]: reply({ error: 'cannot interrupt' }, 409) })
  assert.equal(await page.state().stopAll('s1'), false)
  assert.equal(page.state().error, 'cannot interrupt')
  assert.deepEqual(page.state().queues.s1, [])
  assert.equal(page.state().queueNotices.s1, '2 queued messages dropped')
  assert.deepEqual(page.state().loaded.s1.events, [])
  page.turnEnds()
  await settle()
  assert.deepEqual(page.texts(), [])
})

/** A compaction in `phase` on `s1`; a queued one waits for its `/compact` row. */
const compaction = (phase, queued = false) =>
  ({ compactions: { s1: { phase, queued, at: 1, metadata: null } } })

/** `action` on `s1` with this queue and compaction; `answer` answers its POST to `route`. */
async function endWith(t, action, route, queue, seed, answer, process = { requesting: true }) {
  const page = await liveQueue(t, queue, { status: 'working', process, routes: { [route]: answer }, seed })
  const ok = await page.state()[action]('s1')
  return { ok, page, sent: page.requests.map(({ name }) => name) }
}

/** Stop-all on `s1` with this queue, compaction and answer to the interrupt. */
const stopAllWith = (t, ...rest) => endWith(t, 'stopAll', INTERRUPT, ...rest)
/** Stop on `s1` with this queue, compaction and answer to the stop. */
const stopWith = (t, ...rest) => endWith(t, 'stop', STOP, ...rest)

const REFUSED = reply({ error: 'cannot interrupt' }, 409)
const ACCEPTED = reply({ state: state('s1', 'active', { revision: 20 }) })

test('a refused interrupt in stop-all leaves a running compaction running', async (t) => {
  const { ok, page } = await stopAllWith(t, [row('a')], compaction('working'), REFUSED)
  assert.equal(ok, false)
  assert.equal(page.state().compactions.s1?.phase, 'working')
})

test('an accepted interrupt in stop-all marks a running compaction as failed', async (t) => {
  const { ok, page } = await stopAllWith(t, [row('a')], compaction('working'), ACCEPTED)
  assert.equal(ok, true)
  assert.equal(page.state().compactions.s1?.phase, 'failed')
})

test('a refused interrupt in stop-all clears a compaction whose /compact row was dropped', async (t) => {
  const queue = [row('a'), row('c', { text: '/compact' })]
  const { ok, page } = await stopAllWith(t, queue, compaction('requested', true), REFUSED)
  assert.equal(ok, false)
  assert.deepEqual(page.state().queues.s1, [])
  assert.equal(page.state().compactions.s1, undefined)
})

test('stop-all with nothing to interrupt posts nothing and fails a running compaction', async (t) => {
  const { ok, page, sent } = await stopAllWith(t, [row('a')], compaction('working'), REFUSED, {})
  assert.equal(ok, true)
  assert.deepEqual(sent, [])
  assert.deepEqual(page.state().queues.s1, [])
  assert.equal(page.state().compactions.s1?.phase, 'failed')
})

const STOP_REFUSED = reply({ error: 'cannot stop now' }, 409)

test('a refused stop leaves a running compaction running and reports the server error', async (t) => {
  const { ok, page } = await stopWith(t, [row('a')], compaction('working'), STOP_REFUSED)
  assert.equal(ok, false)
  assert.equal(page.state().error, 'cannot stop now')
  assert.equal(page.state().compactions.s1?.phase, 'working')
})

test('an accepted stop clears a running compaction', async (t) => {
  const answer = reply({ state: state('s1', 'working', { processStatus: 'running', stopping: true, revision: 20 }) })
  const { ok, page } = await stopWith(t, [row('a')], compaction('working'), answer)
  assert.equal(ok, true)
  assert.equal(page.state().compactions.s1, undefined)
})

test('a refused stop keeps a queued compaction and its /compact row', async (t) => {
  const queue = [row('a'), row('c', { text: '/compact' })]
  const { ok, page } = await stopWith(t, queue, compaction('requested', true), STOP_REFUSED)
  assert.equal(ok, false)
  assert.deepEqual(page.queue(), ['a:queued', 'c:queued'])
  assert.deepEqual(page.state().compactions.s1, { phase: 'requested', queued: true, at: 1, metadata: null })
})

test('a stop whose request fails leaves a running compaction running', async (t) => {
  const unreachable = () => { throw new TypeError('fetch failed') }
  const { ok, page } = await stopWith(t, [row('a')], compaction('working'), unreachable)
  assert.equal(ok, false)
  assert.equal(page.state().error, 'skein cannot reach its local server.')
  assert.equal(page.state().compactions.s1?.phase, 'working')
})
