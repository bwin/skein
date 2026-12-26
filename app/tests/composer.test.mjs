import test from 'node:test'
import assert from 'node:assert/strict'
import { MB, SESSION, card, chipNames, field, holdLate, pasteFiles, png, waitForState } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { frames } from './helpers/page-probes.mjs'
import { openPage } from './helpers/page-watch.mjs'

// The composer on the live route: the focus moves from the folded bar to the
// prompt, what a send clears, which overlay takes Escape and the image limit.
// Everything runs against the disk fixture with the CLI stub; `/send` is always
// answered here and never reaches the server, so no process starts.

const ui = useFixtureBrowser()
const open = (t) => openPage(t, ui.browser, `${ui.fixture.url}?session=${SESSION}`)

/** Answer `/send` when the test says so. Returns the prompts and `respond`. */
async function heldSend(page) {
  const prompts = []
  let respond
  const gate = new Promise((resolve) => {
    respond = resolve
  })
  await page.route('**/api/sessions/*/send', async (route) => {
    prompts.push(route.request().postDataJSON())
    await gate
    await route.fulfill({
      json: { ok: true, state: { sessionId: SESSION, status: 'active', processStatus: 'idle' } },
    })
  })
  // The app now takes the session for running and reads its applied settings.
  await page.route('**/api/sessions/*/settings', (route) =>
    route.fulfill({ json: { applied: { model: null, effort: null } } }),
  )
  return { prompts, respond }
}

/** Open the card with `/`: a key, so no press in the card holds the focus there for a while. */
async function openByKey(page) {
  await waitForState(page, 'compact')
  await page.keyboard.press('/')
  await page.waitForFunction(() => document.activeElement?.className === 'composer-input')
  await waitForState(page, 'expanded')
}

const focusAndCard = (page) =>
  page.evaluate(() => ({
    focus: document.activeElement?.className || document.activeElement?.tagName,
    card: document.querySelector('.composer-card').dataset.composerState,
    tooltips: document.querySelectorAll('.tooltip').length,
  }))

for (const late of ['frames', 'timers']) {
  test(`focus goes from the bar to the prompt when ${late} run late`, async (t) => {
    const page = await open(t)
    await holdLate(page)
    await waitForState(page, 'compact')
    await page.evaluate((kind) => {
      window.__hold(kind)
      document.querySelector('.composer-mini').focus()
    }, late)
    // The other kind runs first, and a blur would arrive meanwhile.
    await page.evaluate((kind) => window.__other(kind), late)
    await page.evaluate((kind) => window.__release(kind), late)
    await frames(page)
    const { focus, card: state } = await focusAndCard(page)
    assert.deepEqual({ focus, card: state }, { focus: 'composer-input', card: 'expanded' })
  })
}

test('a press in the card does not take the focus back from another field', async (t) => {
  const page = await open(t)
  await openByKey(page)
  await field(page).click()
  // Within the 300 ms in which a press keeps the card, a key moves the focus out.
  await page.keyboard.press('Shift+Tab')
  const left = await page.evaluate(() => {
    window.elsewhere = document.activeElement
    return document.activeElement !== document.body && !document.querySelector('.composer-card').contains(document.activeElement)
  })
  assert.ok(left, 'Shift+Tab left the card')
  await frames(page)
  assert.equal(await page.evaluate(() => document.activeElement === window.elsewhere), true)
})

test('the prompt and the bar are the same nodes after a fold', async (t) => {
  const page = await open(t)
  await waitForState(page, 'compact')
  await page.evaluate(() => {
    window.__nodes = ['.composer-input', '.composer-mini'].map((s) => document.querySelector(s))
  })
  await page.locator('.composer-mini').click()
  await page.keyboard.type('kept')
  await page.keyboard.press('Escape')
  await waitForState(page, 'compact')
  await page.locator('.composer-mini').click()
  await waitForState(page, 'expanded')
  assert.deepEqual(
    await page.evaluate(() =>
      ['.composer-input', '.composer-mini'].map(
        (s, i) =>
          document.querySelectorAll(s).length === 1 &&
          document.querySelector(s) === window.__nodes[i],
      ),
    ),
    [true, true],
  )
  assert.equal(await field(page).inputValue(), 'kept')
})

test('a send clears only what was sent', async (t) => {
  const page = await open(t)
  const send = await heldSend(page)
  await page.locator('.composer-mini').click()
  await page.keyboard.type('first prompt')
  await pasteFiles(page, [png('sent.png', 2000)])
  await page.locator('.composer-card .attachment-chip.is-ready').waitFor()
  await page.keyboard.press('Control+Enter')
  await page.waitForFunction(() => document.querySelector('.composer-send.is-main-disabled'))
  await page.keyboard.press('End')
  await page.keyboard.type(' and the next one')
  await pasteFiles(page, [png('later.png', 3000)])
  await page.waitForFunction(
    () => document.querySelectorAll('.composer-card .attachment-chip.is-ready').length === 2,
  )
  send.respond()
  await page.waitForFunction(() => !document.querySelector('.composer-input').value.includes('first'))
  assert.equal(send.prompts.length, 1)
  assert.equal(send.prompts[0].text, 'first prompt')
  assert.equal(send.prompts[0].attachments.length, 1)
  assert.equal(await field(page).inputValue(), 'and the next one')
  assert.deepEqual(await chipNames(page), ['later.png'])
})

test('a send with nothing added leaves the composer empty', async (t) => {
  const page = await open(t)
  const send = await heldSend(page)
  await page.locator('.composer-mini').click()
  await page.keyboard.type('only prompt')
  await pasteFiles(page, [png('sent.png', 2000)])
  await page.locator('.composer-card .attachment-chip.is-ready').waitFor()
  await page.keyboard.press('Control+Enter')
  send.respond()
  await page.waitForFunction(() => document.querySelector('.composer-input').value === '')
  assert.deepEqual(await chipNames(page), [])
  await page.waitForFunction(() => document.activeElement?.className === 'composer-input')
})

test('Escape closes the context popover first, then folds', async (t) => {
  const page = await open(t)
  await openByKey(page)
  await page.locator('.composer-context .context-status').hover()
  await page.locator('.context-pop').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.context-pop').waitFor({ state: 'detached' })
  await frames(page)
  assert.equal(await card(page).getAttribute('data-composer-state'), 'expanded')
  await page.keyboard.press('Escape')
  await waitForState(page, 'compact')
})

for (const way of ['Escape', 'close button']) {
  test(`closing Settings with ${way} puts focus back in the prompt`, async (t) => {
    const page = await open(t)
    await openByKey(page)
    await page.keyboard.press('Control+,')
    await page.locator('.settings-modal').waitFor()
    if (way === 'Escape') await page.keyboard.press('Escape')
    else await page.locator('.settings-head .btn').click()
    await page.locator('.settings-modal').waitFor({ state: 'detached' })
    await page.waitForFunction(() => document.activeElement?.className === 'composer-input')
    await frames(page)
    assert.deepEqual(await focusAndCard(page), { focus: 'composer-input', card: 'expanded', tooltips: 0 })
  })
}

test('closing Settings opened from the titlebar returns to its button', async (t) => {
  const page = await open(t)
  await waitForState(page, 'compact')
  // Timers from here on are the page clock's: time runs, and can be run ahead.
  await page.clock.install()
  await page.locator('.topbar-settings').click()
  await page.locator('.settings-modal').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.settings-modal').waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.activeElement?.classList.contains('topbar-settings'))
  // It stays there: every timer of the next 200 ms has run, and two frames.
  await page.clock.runFor(200)
  await frames(page)
  assert.equal(
    await page.evaluate(() => document.activeElement?.className),
    'btn topbar-settings',
  )
})

test('images over 4 MB in total are refused when attached', async (t) => {
  const page = await open(t)
  await page.locator('.composer-mini').click()
  await pasteFiles(page, [png('one.png', 3 * MB), png('two.png', 1.5 * MB), png('three.png', MB)])
  const error = page.locator('.attachment-error')
  await error.waitFor()
  assert.match(await error.textContent(), /two\.png .*4 MB/)
  assert.deepEqual(await chipNames(page), ['one.png', 'three.png'])
  // Exactly 4 MB is allowed, and a file that is not an image has its own limit.
  await pasteFiles(page, [{ name: 'big.pdf', type: 'application/pdf', size: 6 * MB }])
  await page.waitForFunction(
    () => document.querySelectorAll('.composer-card .attachment-chip.is-ready').length === 3,
  )
  assert.equal(await error.count(), 0)
})
