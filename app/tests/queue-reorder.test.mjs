// Reordering the queue on the live route, by drag and by keyboard (AGENTS.md,
// "Queue hover and drag handles"). The queue is made the way a user makes it:
// a held prompt that failed to resume (`page.route` refuses its one `/send`),
// a turn the stub CLI keeps open (`[stub:hold]`) and prompts sent or held
// meanwhile. Nothing is written into the store.
//
// A drag is a real one: `page.mouse.down`, several `mouse.move` and `mouse.up`
// on the grip make Chromium fire native dragstart, dragenter, dragover,
// dragleave, drop and dragend with one shared DataTransfer, as the queue hook
// expects (`application/x-skein-queue`).
import test from 'node:test'
import assert from 'node:assert/strict'
import { card, field } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { openCard } from './unsent-page.mjs'

const ui = useFixtureBrowser()

const SHOWN = [
  ['runnable', 'a'], ['runnable', 'b'], ['runnable', 'c'], ['failed', 'f'], ['paused', 'p'], ['paused', 'q'],
]

/** Group and prompt of every row, in the order shown. */
const shown = (page) =>
  page.locator('.composer-queue-row').evaluateAll((all) =>
    all.map((row) => [row.dataset.group, row.querySelector('.composer-queue-text')?.textContent]),
  )
const rowOf = (page, text) =>
  page.locator('.composer-queue-row').filter({ has: page.locator('.composer-queue-text', { hasText: new RegExp(`^${text}$`) }) })

/** Type a prompt and send it, or hold it as a paused row. */
async function put(page, text, how = 'send') {
  await field(page).fill(text)
  if (how === 'send') await field(page).press('Control+Enter')
  else {
    await page.getByRole('button', { name: /^Prompt options/ }).click()
    await page.getByRole('menuitem', { name: /queue paused/ }).click()
  }
  await page.waitForFunction(() => document.querySelector('.composer-input').value === '')
}

/** Session `index` with the queue `SHOWN`, the card open. */
async function queueOn(t, index) {
  const { id } = ui.fixture.sessions[index]
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${id}`, {
    calls: true,
    // The one `/send` this file refuses on purpose; the browser logs its status.
    allow: [/status of 500/],
  })
  await card(page).waitFor()
  await openCard(page)
  await put(page, 'f', 'hold')
  await page.route('**/send', (route) => route.fulfill({ status: 500, json: { error: 'refused' } }), { times: 1 })
  await rowOf(page, 'f').hover()
  await page.getByRole('button', { name: /^Resume paused .*: f$/ }).click()
  await page.locator('.composer-queue-row.is-failed').waitFor()
  await put(page, '[stub:hold] work')
  await page.getByText('working', { exact: true }).first().waitFor()
  for (const text of ['a', 'b', 'c']) await put(page, text)
  for (const text of ['p', 'q']) await put(page, text, 'hold')
  assert.deepEqual(await shown(page), SHOWN, 'queued, then failed, then paused')
  await page.mouse.move(2, 2)
  return page
}

/**
 * Note every drag event from now on: where it went (`row` is the prompt of the
 * row it is in), whether it got past the rows to the page, and the drop effect.
 */
const recordDrags = (page) =>
  page.evaluate(() => {
    const listening = Array.isArray(window.drags)
    window.drags = []
    if (listening) return
    const rowText = (node) => node.closest?.('.composer-queue-row')?.querySelector('.composer-queue-text')?.textContent
    for (const type of ['dragstart', 'dragenter', 'dragover', 'dragleave', 'drop', 'dragend']) {
      document.addEventListener(type, (event) => {
        window.drags.push({ type, row: rowText(event.target) ?? null, phase: 'capture' })
      }, true)
      document.addEventListener(type, (event) => {
        window.drags.push({ type, row: rowText(event.target) ?? null, phase: 'page', effect: event.dataTransfer.dropEffect })
      })
    }
  })
const drags = (page) => page.evaluate(() => window.drags)
/** What the browser made of the drop: the drop effect at dragend. */
const outcome = (seen) => seen.filter(({ type, phase }) => type === 'dragend' && phase === 'page').map(({ effect }) => effect)

/** Press the grip of row `from` and move in steps to `share` of the height of row `to`. */
async function dragGrip(page, from, to, share) {
  await rowOf(page, from).locator('.composer-queue-text').hover()
  const grip = await rowOf(page, from).locator('.composer-queue-grip').boundingBox()
  const target = await rowOf(page, to).boundingBox()
  const start = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 }
  const end = { x: target.x + 60, y: target.y + target.height * share }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  for (let step = 1; step <= 8; step += 1) {
    await page.mouse.move(start.x + ((end.x - start.x) * step) / 8, start.y + ((end.y - start.y) * step) / 8)
  }
}

/** Tab from the queue's toggle to the grip of row `text`, as a keyboard user does. */
async function tabTo(page, text) {
  const grip = rowOf(page, text).locator('.composer-queue-grip')
  const focused = () => grip.evaluate((node) => node === document.activeElement)
  if (!(await page.locator('.composer-queue-list').evaluate((list) => list.contains(document.activeElement)))) {
    await page.locator('.composer-queue-toggle').focus()
  }
  for (let tab = 0; tab < 40 && !(await focused()); tab += 1) await page.keyboard.press('Tab')
  assert.equal(await focused(), true, `Tab reaches the grip of ${text}`)
  return grip
}

const composerState = (page) => card(page).getAttribute('data-composer-state')

test('a drag moves the same row within its group and the composer stays open', async (t) => {
  const page = await queueOn(t, 0)
  await recordDrags(page)
  await page.evaluate(() => {
    window.dragged = [...document.querySelectorAll('.composer-queue-row')][0]
  })
  await dragGrip(page, 'a', 'c', 0.75)
  await page.locator('.composer-queue-list.is-reordering').waitFor()
  assert.deepEqual((await shown(page)).slice(0, 3), [['runnable', 'b'], ['runnable', 'c'], ['runnable', 'a']], 'it moves while dragged')
  assert.equal(await composerState(page), 'expanded')
  await page.mouse.up()
  await page.locator('.composer-queue-list:not(.is-reordering)').waitFor()

  assert.deepEqual(await shown(page), [SHOWN[1], SHOWN[2], SHOWN[0], ...SHOWN.slice(3)])
  assert.equal(await rowOf(page, 'a').evaluate((row) => row === window.dragged), true, 'the same element')
  assert.equal(await page.evaluate(() => document.activeElement.className), 'composer-queue-grip', 'a mouse drag leaves the focus on its grip')
  assert.equal(await page.locator('.composer-queue-row.is-dragging').count(), 0)
  assert.equal(await composerState(page), 'expanded', 'dragging does not fold the composer')
  const seen = await drags(page)
  assert.ok(seen.some(({ type, phase }) => type === 'drop' && phase === 'capture'), 'it was dropped')
  assert.deepEqual(
    seen.filter(({ phase, row, type }) => phase === 'page' && row && type !== 'dragstart' && type !== 'dragend'),
    [],
    'the rows keep enter, over, leave and drop of a queue drag to themselves',
  )
  assert.deepEqual(outcome(seen), ['move'], 'the drop was taken as a move')
  assert.deepEqual(
    page.calls.bodies('/send').map(({ text }) => text),
    ['f', '[stub:hold] work'],
    'a move sends nothing',
  )
})

test('after a drag from a keyboard-focused grip the focus goes back to the prompt', async (t) => {
  const page = await queueOn(t, 1)
  const grip = await tabTo(page, 'b')
  assert.equal(await grip.evaluate((node) => node === document.activeElement && node.matches(':focus-visible')), true)
  await dragGrip(page, 'b', 'a', 0.25)
  await page.locator('.composer-queue-list.is-reordering').waitFor()
  await page.mouse.up()
  await page.locator('.composer-queue-list:not(.is-reordering)').waitFor()
  assert.deepEqual((await shown(page)).slice(0, 3), [['runnable', 'b'], ['runnable', 'a'], ['runnable', 'c']])
  assert.equal(await page.evaluate(() => document.activeElement.className), 'composer-input')
  assert.equal(await composerState(page), 'expanded')
})

test('a failed row has no grip and is no drop target; a row is not dragged into another group', async (t) => {
  const page = await queueOn(t, 2)
  await rowOf(page, 'f').hover()
  assert.equal(await page.locator('[data-group="failed"] .composer-queue-grip').count(), 0, 'failed: no grip')
  assert.equal(await page.locator('[data-group="runnable"] .composer-queue-grip').count(), 3)
  assert.equal(await page.locator('[data-group="paused"] .composer-queue-grip').count(), 2)
  await recordDrags(page)

  await dragGrip(page, 'c', 'f', 0.5)
  await page.locator('.composer-queue-list.is-reordering').waitFor()
  assert.deepEqual(await shown(page), SHOWN, 'over the failed row nothing moves')
  await page.mouse.up()
  await page.locator('.composer-queue-list:not(.is-reordering)').waitFor()
  const seen = await drags(page)
  assert.ok(seen.some(({ type, row }) => type === 'dragover' && row === 'f'), 'the pointer was over the failed row')
  assert.equal(seen.filter(({ type }) => type === 'drop').length, 0, 'the failed row takes no drop')
  assert.deepEqual(outcome(seen), ['none'], 'refused')

  await recordDrags(page)
  await dragGrip(page, 'p', 'b', 0.25)
  await page.locator('.composer-queue-list.is-reordering').waitFor()
  await page.mouse.up()
  await page.locator('.composer-queue-list:not(.is-reordering)').waitFor()
  assert.deepEqual(await shown(page), SHOWN, 'a paused row stays paused')
  assert.equal((await drags(page)).filter(({ type }) => type === 'drop').length, 0)
  assert.equal(await composerState(page), 'expanded')
})

/** The grip of `text` has keyboard focus; press `key` and return the runnable or paused order. */
async function press(page, text, key) {
  const grip = rowOf(page, text).locator('.composer-queue-grip')
  assert.equal(await grip.evaluate((node) => node === document.activeElement), true, `${text} keeps the focus`)
  await page.keyboard.press(key)
  return (await shown(page)).map(([, prompt]) => prompt).join('')
}

test('arrow keys, Home and End move a row within its group and keep its focus', async (t) => {
  const page = await queueOn(t, 3)
  await page.evaluate(() => {
    window.marked = [...document.querySelectorAll('.composer-queue-row')]
  })
  await tabTo(page, 'a')
  assert.equal(await press(page, 'a', 'ArrowDown'), 'bacfpq')
  assert.equal(await press(page, 'a', 'ArrowDown'), 'bcafpq')
  assert.equal(await press(page, 'a', 'ArrowDown'), 'bcafpq', 'not past the failed row')
  assert.equal(await press(page, 'a', 'Home'), 'abcfpq')
  assert.equal(await press(page, 'a', 'ArrowUp'), 'abcfpq', 'the first stays first')
  assert.equal(await press(page, 'a', 'End'), 'bcafpq')
  assert.equal(await press(page, 'a', 'ArrowUp'), 'bacfpq')
  assert.equal(await rowOf(page, 'a').locator('.composer-queue-grip').evaluate((node) => node.matches(':focus-visible')), true)

  // The paused group: its first row does not leave it upwards.
  await tabTo(page, 'p')
  assert.equal(await press(page, 'p', 'ArrowUp'), 'bacfpq')
  assert.equal(await press(page, 'p', 'End'), 'bacfqp')
  assert.equal(await press(page, 'p', 'Home'), 'bacfpq')
  assert.deepEqual(await shown(page), [SHOWN[1], SHOWN[0], ...SHOWN.slice(2)])
  assert.equal(
    await page.evaluate(() => [...document.querySelectorAll('.composer-queue-row')].every((row) => window.marked.includes(row))),
    true,
    'every row is the element it was',
  )
  assert.equal(await composerState(page), 'expanded')
})
