// Sends at the edges of a turn: while the process is being stopped, a retry
// that is refused once more, and a second send before the first is answered.
import test from 'node:test'
import assert from 'node:assert/strict'
import { CONSENT, RESULT, SEND, STALE, endedNotice, holdNextSend, inspection, liveQueue, meta, reply, row, rowsOf, settle, state } from './store-harness.mjs'

test('a prompt typed while the process is stopping waits in the queue, unsent', async (t) => {
  // Only `stopping` says the turn is not over: no request runs, the status is active.
  const page = await liveQueue(t, [], {
    status: 'active',
    process: { processStatus: 'running', stopping: true, requesting: false },
  })
  assert.equal(await page.state().send('s1', 'typed'), true)
  assert.deepEqual(page.texts(), [])
  assert.deepEqual(rowsOf(page), [['typed', 'queued', undefined]])
  page.push(RESULT)
  await settle()
  assert.deepEqual(page.texts(), [])
  page.push({ kind: 'state', state: state('s1', 'exited', { revision: 30 }) })
  assert.deepEqual(rowsOf(page), [['typed', 'queued', undefined]])
  assert.equal(page.state().queueNotices.s1, endedNotice(1))
})

test('a retry refused again keeps the row failed with the new error and holds the queue', async (t) => {
  const page = await liveQueue(t, [row('a'), row('f', { state: 'failed', error: 'first refusal' })], {
    status: 'active',
    routes: { 'POST /api/sessions/s1/send': reply({ error: 'second refusal' }, 500) },
  })
  await page.state().retryQueued('s1', 'f')
  assert.deepEqual(page.texts(), ['prompt f'])
  assert.deepEqual(rowsOf(page), [
    ['prompt a', 'queued', undefined],
    ['prompt f', 'failed', 'second refusal'],
  ])
  assert.equal(page.state().error, 'second refusal')
  page.turnEnds()
  await settle()
  assert.deepEqual(page.texts(), [])
})

/** `s1` with an `active` process and its next send POST held. */
async function heldLive(t, extra) {
  const page = await liveQueue(t, [], { status: 'active', ...extra })
  return Object.assign(page, { answer: holdNextSend(page) })
}

/** As `heldLive`; `text` is typed and its send held. `first` is that send. */
async function oneHeld(t, extra, text = 'one') {
  const page = await heldLive(t, extra)
  const first = page.state().send('s1', text)
  await settle()
  return Object.assign(page, { first })
}

/** As `oneHeld`, then 'two' is sent. */
async function twoBehindOne(t) {
  const page = await oneHeld(t)
  assert.equal(await page.state().send('s1', 'two'), true)
  return page
}

/** The id of the row of `s1` with this text. */
const idOf = (page, text) => page.state().queues.s1.find((item) => item.text === text).id

test('a second typed send before the first is answered waits in the queue', async (t) => {
  const page = await twoBehindOne(t)
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['one'], [['two', 'queued', undefined]]])
})

test('the first send accepted, the queued one goes out at its result, then sends are direct', async (t) => {
  const page = await twoBehindOne(t)
  page.answer()
  assert.equal(await page.first, true)
  assert.deepEqual([page.texts(), rowsOf(page)], [['one'], [['two', 'queued', undefined]]])
  page.turnEnds()
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['two'], []])
  page.turnEnds()
  await settle()
  assert.equal(await page.state().send('s1', 'three'), true)
  assert.deepEqual([page.texts(), rowsOf(page)], [['three'], []])
})

test('the first send refused, the queued one waits unsent for the next prompt', async (t) => {
  const page = await twoBehindOne(t)
  page.answer(reply({ error: 'refused' }, 500))
  assert.equal(await page.first, false)
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page), page.state().error], [['one'], [['two', 'queued', undefined]], 'refused'])
  assert.equal(await page.state().send('s1', 'three'), true, 'the next prompt goes out directly')
  assert.deepEqual(page.texts(), ['three'])
  page.turnEnds()
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['two'], []])
})

test('without a process the sheet holds the first send; the second waits whether it is approved or cancelled', async (t) => {
  for (const approved of [true, false]) {
    const page = await liveQueue(t, [], { routes: { [CONSENT]: reply(inspection()) } })
    const first = page.state().send('s1', 'one')
    await settle()
    assert.equal(await page.state().send('s1', 'two'), true)
    page.state().resolveMcpConsent(approved ? { servers: ['files'] } : { cancel: true })
    assert.equal(await first, approved)
    assert.deepEqual([page.texts(), rowsOf(page)], [approved ? ['one'] : [], [['two', 'queued', undefined]]])
    if (!approved) {
      // The next prompt is not held: it asks again and starts the process.
      const next = page.state().send('s1', 'three')
      await settle()
      page.state().resolveMcpConsent({ servers: ['files'] })
      assert.equal(await next, true)
      assert.deepEqual(page.texts(), ['three'])
    }
    page.turnEnds()
    await settle()
    assert.deepEqual([page.texts(), rowsOf(page)], [['two'], []], String(approved))
  }
})

/** As `twoBehindOne`, then 'three' is sent and steered while 'one' is unanswered. */
async function steeredBehindOne(t) {
  const page = await twoBehindOne(t)
  assert.equal(await page.state().send('s1', 'three'), true)
  assert.equal(page.state().steerQueued('s1', idOf(page, 'three')), true)
  await settle()
  return page
}

test('a steer while a typed send is unanswered posts nothing and puts the row at the front', async (t) => {
  const page = await steeredBehindOne(t)
  assert.deepEqual([page.texts(), rowsOf(page)], [['one'], [['three', 'queued', undefined], ['two', 'queued', undefined]]])
})

test('the first send accepted, the steered row goes out at its result, then the other at the next', async (t) => {
  const page = await steeredBehindOne(t)
  page.answer()
  assert.equal(await page.first, true)
  page.turnEnds()
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['one', 'three'], [['two', 'queued', undefined]]])
  page.turnEnds()
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['two'], []])
})

test('the first send refused, the steered row waits unsent and goes out at the next prompt\'s result', async (t) => {
  const page = await steeredBehindOne(t)
  page.answer(reply({ error: 'refused' }, 500))
  assert.equal(await page.first, false)
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['one'], [['three', 'queued', undefined], ['two', 'queued', undefined]]])
  assert.equal(await page.state().send('s1', 'four'), true, 'the next prompt goes out directly')
  page.turnEnds()
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['four', 'three'], [['two', 'queued', undefined]]])
})

test('a result while a typed send is unanswered posts no queued row; it goes out at the next result', async (t) => {
  const page = await twoBehindOne(t)
  page.push(RESULT)
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['one'], [['two', 'queued', undefined]]])
  page.answer()
  assert.equal(await page.first, true)
  page.turnEnds()
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['two'], []])
})

test('resume, retry, cancel and edit while a typed send is unanswered post nothing; the queued row goes out at the result', async (t) => {
  // The retried row goes out although another row is still failed: it was asked for.
  const failed = row('g', { state: 'failed', error: 'y' })
  const cases = [
    ['resume', [row('p', { paused: true })], (store) => store.resumeQueued('s1', 'p'), 'prompt p'],
    ['retry', [row('f', { state: 'failed', error: 'x' }), failed], (store) => store.retryQueued('s1', 'f'), 'prompt f', [['prompt g', 'failed', 'y']]],
    ['cancel', [row('a'), row('b')], (store) => store.cancelQueued('s1', 'b'), 'prompt a'],
    ['edit', [row('a'), row('b')], (store) => store.editQueued('s1', 'b'), 'prompt a'],
  ]
  for (const [action, queue, act, queued, rest = []] of cases) {
    const page = await oneHeld(t, { seed: { queues: { s1: queue } } })
    await act(page.state())
    await settle()
    assert.deepEqual([page.texts(), rowsOf(page)], [['one'], [[queued, 'queued', undefined], ...rest]], action)
    page.answer()
    assert.equal(await page.first, true, action)
    page.turnEnds()
    await settle()
    assert.deepEqual([page.texts(), rowsOf(page)], [[queued], rest], action)
  }
})

test('a typed send unanswered on one session does not hold a steer on another', async (t) => {
  const page = await oneHeld(t, {
    routes: { [SEND('s2')]: reply({ state: state('s2', 'working', { revision: 2 }) }) },
    seed: {
      sessions: [meta('s1'), meta('s2')],
      states: { s1: state('s1', 'active'), s2: state('s2', 'active') },
      queues: { s1: [], s2: [row('x'), row('y')] },
    },
  })
  assert.equal(page.state().steerQueued('s2', 'y'), true)
  await settle()
  assert.deepEqual(page.requests.filter(({ name }) => name === SEND('s2')).map(({ body }) => body.text), ['prompt y'])
  assert.deepEqual(page.state().queues.s2.map((item) => item.id), ['x'])
})

for (const [title, answer, accepted] of [
  ['a turn that ends before its typed send is answered: the queue drains at the stale answer', STALE, true],
  ['an older turn\'s result before a refused typed send: the queue drains at the refusal', reply({ error: 'refused' }, 500), false],
]) {
  test(title, async (t) => {
    const page = await oneHeld(t, { seed: { queues: { s1: [row('a')] } } }, 'p')
    page.turnEnds()
    await settle()
    page.answer(answer)
    assert.equal(await page.first, accepted)
    await settle()
    assert.deepEqual([page.texts(), rowsOf(page)], [['p', 'prompt a'], []])
  })
}

test('a result, then the answer to a typed send, then the state message: the queued row is posted once', async (t) => {
  const page = await oneHeld(t, { seed: { queues: { s1: [row('a')] } } }, 'p')
  page.pushState('working')
  page.push(RESULT)
  page.answer(STALE)
  assert.equal(await page.first, true)
  page.pushState('active')
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['p', 'prompt a'], []])
})

test('a result while the consent sheet holds a typed send that is then cancelled sends nothing', async (t) => {
  const page = await liveQueue(t, [row('a')], { routes: { [CONSENT]: reply(inspection()) } })
  const first = page.state().send('s1', 'one')
  await settle()
  page.push(RESULT)
  page.state().resolveMcpConsent({ cancel: true })
  assert.equal(await first, false)
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [[], [['prompt a', 'queued', undefined]]])
})

test('a missed result is dropped when the send is accepted into a turn; a later refused send drains nothing', async (t) => {
  const page = await oneHeld(t, { seed: { queues: { s1: [row('a')] } } })
  page.push(RESULT)
  page.answer()
  assert.equal(await page.first, true)
  // The result's own state message, older than the answer of a send taken after it.
  page.pushState('active', 11)
  page.push({ kind: 'state', state: state('s1', 'active', { revision: 20 }) })
  const refuse = holdNextSend(page)
  const second = page.state().send('s1', 'two')
  await settle()
  refuse(reply({ error: 'refused' }, 500))
  assert.equal(await second, false)
  await settle()
  assert.deepEqual([page.texts(), rowsOf(page)], [['one', 'two'], [['prompt a', 'queued', undefined]]])
})

test('a typed send unanswered on one session neither holds a result on another nor drains there at its answer', async (t) => {
  let answer
  const page = await liveQueue(t, [], {
    status: 'active',
    routes: { [SEND('s2')]: () => new Promise((resolve) => { answer = resolve }) },
    seed: {
      sessions: [meta('s1'), meta('s2')],
      states: { s1: state('s1', 'active'), s2: state('s2', 'active') },
      queues: { s1: [row('a')], s2: [row('x')] },
    },
  })
  const other = page.state().send('s2', 'other')
  await settle()
  page.push(RESULT)
  await settle()
  answer(reply({ state: state('s2', 'active', { revision: 3 }) }))
  assert.equal(await other, true)
  await settle()
  assert.deepEqual(page.requests.filter(({ name }) => name === SEND('s2')).map(({ body }) => body.text), ['other'])
  assert.deepEqual(page.state().queues.s2.map((item) => item.id), ['x'])
  assert.deepEqual([page.texts(), rowsOf(page)], [['prompt a'], []])
})

test('a send held on one session does not hold another', async (t) => {
  const page = await heldLive(t, {
    routes: { [SEND('s2')]: reply({ state: state('s2', 'working', { revision: 2 }) }) },
    seed: { sessions: [meta('s1'), meta('s2')], states: { s1: state('s1', 'active'), s2: state('s2', 'active') } },
  })
  void page.state().send('s1', 'one')
  await settle()
  assert.equal(await page.state().send('s2', 'other'), true)
  assert.deepEqual(page.requests.filter(({ name }) => name === SEND('s2')).map(({ body }) => body.text), ['other'])
  assert.deepEqual(page.state().queues.s2 ?? [], [])
})
