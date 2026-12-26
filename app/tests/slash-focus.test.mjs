// `/` outside a text field focuses the prompt without typing a slash, and Escape
// in a focused prompt folds the card and keeps its text: on the draft at `/` and
// on a session at `?session=…`. Opening a session starts no process (decision 39).
import test from 'node:test'
import assert from 'node:assert/strict'
import { SESSION, card, field, waitForState } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { sessionStarts } from './helpers/page-probes.mjs'
import { openPage } from './helpers/page-watch.mjs'

const ui = useFixtureBrowser()

const draft = (t, width) => openPage(t, ui.browser, ui.fixture.url, { width, ready: '.composer-input' })

/** The session, folded, with every attach or send recorded, by any method, and a send refused. */
async function live(t) {
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${SESSION}`, { ready: '.composer-card' })
  page.starts = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (/\/api\/sessions\/[^/]+\/(attach|send)$/.test(pathname)) page.starts.push(`${request.method()} ${pathname}`)
  })
  await page.route('**/api/sessions/*/send', (route) => route.abort())
  // Load it once more, now that every request is seen from the start.
  await page.reload()
  await waitForState(page, 'compact')
  return page
}

function assertNothingStarted(page, label) {
  assert.deepEqual(page.starts, [], `${label}: opening must not attach or send`)
  assert.deepEqual(sessionStarts(ui.fixture), [], `${label}: no session process may start`)
}

/** Note each `/` and Escape key-down; the shortcut registry ends a key it takes, so listen before it. */
const recordKeys = (page) =>
  page.evaluate(() => {
    window.slashes = []
    window.escapes = []
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== '/') return
        window.slashes.push({
          get defaultPrevented() {
            return event.defaultPrevented
          },
        })
      },
      true,
    )
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') window.escapes.push({ defaultPrevented: event.defaultPrevented })
    })
  })
const slashes = (page) => page.evaluate(() => window.slashes)
const escapes = (page) => page.evaluate(() => window.escapes)

const composerFocus = (page) =>
  field(page).evaluate((input) => ({
    value: input.value,
    start: input.selectionStart,
    end: input.selectionEnd,
    state: input.closest('.composer-card')?.getAttribute('data-composer-state') ?? null,
  }))

const focusedOpen = (page) =>
  page.waitForFunction(() => {
    const input = document.querySelector('.composer-input')
    return document.activeElement === input && input.closest('.composer-card')?.dataset.composerState === 'expanded'
  })

/** The folded bar once its height has settled, and where the focus went. */
async function assertCollapsed(page, label) {
  await waitForState(page, 'compact')
  await page.waitForFunction(() => !document.querySelector('.composer-card.is-height-animating'))
  const metrics = await page.evaluate(() => {
    const full = document.querySelector('.composer-full-layer')
    const active = document.activeElement
    return {
      height: document.querySelector('.composer-card').getBoundingClientRect().height,
      fullInert: full?.hasAttribute('inert') ?? null,
      focusInFull: full ? full.contains(active) : false,
      focusIsField: active?.classList.contains('composer-input') ?? false,
    }
  })
  assert.equal(metrics.fullInert, true, `${label}: full layer must be inert`)
  assert.equal(metrics.focusInFull, false, `${label}: focus must leave the inert full layer`)
  assert.equal(metrics.focusIsField, false, `${label}: the prompt must not keep focus`)
  assert.ok(Math.abs(metrics.height - 44) <= 0.5, `${label}: compact height ${metrics.height}px, expected 44px`)
}

/**
 * Escape in the focused prompt folds it and keeps `prompt`; a second Escape is
 * not the composer's; `/` opens it again with the caret at the end.
 */
async function foldAndReopen(page, prompt, label) {
  await recordKeys(page)
  await page.keyboard.press('Escape')
  await assertCollapsed(page, label)
  assert.equal(await field(page).inputValue(), prompt, `${label}: Escape must keep the prompt text`)
  // The key belongs to the composer; window-level UI must not see it.
  assert.deepEqual(await escapes(page), [])

  // Escape with nothing in the prompt focused is not a composer action.
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => window.escapes.length === 1)
  assert.equal(await card(page).getAttribute('data-composer-state'), 'compact')
  assert.equal(await field(page).inputValue(), prompt)
  assert.deepEqual(await escapes(page), [{ defaultPrevented: false }])

  // `/` reopens through the shell, puts the caret at the end, types no slash.
  await page.keyboard.press('/')
  await focusedOpen(page)
  assert.deepEqual(await composerFocus(page), { value: prompt, start: prompt.length, end: prompt.length, state: 'expanded' })
  assert.deepEqual(await slashes(page), [{ defaultPrevented: true }])
}

test('on the draft a bare / focuses the prompt at the end of its text and types no slash', async (t) => {
  const page = await draft(t)
  // Filled without a press in the card, so the click outside folds it at once.
  await field(page).fill('draft prompt')
  await page.locator('.session-view-pane .ui-empty-state-title').click()
  await page.waitForFunction(() => !document.activeElement?.classList.contains('composer-input'))
  await recordKeys(page)
  await page.keyboard.press('/')
  await page.waitForFunction(() => document.activeElement === document.querySelector('.composer-input'))
  assert.deepEqual(await composerFocus(page), { value: 'draft prompt', start: 12, end: 12, state: 'expanded' })
  assert.deepEqual(await slashes(page), [{ defaultPrevented: true }])
})

test('in the focused prompt a / is typed as text', async (t) => {
  const page = await draft(t)
  await field(page).fill('draft prompt')
  await recordKeys(page)
  await page.keyboard.press('/')
  await page.waitForFunction(() => document.querySelector('.composer-input')?.value === 'draft prompt/')
  assert.deepEqual(await slashes(page), [{ defaultPrevented: false }])
  assert.deepEqual(await composerFocus(page), { value: 'draft prompt/', start: 13, end: 13, state: 'expanded' })
})

test('on a session a bare / opens the folded card and focuses the prompt; opening starts nothing', async (t) => {
  const page = await live(t)
  await page.evaluate(() => document.activeElement?.blur())
  await recordKeys(page)
  await page.keyboard.press('/')
  await focusedOpen(page)
  assert.deepEqual(await composerFocus(page), { value: '', start: 0, end: 0, state: 'expanded' })
  assert.deepEqual(await slashes(page), [{ defaultPrevented: true }])
  assertNothingStarted(page, 'live slash')
})

test('while the palette is open a / is typed into its query', async (t) => {
  const page = await live(t)
  await page.keyboard.press('Control+K')
  await page.locator('.palette-input').waitFor()
  await page.waitForFunction(() => document.activeElement?.classList.contains('palette-input'))
  await page.keyboard.press('/')
  await page.waitForFunction(() => document.querySelector('.palette-input')?.value.includes('/'))
  assert.equal(await page.evaluate(() => document.activeElement?.className), 'palette-input')
  await page.keyboard.press('Escape')
  await page.locator('.palette-input').waitFor({ state: 'detached' })
  assertNothingStarted(page, 'palette slash')
})

test('an open Settings blocks / even when the focus has left its controls', async (t) => {
  const page = await live(t)
  await page.keyboard.press('Control+,')
  const settings = page.locator('.settings-modal')
  await settings.waitFor()
  await page.evaluate(() => document.activeElement?.blur())
  await recordKeys(page)
  await page.keyboard.press('/')
  await page.waitForFunction(() => window.slashes.length === 1)
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('composer-input')), false)
  assert.equal(await settings.isVisible(), true)
  await page.locator('.settings-head button').click()
  await settings.waitFor({ state: 'detached' })
  assertNothingStarted(page, 'settings slash')
})

for (const width of [1440, 800, 480]) {
  test(`on the draft at ${width} Escape folds the focused prompt and keeps it; / opens it again`, async (t) => {
    const page = await draft(t, width)
    await waitForState(page, 'expanded')
    const prompt = `escape keeps the prompt at ${width}`
    await field(page).click()
    await page.keyboard.type(prompt)
    await foldAndReopen(page, prompt, `draft ${width}px`)
  })

  test(`on the draft at ${width} Escape right after a press in the prompt still folds it`, async (t) => {
    const page = await draft(t, width)
    const prompt = `pressed at ${width}`
    await field(page).fill(prompt)
    // A press keeps the card open for 300 ms. Escape inside that time must still
    // fold it, and the blur must not bring the focus back: both in one task, so
    // the time cannot run out between them.
    await page.evaluate(() => {
      const input = document.querySelector('.composer-input')
      if (!(input instanceof HTMLTextAreaElement)) throw new Error('the prompt is not a textarea')
      input.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))
      input.focus()
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    })
    await assertCollapsed(page, `draft ${width}px pointerdown window`)
    assert.equal(await field(page).inputValue(), prompt)
  })
}

test('on a session Escape folds the opened card and keeps its prompt; / opens it again; opening starts nothing', async (t) => {
  const page = await live(t)
  await page.locator('.composer-mini').click()
  await focusedOpen(page)
  const prompt = 'live escape prompt'
  await page.keyboard.type(prompt)
  await foldAndReopen(page, prompt, 'live')
  assertNothingStarted(page, 'live escape')
})
