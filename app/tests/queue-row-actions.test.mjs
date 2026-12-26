// The actions of a queue row on the live route, by real clicks after the group
// is revealed by hover: steer, retry, the in-place edit of a paused row, and
// folding the queue (AGENTS.md, "Queue hover and drag handles"). A turn is kept
// open by the stub CLI (`[stub:hold]`); a failed row is one whose `/send` the
// test refuses with `page.route`. Nothing is written into the store.
import test from 'node:test'
import assert from 'node:assert/strict'
import { card, field } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { openCard } from './unsent-page.mjs'

const ui = useFixtureBrowser()

const emptied = (page) => page.waitForFunction(() => document.querySelector('.composer-input').value === '')
const button = (page, name) => page.getByRole('button', { name })
const texts = (page) => page.calls.bodies('/send').map(({ text }) => text)
const order = (page) =>
  page.locator('.composer-queue-row').evaluateAll((rows) =>
    rows.map((row) => `${row.dataset.group}:${row.querySelector('.composer-queue-text, .composer-queue-input').textContent}`),
  )
const textRow = (page, text) => page.locator('.composer-queue-text', { hasText: new RegExp(`^${text}$`) })

/** The session at `index` with its composer open; `allow` as for `openPage`. */
async function session(t, index, allow = []) {
  const url = `${ui.fixture.url}?session=${ui.fixture.sessions[index].id}`
  const page = await openPage(t, ui.browser, url, { calls: true, allow })
  await card(page).waitFor()
  await openCard(page)
  return page
}

async function sendText(page, text) {
  await field(page).fill(text)
  await field(page).press('Control+Enter')
  await emptied(page)
}

/** Hold a prompt from the send menu: a paused row. */
async function holdText(page, text) {
  await field(page).fill(text)
  await button(page, /^Prompt options/).click()
  await page.getByRole('menuitem', { name: /queue paused/ }).click()
  await emptied(page)
}

const stopTurn = async (page) => {
  await button(page, /^Prompt options/).click()
  await page.getByRole('menuitem', { name: /stop turn/ }).click()
}

/** A turn the stub keeps open; what is sent now waits in the queue. */
async function holdTurn(page) {
  await sendText(page, '[stub:hold] work')
  await page.getByText('working', { exact: true }).first().waitFor()
}

test('steer comes before pause on queued rows, paused rows have none; steer moves the row to the front', async (t) => {
  const page = await session(t, 0)
  await holdTurn(page)
  for (const text of ['a', 'b', 'c']) await sendText(page, text)
  await holdText(page, 'p')
  await page.evaluate(() => {
    window.steered = [...document.querySelectorAll('.composer-queue-row')][2]
  })

  await textRow(page, 'a').hover()
  for (const [place, text] of [[1, 'a'], [2, 'b'], [3, 'c']]) {
    const steer = await button(page, `Steer queued message ${place} to the front: ${text}`).boundingBox()
    const pause = await button(page, new RegExp(`^Pause queued message ${place} .*: ${text}$`)).boundingBox()
    assert.ok(steer.width > 0 && steer.x + steer.width <= pause.x, `steer comes first in row ${text}`)
  }
  await textRow(page, 'p').hover()
  await button(page, /^Resume paused message 4/).waitFor()
  assert.equal(await page.locator('[data-group="paused"]').getByRole('button', { name: /^Steer/ }).count(), 0)

  await textRow(page, 'c').hover()
  await button(page, 'Steer queued message 3 to the front: c').click()
  assert.deepEqual(await order(page), ['runnable:c', 'runnable:a', 'runnable:b', 'paused:p'])
  assert.equal(await textRow(page, 'c').evaluate((node) => node.closest('.composer-queue-row') === window.steered), true)
  // During the turn it waits; when the turn ends, the steered row goes first.
  await stopTurn(page)
  await page.waitForFunction(() => document.querySelector('.composer-queue-text')?.textContent !== 'c')
  const calls = page.calls.named(/\/(send|interrupt)$/).map((name) => name.split('/').pop())
  assert.deepEqual(calls.slice(0, 3), ['send', 'interrupt', 'send'])
  assert.deepEqual(texts(page).slice(0, 2), ['[stub:hold] work', 'c'])
})

test('a failed row has no steer and no pause; retry sends it again and it leaves the queue', async (t) => {
  // The refused `/send`; the browser logs its status.
  const page = await session(t, 1, [/status of 500/])
  await holdTurn(page)
  await sendText(page, 'f')
  await sendText(page, 'g')
  await page.route('**/send', (route) => route.fulfill({ status: 500, json: { error: 'refused' } }), { times: 1 })
  await stopTurn(page)
  await page.locator('.composer-queue-row.is-failed').waitFor()
  assert.deepEqual(await order(page), ['runnable:g', 'failed:f'])
  assert.deepEqual(texts(page), ['[stub:hold] work', 'f'])

  await textRow(page, 'f').hover()
  const failed = page.locator('[data-group="failed"]')
  await failed.getByRole('button', { name: /^Retry queued message/ }).waitFor()
  assert.equal(await failed.getByRole('button', { name: /^(Steer|Pause|Resume)/ }).count(), 0)
  await failed.getByRole('button', { name: /^Retry queued message .*: f$/ }).click()
  await page.waitForFunction(() => !document.querySelector('.composer-queue-row.is-failed'))
  await page.getByText('You said: f', { exact: false }).first().waitFor()
  assert.deepEqual(texts(page).slice(0, 3), ['[stub:hold] work', 'f', 'f'])
  assert.equal(await textRow(page, 'f').count(), 0)
})

test('a paused row is edited in place: save keeps the new text, cancel the old one', async (t) => {
  const page = await session(t, 2)
  await holdText(page, 'p')
  await holdText(page, 'q')
  await page.evaluate(() => {
    window.edited = document.querySelector('.composer-queue-row')
  })
  const input = page.locator('.composer-queue-input')
  const editP = async (current) => {
    await textRow(page, current).hover()
    await button(page, `Edit paused message 1 in place: ${current}`).click()
    await input.waitFor()
    assert.equal(await input.evaluate((node) => node === document.activeElement), true, 'the field takes the focus')
  }

  await editP('p')
  await page.keyboard.type(' more')
  assert.equal(await input.inputValue(), 'p more', 'the field starts with the prompt, the caret at its end')
  await input.fill('')
  assert.equal(await button(page, 'save').isDisabled(), true, 'an empty prompt cannot be saved')
  await input.fill('p more')
  await button(page, 'save').click()
  await input.waitFor({ state: 'detached' })
  assert.deepEqual(await order(page), ['paused:p more', 'paused:q'])
  assert.equal(await page.evaluate(() => document.activeElement.className), 'composer-queue-toggle')

  await editP('p more')
  await input.fill('dropped')
  await button(page, 'Cancel editing paused message 1: p more').click()
  await input.waitFor({ state: 'detached' })
  assert.deepEqual(await order(page), ['paused:p more', 'paused:q'])
  assert.equal(await textRow(page, 'p more').evaluate((node) => node.closest('.composer-queue-row') === window.edited), true)
  assert.deepEqual(page.calls.named(/./), [], 'editing sends nothing')

  // What was saved is what goes out.
  await textRow(page, 'p more').hover()
  await button(page, /^Resume paused message 1 .*: p more$/).click()
  await page.waitForFunction(() => document.querySelectorAll('.composer-queue-row').length === 1)
  assert.deepEqual(texts(page), ['p more'])
})

test('the queue head folds the rows away and brings the same queue back', async (t) => {
  const page = await session(t, 3)
  await holdText(page, 'p')
  await holdText(page, 'q')
  const toggle = page.locator('.composer-queue-toggle')
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
  await toggle.click()
  await page.locator('.composer-queue-row').first().waitFor({ state: 'detached' })
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await page.locator('.composer-queue-list').count(), 0)
  assert.equal(await page.locator('.composer-queue-count').textContent(), '2')
  assert.equal(await card(page).getAttribute('data-composer-state'), 'expanded')

  await toggle.click()
  await page.locator('.composer-queue-row').nth(1).waitFor()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
  assert.equal(await toggle.getAttribute('aria-controls'), await page.locator('.composer-queue-list').getAttribute('id'))
  assert.deepEqual(await order(page), ['paused:p', 'paused:q'])
  assert.deepEqual(page.calls.named(/./), [], 'folding sends nothing')
})
