// A prompt of files and no text (decision 83): it is sent from a new session,
// an idle one and a running one (where it queues), it can be held and resumed,
// and a prompt with nothing at all stays blocked.
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { card, field } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { NOTES, PICTURE, attach, openApp, openCard, send, show, type } from './unsent-page.mjs'

const ui = useFixtureBrowser()

const main = (page) => page.locator('.composer-card .split-button-main')
const blocked = (page) => main(page).getAttribute('aria-disabled')
const rows = (page) => page.locator('.composer-queue-row .composer-queue-text').allTextContents()
const transcriptFiles = (page) =>
  page.locator('.transcript .attachment-name').allTextContents()
/** The stub's answer to turn `n` is there: the server's copy of that prompt came before it. */
const answered = (page, n) => page.locator('.transcript', { hasText: `Stub reply ${n}:` }).waitFor()
/** Turn footers with a finish time: that comes only with a turn's result. */
const FINISHED = '.transcript .turn-footer time.turn-footer-finish'
const footers = (page) => page.locator(FINISHED).count()
/** The turns are over: `count` turns of the transcript have their result. */
const turnsEnded = (page, count) =>
  page.waitForFunction(([selector, wanted]) => document.querySelectorAll(selector).length === wanted, [FINISHED, count])
const tip = async (page) => {
  await page.mouse.move(2, 2)
  await main(page).hover()
  const tooltip = page.locator('[role="tooltip"]').last()
  await tooltip.waitFor()
  return tooltip.textContent()
}

async function open(t, index) {
  const { id } = ui.fixture.sessions[index]
  const page = await openApp(t, ui.browser, `${ui.fixture.url}?session=${id}`)
  await show(page, id)
  return { page, id }
}

test('with nothing to send the button is blocked and says how to unblock it', async (t) => {
  const { page } = await open(t, 1)
  assert.equal(await blocked(page), 'true')
  assert.equal(await tip(page), 'Type a prompt or attach a file to send')
  await field(page).fill('  \n ')
  assert.equal(await blocked(page), 'true')
  await main(page).click({ force: true })
  // A send would have gone out before the upload that follows.
  await attach(page, [PICTURE])
  assert.deepEqual(page.bodies('/send'), [])
  assert.equal(await blocked(page), null, 'a file is something to send, whitespace beside it or not')
  assert.match(await tip(page), /^Send prompt/)
})

test('an idle saved session takes files with no text, from the button and from the keys', async (t) => {
  const { page } = await open(t, 1)
  await openCard(page)
  const earlier = await footers(page)
  const first = await attach(page, [PICTURE, NOTES])
  await send(page)
  await page.waitForFunction(() => document.querySelectorAll('.composer-card .attachment-chip').length === 0)
  await page.waitForFunction(() => document.querySelectorAll('.transcript .attachment-name').length >= 2)
  const second = await attach(page, [{ ...NOTES, name: 'again.txt' }])
  await field(page).fill('   ')
  await field(page).press('Control+Enter')
  await page.waitForFunction(() => document.querySelectorAll('.composer-card .attachment-chip').length === 0)
  await page.waitForFunction(() => document.querySelectorAll('.transcript .attachment-name').length >= 3)
  assert.deepEqual(
    page.bodies('/send').map(({ text, attachments }) => [text, attachments]),
    [['', first], ['', second]],
    'an empty text, not spaces',
  )
  // One copy of each message, with its files, after the server's echo too.
  await answered(page, 2)
  await turnsEnded(page, earlier + 2)
  assert.deepEqual((await transcriptFiles(page)).slice(-3).sort(), ['again.txt', 'notes.txt', 'shot.png'])
})

test('a running session queues files with no text, and a held one keeps its files', async (t) => {
  const { page, id } = await open(t, 2)
  // A turn that stays open: what is sent next waits for it.
  await type(page, '[stub:hold] long work')
  await send(page)
  await page.getByText('working', { exact: true }).first().waitFor()
  const ids = await attach(page, [PICTURE])
  await field(page).press('Control+Enter')
  await page.waitForFunction(() => document.querySelectorAll('.composer-queue-row').length === 1)
  assert.deepEqual(page.bodies('/send').slice(1), [], 'it waits for the turn')
  assert.deepEqual(await rows(page), ['shot.png'])
  await page.locator('.composer-queue-text').first().hover()
  assert.equal(await page.getByRole('button', { name: /^Cancel queued message 1: shot\.png$/ }).count(), 1)

  // Hold the next one from the menu: it is saved paused, with its file.
  const more = await attach(page, [{ ...NOTES, name: 'held.txt' }])
  await page.locator('.composer-card .split-button-chev').click()
  await page.locator('[role="menuitem"]', { hasText: 'queue paused' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.composer-queue-row').length === 2)
  assert.deepEqual(await rows(page), ['shot.png', 'held.txt'])
  assert.equal(await page.locator('.composer-queue-row.is-paused').count(), 1)
  assert.deepEqual(page.bodies('/send').slice(1), [])

  const state = await page.evaluate(async (key) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    return useSessionsStore.getState().queues[key].map((item) => [item.text, item.attachments, !!item.paused])
  }, id)
  assert.deepEqual(state, [['', ids, false], ['', more, true]])
})

test('a new session starts with files and no text, named after them', async (t) => {
  const page = await openApp(t, ui.browser, ui.fixture.url)
  await openCard(page)
  await page.locator('.draft-cwd-field input').fill(path.join(ui.fixture.tempDir, 'fixture', 'workspaces'))
  assert.equal(await blocked(page), 'true')
  const ids = await attach(page, [PICTURE, NOTES])
  assert.equal(await blocked(page), null)
  await send(page)
  await page.waitForFunction(() => document.querySelector('.draft-cwd-bar') === null)
  const [body, ...others] = page.bodies('/send')
  assert.deepEqual([body.text, body.attachments, others.length], ['', ids, 0])
  await page.locator('.session-title-text', { hasText: 'shot.png + 1 more' }).waitFor()
  await page.locator('.session-row-title', { hasText: 'shot.png + 1 more' }).first().waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.transcript .attachment-name').length >= 2)
  await answered(page, 1)
  await turnsEnded(page, 1)
  assert.deepEqual((await transcriptFiles(page)).sort(), ['notes.txt', 'shot.png'], 'one copy')
  assert.equal(await card(page).count(), 1)
})
