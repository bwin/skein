// A failed row holds the queue (decision 93): nothing goes out by itself until
// it is retried, edited or cancelled. An action that asks a row to run still sends.
import test from 'node:test'
import assert from 'node:assert/strict'
import { RESULT, endedNotice, liveQueue, row, sentTexts, settle, state } from './store-harness.mjs'

const failed = (id) => row(id, { state: 'failed', error: 'no' })

/** A live process with this queue; every prompt sent starts a turn. */
async function live(t, queue, status = 'active') {
  const page = await liveQueue(t, queue, { status })
  /** Texts sent since the last call. */
  page.texts = async () => {
    await settle()
    return sentTexts(page)
  }
  return page
}

test('a result sends nothing while a row is failed', async (t) => {
  const page = await live(t, [row('a'), failed('f'), row('p', { paused: true })], 'working')
  page.turnEnds()
  assert.deepEqual(await page.texts(), [])
  assert.deepEqual(page.queue(), ['a:queued', 'f:failed', 'p:paused'])
})

test('cancel and edit of another row send nothing either', async (t) => {
  for (const action of ['cancelQueued', 'editQueued']) {
    const page = await live(t, [row('a'), row('b'), failed('f')])
    page.state()[action]('s1', 'a')
    assert.deepEqual(await page.texts(), [], action)
    assert.deepEqual(page.queue(), ['b:queued', 'f:failed'], action)
  }
})

test('cancel or edit of the last failed row lets the queue go on', async (t) => {
  for (const action of ['cancelQueued', 'editQueued']) {
    const page = await live(t, [row('a'), failed('f'), failed('g')])
    page.state()[action]('s1', 'f')
    assert.deepEqual(await page.texts(), [], `${action}: one is still there`)
    page.state()[action]('s1', 'g')
    assert.deepEqual(await page.texts(), ['prompt a'], action)
  }
})

test('retry sends that row next, and the rest after it', async (t) => {
  const page = await live(t, [row('a'), row('b'), failed('f')])
  await page.state().retryQueued('s1', 'f')
  assert.deepEqual(await page.texts(), ['prompt f'])
  page.turnEnds()
  assert.deepEqual(await page.texts(), ['prompt a'])
  page.turnEnds()
  assert.deepEqual(await page.texts(), ['prompt b'])
})

test('retry during a turn goes to the front and waits for the result', async (t) => {
  const page = await live(t, [row('a'), failed('f'), row('p', { paused: true })], 'working')
  await page.state().retryQueued('s1', 'f')
  assert.deepEqual(page.queue(), ['f:queued', 'a:queued', 'p:paused'])
  assert.deepEqual(await page.texts(), [])
  page.turnEnds()
  assert.deepEqual(await page.texts(), ['prompt f'])
})

test('retry of one of two failed rows sends it; the other still holds the queue', async (t) => {
  const page = await live(t, [row('a'), failed('f'), failed('g')])
  await page.state().retryQueued('s1', 'g')
  assert.deepEqual(await page.texts(), ['prompt g'])
  page.turnEnds()
  assert.deepEqual(await page.texts(), [])
  assert.deepEqual(page.queue(), ['a:queued', 'f:failed'])
})

test('steer and resume send although a row is failed, one prompt each', async (t) => {
  const steered = await live(t, [row('a'), row('b'), failed('f')])
  steered.state().steerQueued('s1', 'b')
  assert.deepEqual(await steered.texts(), ['prompt b'])
  steered.turnEnds()
  assert.deepEqual(await steered.texts(), [])

  const resumed = await live(t, [failed('f'), row('p', { paused: true })])
  resumed.state().resumeQueued('s1', 'p')
  assert.deepEqual(await resumed.texts(), ['prompt p'])
  assert.deepEqual(resumed.queue(), ['f:failed'])
})

test('asked for during a turn, that one prompt follows it; the rest is held', async (t) => {
  const f = failed('f')
  const p = row('p', { paused: true })
  const cases = [
    ['steerQueued', 'b', [row('a'), row('b'), f], 'prompt b', ['a:queued', 'f:failed']],
    ['retryQueued', 'g', [row('a'), f, failed('g')], 'prompt g', ['a:queued', 'f:failed']],
    ['resumeQueued', 'p', [f, p], 'prompt p', ['f:failed']],
  ]
  for (const [action, id, queue, text, left] of cases) {
    const page = await live(t, queue, 'working')
    await page.state()[action]('s1', id)
    assert.deepEqual(await page.texts(), [], action)
    page.turnEnds()
    assert.deepEqual(await page.texts(), [text], action)
    page.turnEnds()
    assert.deepEqual(await page.texts(), [], `${action}: only that one`)
    assert.deepEqual(page.queue(), left, action)
  }
})

test('a row asked for and then taken back sends no other row in its place', async (t) => {
  for (const action of ['pauseQueued', 'cancelQueued', 'editQueued']) {
    const page = await live(t, [row('a'), row('b'), failed('f')], 'working')
    page.state().steerQueued('s1', 'b')
    page.state()[action]('s1', 'b')
    page.turnEnds()
    assert.deepEqual(await page.texts(), [], action)
  }
})

test('what was asked for in a turn is forgotten when the process ends', async (t) => {
  const page = await live(t, [row('a'), row('b'), failed('f')], 'working')
  page.state().steerQueued('s1', 'b')
  page.push({ kind: 'state', state: state('s1', 'exited', { revision: 20 }) })
  await page.state().send('s1', 'typed')
  page.push({ kind: 'state', state: state('s1', 'active', { revision: 40 }) })
  page.push(RESULT)
  assert.deepEqual(await page.texts(), ['typed'])
  assert.deepEqual(page.queue(), ['b:queued', 'a:queued', 'f:failed'])
})

test('a typed message goes out directly; its result does not start the queue', async (t) => {
  const page = await live(t, [row('a'), failed('f')])
  assert.equal(await page.state().send('s1', 'typed'), true)
  assert.deepEqual(await page.texts(), ['typed'])
  page.turnEnds()
  assert.deepEqual(await page.texts(), [])
  assert.deepEqual(page.queue(), ['a:queued', 'f:failed'])
})

test('the notice of an ended process names what the queue waits for', async (t) => {
  const page = await live(t, [row('a'), failed('f')], 'working')
  page.push({ kind: 'state', state: state('s1', 'exited', { revision: 20 }) })
  assert.equal(page.state().queueNotices.s1, endedNotice(2, 'retry or cancel the failed one'))
})
