// The queue head says what will happen to the rows that can run: "runs after
// the current turn" only while a turn runs or a prompt is on its way to one,
// "waits for your next prompt" on a live process with neither. On the real
// route with the stub CLI; one typed send is refused with `page.route`, a state
// the stub cannot produce.
//
// A typed send blocks the composer until it is answered, so the runnable row of
// that state is a held row resumed meanwhile. Turns that have to outlast the
// answer to their POST are held (`[stub:hold]`) and ended by "stop turn".
import test from 'node:test'
import assert from 'node:assert/strict'
import { card, field } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'
import {
  RUNS,
  head,
  heads,
  holdNextSend,
  liveIdle,
  recordHead,
  refuse,
  rows,
  settledHead,
  stopTurn,
  submit,
  waitForState,
} from './helpers/queue-head-page.mjs'
import { openCard } from './unsent-page.mjs'

const ui = useFixtureBrowser()

const WAITS = '1 queued · waits for your next prompt'
const sent = (page) => page.calls.bodies('/send').map(({ text }) => text)
const waits = (text) => text.endsWith('waits for your next prompt')

/**
 * Hold a prompt, send another that the server refuses, and resume the held
 * row while that send is unanswered: the row is runnable, no turn runs and
 * nothing is on its way.
 */
async function refusedSendScene(page, id) {
  await field(page).fill('held row')
  await page.getByRole('button', { name: /^Prompt options/ }).click()
  await page.getByRole('menuitem', { name: /queue paused/ }).click()
  await page.locator('[data-group="paused"]').waitFor()

  const refused = await holdNextSend(page, id, refuse)
  await field(page).fill('refused prompt')
  await field(page).press('Control+Enter')
  await refused.posted
  await page.locator('[data-group="paused"] .composer-queue-text').hover()
  await page.getByRole('button', { name: /^Resume paused/ }).click()
  await page.locator('[data-group="runnable"]').waitFor()
  assert.equal(await head(page).textContent(), RUNS, 'a send is on its way')
  refused.release()
  await page.getByText('refused by the test').first().waitFor()
  await waitForState(page, id, { status: 'active', requesting: false, queued: 1 })
}

for (const [index, width] of [[1, 1440], [2, 480]]) {
  test(`after a refused send on an idle process the head waits for the next prompt, uncut at ${width}`, async (t) => {
    const { page, id } = await liveIdle(ui, t, index, { width, refused: true })
    await refusedSendScene(page, id)

    assert.equal(await settledHead(page), WAITS)
    assert.ok(await head(page).evaluate((node) => node.scrollWidth <= node.clientWidth), 'uncut')
    assert.deepEqual(await rows(page), [['runnable', 'held row']])
    assert.equal(await field(page).inputValue(), 'refused prompt', 'the refused prompt stays in the field')
    assert.deepEqual(sent(page), ['start the process', 'refused prompt'])
  })
}

test('the next prompt takes the waiting row: it runs after that turn, the head never waits meanwhile', async (t) => {
  const { page, id } = await liveIdle(ui, t, 3, { refused: true })
  await refusedSendScene(page, id)
  assert.equal(await settledHead(page), WAITS)
  await recordHead(page)

  await submit(page, '[stub:hold] next prompt')
  await waitForState(page, id, { status: 'working', requesting: true, queued: 1 })
  assert.equal(await head(page).textContent(), RUNS)
  assert.deepEqual(sent(page).slice(2), ['[stub:hold] next prompt'], 'the row waits for that turn')

  await stopTurn(page)
  await page.getByText('You said: held row').first().waitFor()
  assert.deepEqual(sent(page).slice(2), ['[stub:hold] next prompt', 'held row'])
  const seen = await heads(page)
  assert.deepEqual(seen.slice(0, 2), [WAITS, RUNS])
  assert.deepEqual(seen.slice(1).filter(waits), [], 'never waits once the prompt is sent')
  assert.equal(seen.at(-1), '(none)', 'the queue is empty')
})

test('an instant next prompt takes the waiting row: its turn ends before the answer, the row still goes out', async (t) => {
  const { page, id } = await liveIdle(ui, t, 0, { refused: true })
  await refusedSendScene(page, id)
  assert.equal(await settledHead(page), WAITS)

  await submit(page, 'instant prompt')
  await page.getByText('You said: held row').first().waitFor()
  assert.deepEqual(sent(page).slice(2), ['instant prompt', 'held row'])
  await head(page).waitFor({ state: 'detached' })
})

test('sending, queueing and draining two rows never shows "waits for your next prompt"', async (t) => {
  const { page, id } = await liveIdle(ui, t, 4)
  await recordHead(page)

  await submit(page, '[stub:hold] long work')
  await waitForState(page, id, { status: 'working', requesting: true, queued: 0 })
  await submit(page, '[stub:hold] first waiting')
  await submit(page, 'second waiting')
  await page.locator('.composer-queue-row').nth(1).waitFor()

  // The first row goes out at the end of this turn and holds its own turn.
  await stopTurn(page)
  await waitForState(page, id, { status: 'working', requesting: true, queued: 1 })
  assert.equal(await head(page).textContent(), RUNS)
  await stopTurn(page)
  await page.getByText('You said: second waiting').first().waitFor()
  await head(page).waitFor({ state: 'detached' })

  assert.deepEqual(sent(page).slice(1), ['[stub:hold] long work', '[stub:hold] first waiting', 'second waiting'])
  const seen = await heads(page)
  assert.ok(seen.includes('2 queued · runs after the current turn'), 'both rows were shown')
  assert.deepEqual(seen.filter(waits), [])
  assert.equal(seen.at(-1), '(none)', 'the queue is empty')
})

// The stub's process is up as soon as it is spawned, and a held POST leaves the
// page at the state before the start: the starting state is set in the page.
test('a starting process with one runnable row reads "runs after the current turn"', async (t) => {
  const { id } = ui.fixture.sessions[5]
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${id}`, { calls: true })
  await card(page).waitFor()
  await openCard(page)
  // A starting state makes the page read the applied settings; the server has
  // no process to ask (409), so they are answered here.
  await page.route(`**/api/sessions/${id}/settings`, (route) =>
    route.fulfill({ json: { applied: { model: null, effort: null } } }),
  )
  await page.evaluate(async (key) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    const { states } = useSessionsStore.getState()
    useSessionsStore.setState({
      states: { ...states, [key]: { ...states[key], sessionId: key, status: 'starting', requesting: false, stopping: false } },
      queues: { [key]: [{ id: 'row-a', text: 'waiting row', createdAt: 1, state: 'queued' }] },
    })
  }, id)
  assert.equal(await settledHead(page), RUNS)
  assert.deepEqual(await rows(page), [['runnable', 'waiting row']])
  assert.deepEqual(sent(page), [], 'nothing was sent')
})
