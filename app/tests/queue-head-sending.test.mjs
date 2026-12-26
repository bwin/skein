// While the last runnable row is on its way to the server the queue head reads
// "0 queued · sending 1 now", and beside a paused row "0 queued · 1 paused ·
// sending 1 now"; a row waiting behind it keeps "runs after the current turn",
// and with only a failed row the head reads "no runnable prompts". On the real
// route with the stub CLI; the POST of the queued row is held or refused with
// `page.route`, states the stub cannot produce. Every test has a session of its
// own: the six fixture sessions, then sessions born from the draft. A queued row
// whose instant turn ends before its POST is answered still lets the next row go
// out, at that answer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import {
  RUNS,
  head,
  heads,
  holdNextSend,
  liveIdle,
  queuePaused,
  recordHead,
  refuse,
  rows,
  settledHead,
  stopTurn,
  submit,
  waitForState,
} from './helpers/queue-head-page.mjs'

const ui = useFixtureBrowser()

const SENDING = '0 queued · sending 1 now'
const SENDING_PAUSED = '0 queued · 1 paused · sending 1 now'
const PAUSED_ONLY = '0 queued · 1 paused · not sent until resumed'

/** The state word of every row, as shown. */
const words = (page) => page.locator('.composer-queue-state').allTextContents()

/**
 * Queue `texts` and hold `paused` behind a held turn, and stop that turn while
 * the next POST is held: the first row is on its way to the server. Returns
 * `release`, which lets `reply` answer that POST.
 */
async function sendingScene(page, id, texts, reply = (route) => route.continue(), paused = []) {
  await submit(page, '[stub:hold] long work')
  await waitForState(page, id, { status: 'working', requesting: true, queued: 0 })
  for (const text of texts) await submit(page, text)
  for (const text of paused) await queuePaused(page, text)
  await page.locator('.composer-queue-row').nth(texts.length + paused.length - 1).waitFor()
  const { posted, release } = await holdNextSend(page, id, reply)
  await stopTurn(page)
  await posted
  await page.locator('.composer-queue-state.is-sending').waitFor()
  return release
}

const ONLY = { scene: 'the only row is being sent', paused: [], text: SENDING }
const BESIDE = { scene: 'the only runnable row is being sent beside a paused one', paused: ['paused row'], text: SENDING_PAUSED }
for (const [index, width, { scene, paused, text }] of [
  [1, 1440, ONLY], [2, 480, ONLY], [null, 1440, BESIDE], [null, 480, BESIDE],
]) {
  test(`while ${scene} the head reads "${text}", uncut at ${width}`, async (t) => {
    const { page, id } = await liveIdle(ui, t, index, { width })
    await sendingScene(page, id, ['only row'], undefined, paused)

    assert.equal(await settledHead(page), text)
    assert.ok(await head(page).evaluate((node) => node.scrollWidth === node.clientWidth), 'uncut')
    assert.deepEqual(await rows(page), [['runnable', 'only row'], ...paused.map((row) => ['paused', row])])
    assert.deepEqual(await words(page), ['sending', ...paused.map(() => 'paused')])
  })
}

test(`when the held send beside a paused row is answered the head reads "${PAUSED_ONLY}"`, async (t) => {
  const { page, id } = await liveIdle(ui, t, null)
  const release = await sendingScene(page, id, ['only row'], undefined, ['paused row'])
  assert.equal(await settledHead(page), SENDING_PAUSED)

  release()
  await page.getByText('You said: only row').first().waitFor()
  await page.locator('.composer-queue-state.is-sending').waitFor({ state: 'detached' })
  assert.equal(await settledHead(page), PAUSED_ONLY)
  assert.deepEqual(await rows(page), [['paused', 'paused row']])
})

test('when the held send of the only row is answered the head goes away, never reading "no runnable prompts"', async (t) => {
  const { page, id } = await liveIdle(ui, t, 3)
  await recordHead(page)
  const release = await sendingScene(page, id, ['only row'])
  assert.equal(await settledHead(page), SENDING)

  release()
  await page.getByText('You said: only row').first().waitFor()
  await head(page).waitFor({ state: 'detached' })
  const seen = await heads(page)
  assert.ok(seen.includes(SENDING), 'the sending row was shown')
  assert.deepEqual(seen.filter((text) => text.endsWith('no runnable prompts')), [])
  assert.equal(seen.at(-1), '(none)', 'the queue is empty')
})

test('while the first of two rows is being sent the head reads "1 queued · runs after the current turn"', async (t) => {
  const { page, id } = await liveIdle(ui, t, 4)
  await sendingScene(page, id, ['first row', 'second row'])

  assert.equal(await settledHead(page), RUNS)
  assert.deepEqual(await rows(page), [['runnable', 'first row'], ['runnable', 'second row']])
  assert.deepEqual(await words(page), ['sending', 'queued'])
})

test('with only a failed row, its send refused, the head reads "0 queued · no runnable prompts"', async (t) => {
  const { page, id } = await liveIdle(ui, t, 5, { refused: true })
  const release = await sendingScene(page, id, ['refused row'], refuse)
  release()

  await page.locator('[data-group="failed"]').waitFor()
  assert.equal(await settledHead(page), '0 queued · no runnable prompts')
  assert.deepEqual(await rows(page), [['failed', 'refused row']])
})

test('two waiting rows behind a stopped turn both go out: the second at the answer to the first\'s send', async (t) => {
  const { page, id } = await liveIdle(ui, t, 0)
  await submit(page, '[stub:hold] long work')
  await waitForState(page, id, { status: 'working', requesting: true, queued: 0 })
  await submit(page, 'first waiting')
  await submit(page, 'second waiting')
  await page.locator('.composer-queue-row').nth(1).waitFor()

  await stopTurn(page)
  await page.getByText('You said: first waiting').first().waitFor()
  await page.getByText('You said: second waiting').first().waitFor()
  await head(page).waitFor({ state: 'detached' })
  const sent = page.calls.bodies('/send').map(({ text }) => text)
  assert.deepEqual(sent.slice(-2), ['first waiting', 'second waiting'])
})
