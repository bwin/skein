// The command palette with the mouse, on the real `?session=` route: moving the
// pointer onto a row makes it the active one, a press keeps the focus in the
// search field, and a click runs the row. The copy command is checked with a
// recorder in place of `navigator.clipboard.writeText`, put in before the app
// loads: no permission is granted, so the machine's clipboard is never written.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'

const ui = useFixtureBrowser()

const ID = 'f0e1d2c3-0000-4000-8000-000000000001'
// The commands of a selected session without a process, in their order.
const LABELS = [
  'new session',
  'close current session',
  'stop current session',
  'copy current session id',
  'open mock gallery',
]

const input = (page) => page.locator('.palette-input')
const rowOf = (page, label) => page.locator('.palette-row').filter({ hasText: label })

async function openPalette(t, init) {
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${ID}`, { ready: '.composer-card' })
  if (init) {
    await page.addInitScript(init)
    await page.reload()
    await page.locator('.composer-card').waitFor()
  }
  await page.keyboard.press('Control+k')
  await page.waitForFunction(() => document.activeElement?.classList.contains('palette-input'))
  return page
}

/** Each row's label and whether it is the active one; and the field's active descendant. */
const active = (page) =>
  page.evaluate(() => ({
    rows: [...document.querySelectorAll('.palette-row')].map((row) => [
      row.querySelector('.palette-label').textContent,
      row.getAttribute('aria-selected') === 'true' && row.classList.contains('is-active'),
    ]),
    descendant: document.querySelector('.palette-input').getAttribute('aria-activedescendant'),
  }))

const only = (index) => LABELS.map((label, at) => [label, at === index])

/** The pointer moves onto the middle of the row, as a real mouse does. */
async function pointAt(page, label) {
  const box = await rowOf(page, label).boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 })
}

const notice = (page) => page.locator('.palette-notice').textContent()
const focusInField = (page) =>
  page.evaluate(() => document.activeElement?.classList.contains('palette-input') === true)

test('moving the pointer onto a row makes it the active row, and Enter runs that row', async (t) => {
  const page = await openPalette(t)
  assert.deepEqual(await active(page), { rows: only(0), descendant: 'palette-option-0' })

  await pointAt(page, 'stop current session')
  await page.locator('.palette-row[aria-selected="true"]').filter({ hasText: 'stop current' }).waitFor()
  assert.deepEqual(await active(page), { rows: only(2), descendant: 'palette-option-2' })
  assert.ok(await focusInField(page), 'the focus stays in the search field')

  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.querySelector('.palette-notice').textContent !== 'type @ to search sessions')
  assert.equal(await notice(page), 'not attached — nothing to stop')
})

test('a press on a row keeps the focus in the search field, and the click runs the row', async (t) => {
  const page = await openPalette(t)
  await pointAt(page, 'stop current session')
  await page.mouse.down()
  assert.ok(await focusInField(page), 'the press does not take the focus from the field')
  await page.mouse.up()
  await page.waitForFunction(() => document.querySelector('.palette-notice').textContent !== 'type @ to search sessions')
  assert.equal(await notice(page), 'not attached — nothing to stop')
  assert.ok(await focusInField(page), 'the focus is still in the field after the click')
  assert.equal(await input(page).count(), 1, 'the palette stays open to show why')
})

/**
 * Runs in the page before the app: record what is written to the clipboard,
 * and every execCommand, which never reaches the real one (its copy fallback
 * would write the machine's clipboard).
 */
function recordClipboard() {
  window.copied = []
  window.commands = []
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { recorder: true, writeText: async (text) => void window.copied.push(text) },
  })
  document.execCommand = (command) => {
    window.commands.push(command)
    return false
  }
}

test('a click on "copy current session id" writes the full id to the clipboard and closes the palette', async (t) => {
  const page = await openPalette(t, recordClipboard)
  assert.ok(
    await page.evaluate(
      () =>
        Array.isArray(window.copied) &&
        window.copied.length === 0 &&
        navigator.clipboard.recorder === true &&
        Array.isArray(window.commands),
    ),
    'the clipboard recorder is not installed',
  )
  await pointAt(page, 'copy current session id')
  await page.mouse.down()
  await page.mouse.up()
  await input(page).waitFor({ state: 'detached' })
  assert.deepEqual(await page.evaluate(() => window.copied), [ID])
  assert.ok(
    !(await page.evaluate(() => window.commands)).includes('copy'),
    'no execCommand copy reached the page',
  )
})
