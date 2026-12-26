// A stop that a second window starts disables the prompt of this window while it
// has the focus. The card stays open and the focus comes back with the prompt,
// unless the user moved it; a press outside the card still folds it. On the real
// route with the stub CLI and nothing written into the store: `[stub:hold]` keeps
// a turn open, `[stub:ignore-end]` keeps the stop going (about 2 s) until the
// server ends the process. Every test has a fixture session of its own.
import test from 'node:test'
import assert from 'node:assert/strict'
import { card, field } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { frames } from './helpers/page-probes.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { head, liveIdle, submit, waitForState } from './helpers/queue-head-page.mjs'

const ui = useFixtureBrowser()

/** The card's state and the accessible name of what has the focus ('prompt' for the prompt). */
const look = (page) =>
  page.evaluate(() => {
    const active = document.activeElement
    const prompt = document.querySelector('.composer-input')
    return {
      state: document.querySelector('.composer-card').dataset.composerState,
      focus: active === prompt ? 'prompt' : (active.getAttribute('aria-label') ?? active.tagName),
    }
  })
const disabled = (page, yes) =>
  page.waitForFunction((want) => document.querySelector('.composer-input').disabled === want, yes)

/** A second window on the session stops it from the command palette. */
async function stopFromSecondWindow(t, id) {
  const other = await openPage(t, ui.browser, `${ui.fixture.url}?session=${id}`)
  await card(other).waitFor()
  await other.getByText('working', { exact: true }).first().waitFor()
  await other.keyboard.press('Control+k')
  await other.locator('.palette-input').fill('stop current')
  await other.keyboard.press('Enter')
}

const OPEN = { state: 'expanded', focus: 'prompt' }
const ROWS = [
  {
    index: 0, width: 1440, end: OPEN,
    title: 'a stop from a second window leaves the card open, the queue head shown and the focus back in the prompt, at 1440',
  },
  {
    index: 1, width: 480, end: OPEN,
    title: 'a stop from a second window leaves the card open, the queue head shown and the focus back in the prompt, at 480',
  },
  {
    index: 2, width: 1440, end: { state: 'expanded', focus: 'Attach files' },
    act: (page) => page.keyboard.press('Tab'),
    title: 'Tab during a stop from a second window moves the focus to "Attach files" in the open card; it stays there when the stop ends',
  },
  {
    index: 3, width: 1440, end: { state: 'compact', focus: 'Filter sessions' },
    act: (page) => page.getByLabel('Filter sessions').click(),
    title: 'a press on "Filter sessions" during a stop from a second window folds the card; the focus stays on the filter when the stop ends',
  },
]

for (const { index, width, end, act, title } of ROWS) {
  test(title, async (t) => {
    const { page, id } = await liveIdle(ui, t, index, { width })
    await submit(page, '[stub:hold] [stub:ignore-end] long work')
    await waitForState(page, id, { status: 'working', requesting: true, queued: 0 })
    await submit(page, 'waiting')
    await head(page).waitFor()
    assert.deepEqual(await look(page), OPEN, 'a turn runs, one prompt waits, the prompt has the focus')

    await stopFromSecondWindow(t, id)
    await disabled(page, true)
    if (act) {
      await frames(page)
      assert.equal((await look(page)).state, 'expanded', 'the disabled prompt does not fold the card')
      await act(page)
      assert.ok(await field(page).isDisabled(), 'the user acted during the stop')
    }

    await disabled(page, false)
    await frames(page)
    assert.deepEqual(await look(page), end)
    if (end.state !== 'expanded') return
    const box = await head(page).boundingBox()
    assert.ok(box && box.width > 0 && box.height > 0, 'the queue head is shown')
  })
}
