// The queue's own send at the edges of a turn: a result that arrives before
// the POST of the row it sent is answered.
import test from 'node:test'
import assert from 'node:assert/strict'
import { CONSENT, RESULT, SEND, STALE, holdNextSend, inspection, liveQueue, meta, reply, row, rowsOf, settle, state } from './store-harness.mjs'

/** A turn of `s1` runs over these rows; its result posts the head, whose POST is held. */
async function drainHeld(t, ids = ['a', 'b'], extra = {}) {
  const page = await liveQueue(t, ids.map((id) => row(id)), { status: 'working', ...extra })
  const answer = holdNextSend(page)
  page.turnEnds()
  await settle()
  return Object.assign(page, { answer })
}

test('a turn that ends before the queue\'s own send is answered: the next row goes out at the stale answer', async (t) => {
  const page = await drainHeld(t)
  page.turnEnds()
  await settle()
  page.answer(STALE)
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['prompt a', 'prompt b'], []])
})

test('the queue\'s send answered while its turn runs: the next row goes out once, at that turn\'s result', async (t) => {
  const page = await drainHeld(t)
  page.answer()
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['prompt a'], [['prompt b', 'queued', undefined]]])
  page.turnEnds()
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['prompt b'], []])
})

test('a turn that ends before the queue\'s own send is refused: the row fails and holds the queue', async (t) => {
  const page = await drainHeld(t)
  page.turnEnds()
  await settle()
  page.answer(reply({ error: 'refused' }, 500))
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['prompt a'], [['prompt b', 'queued', undefined], ['prompt a', 'failed', 'refused']]])
})

for (const [how, process] of [['stopping', state('s1', 'active', { revision: 30, stopping: true })], ['ended', state('s1', 'exited', { revision: 30 })]]) {
  test(`a turn that ends before the queue's own send is answered posts nothing more when the process is ${how}`, async (t) => {
    const page = await drainHeld(t)
    page.turnEnds()
    page.push({ kind: 'state', state: process })
    await settle()
    page.answer(STALE)
    await settle()
    assert.deepEqual([page.texts(), rowsOf(page)], [['prompt a'], [['prompt b', 'queued', undefined]]])
  })
}

test('two results before the queue\'s send is answered: one row goes out at the answer, the last at its result', async (t) => {
  const page = await drainHeld(t, ['a', 'b', 'c'])
  page.turnEnds()
  page.turnEnds()
  await settle()
  assert.deepEqual(page.texts(), ['prompt a'], 'one POST unanswered at a time')
  page.answer(STALE)
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['prompt b'], [['prompt c', 'queued', undefined]]])
  page.turnEnds()
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['prompt c'], []])
})

test('a result missed by the queue\'s send is dropped when that send is accepted into a turn; a later refused send drains nothing', async (t) => {
  const page = await drainHeld(t)
  page.push(RESULT)
  page.answer()
  await settle()
  // The result's own state message, older than the answer of a send taken after it.
  page.pushState('active', 12)
  page.push({ kind: 'state', state: state('s1', 'active', { revision: 20 }) })
  const refuse = holdNextSend(page)
  const typed = page.state().send('s1', 'two')
  await settle()
  refuse(reply({ error: 'refused' }, 500))
  assert.equal(await typed, false)
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['prompt a', 'two'], [['prompt b', 'queued', undefined]]])
})

/**
 * As `drainHeld` over `ids`, while the store shows a turn: a result, then the
 * answer `value` to the held send. Its state message has not come yet.
 */
async function answeredBeforeState(t, ids, value) {
  const page = await drainHeld(t, ids)
  page.pushState('working')
  page.push(RESULT)
  page.answer(value)
  await settle()
  return page
}

const waiting = (...ids) => ids.map((id) => [`prompt ${id}`, 'queued', undefined])

test('a result, then the answer to the queue\'s held send, then the state message: the waiting row is posted once', async (t) => {
  const page = await answeredBeforeState(t, ['a', 'b'], STALE)
  page.push({ kind: 'state', state: state('s2', 'active') })
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['prompt a'], waiting('b')], 'another session\'s state drains nothing here')
  page.pushState('active')
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['prompt b'], []])
})

for (const [title, value, frame, posted, left] of [
  ['two rows behind a send answered between a result and its state message go out once each, in order', STALE, undefined, ['prompt b'], waiting('c')],
  ['a send taken into a turn after the result whose older state message follows its answer: the next row goes out once, at that turn\'s result', undefined, 13, [], waiting('b', 'c')],
]) {
  test(title, async (t) => {
    const page = await answeredBeforeState(t, ['a', 'b', 'c'], value)
    page.pushState('active', frame)
    await settle()
    assert.deepEqual([page.texts(), rowsOf(page)], [['prompt a', ...posted], left])
    page.resultThenState()
    await settle()
    assert.deepEqual([page.texts(), rowsOf(page)], [left.slice(0, 1).map(([text]) => text), left.slice(1)])
  })
}

test('a second result before a missed result\'s state message replaces it: one row goes out', async (t) => {
  const page = await answeredBeforeState(t, ['a', 'b', 'c'])
  page.push(RESULT)
  await settle()
  page.pushState('active')
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['prompt a', 'prompt b'], waiting('c')])
})

test('the queue\'s send on one session neither holds a result on another nor drains there at its answer', async (t) => {
  const page = await drainHeld(t, ['a', 'b'], {
    routes: { [SEND('s2')]: reply({ state: state('s2', 'working', { revision: 2 }) }) },
    seed: { sessions: [meta('s1'), meta('s2')], states: { s1: state('s1', 'working'), s2: state('s2', 'active') }, queues: { s1: [row('a'), row('b')], s2: [row('x'), row('y')] } },
  })
  page.push({ ...RESULT, sessionId: 's2' })
  await settle()
  page.answer()
  await settle()
  assert.deepEqual(page.requests.filter(({ name }) => name === SEND('s2')).map(({ body }) => body.text), ['prompt x'])
  assert.deepEqual(page.state().queues.s2.map((item) => item.id), ['y'])
  assert.deepEqual([page.texts(), rowsOf(page)], [['prompt a'], [['prompt b', 'queued', undefined]]])
})

test('a result while the consent sheet holds a resumed row that is then cancelled sends nothing and asks once', async (t) => {
  const page = await liveQueue(t, [row('a', { paused: true })], { routes: { [CONSENT]: reply(inspection()) } })
  const resumed = page.state().resumeQueued('s1', 'a')
  await settle()
  page.push(RESULT)
  page.state().resolveMcpConsent({ cancel: true })
  await resumed
  await settle()
  assert.equal(page.requests.filter(({ name }) => name === CONSENT).length, 1)
  assert.equal(page.state().mcpConsent, null)
  assert.deepEqual([page.texts(), rowsOf(page)], [[], [['prompt a', 'queued', undefined]]])
})
