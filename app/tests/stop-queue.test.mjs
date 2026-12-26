// "Stop" with waiting prompts against the real server: the turn still ends while
// its process is being stopped. No route is replaced and nothing is written into
// the store; the stub CLI holds the turn (`[stub:hold]`).
import test from 'node:test'
import assert from 'node:assert/strict'
import { card, field } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { openCard, type } from './unsent-page.mjs'

const ui = useFixtureBrowser()

const ENDED = "Claude's process ended · 2 prompts wait until you send or resume one"

/** Note every state the store goes through, with the notice shown at that time. */
const watch = (page, id) =>
  page.evaluate(async (key) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    window.seen = []
    useSessionsStore.subscribe(({ states, queueNotices }) => {
      const { status, stopping, requesting } = states[key] ?? {}
      window.seen.push({ status, stopping, requesting, notice: queueNotices[key] ?? '' })
    })
  }, id)

const rows = (page) =>
  page.locator('.composer-queue-row').evaluateAll((all) =>
    all.map((row) => [row.dataset.group, row.querySelector('.composer-queue-text').textContent]),
  )
const sent = (page) => page.calls.bodies('/send').map(({ text }) => text)

async function submit(page, text) {
  await type(page, text)
  await field(page).press('Control+Enter')
  await page.waitForFunction(() => document.querySelector('.composer-input').value === '')
}

test('a turn that ends during the stop sends nothing; the next message goes on', async (t) => {
  const { id } = ui.fixture.sessions[1]
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${id}`, { calls: true })
  await card(page).waitFor()
  await openCard(page)
  await submit(page, '[stub:hold] long work')
  // The server says so; until then a second prompt would go out directly.
  await page.getByText('working', { exact: true }).first().waitFor()
  await submit(page, 'first waiting')
  await submit(page, 'second waiting')
  const waiting = [['runnable', 'first waiting'], ['runnable', 'second waiting']]
  await page.locator('.composer-queue-row').nth(1).waitFor()
  assert.deepEqual(await rows(page), waiting)
  await watch(page, id)

  await page.keyboard.press('Control+k')
  await page.locator('.palette-input').fill('stop current')
  await page.keyboard.press('Enter')
  await page.waitForFunction(
    (text) => document.querySelector('.composer-queue-notice')?.textContent === text,
    ENDED,
  )
  const seen = await page.evaluate(() => window.seen)
  assert.ok(
    seen.some(({ stopping, requesting }) => stopping && !requesting),
    'the turn ended while the process was being stopped',
  )
  assert.deepEqual(
    seen.filter(({ status, notice }) => notice === ENDED && status !== 'exited'),
    [],
    'the notice waits for the end of the process',
  )
  assert.deepEqual(await rows(page), waiting)
  assert.deepEqual(sent(page), ['[stub:hold] long work'])
  assert.equal(page.calls.named(/\/stop$/).length, 1)

  await submit(page, 'go on')
  await page.waitForFunction(
    () => document.querySelector('.composer-queue-text')?.textContent !== 'first waiting',
  )
  assert.deepEqual(sent(page).slice(1, 3), ['go on', 'first waiting'])
})
