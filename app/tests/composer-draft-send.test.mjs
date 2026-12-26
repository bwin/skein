import test from 'node:test'
import assert from 'node:assert/strict'
import { SESSION, card, chipNames, field, mountHost, pasteFiles, png, waitForState } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { frames } from './helpers/page-probes.mjs'
import { openPage } from './helpers/page-watch.mjs'

// The first send of a draft: one composer goes from the scope `__new__` to the
// id of the new session. The shell may hand over the id before or after the
// send resolves, so both orders are forced here.

const ui = useFixtureBrowser()
const DRAFT = '__new__'
const NEXT = 'a-new-session'
const stored = (page, scope) =>
  page.evaluate((key) => localStorage.getItem(key), `skein.draft.v1.${scope}`)
const setProps = (page, props) => page.evaluate((p) => window.composerHost.set(p), props)
/** Wait until the stored prompts of the draft and of the new session are these. */
const storedAre = (page, draft, next) =>
  page.waitForFunction(
    ([keys, wanted]) => keys.every((key, i) => localStorage.getItem(key) === wanted[i]),
    [[`skein.draft.v1.${DRAFT}`, `skein.draft.v1.${NEXT}`], [draft, next]],
  )
/** The composer has taken the id of the new session. */
const promoted = (page) => card(page).and(page.locator(`[aria-label="Prompt for ${NEXT}"]`)).waitFor()

/** Drop files on the card. Unlike a paste, the same file has the same date. */
const dropFiles = (page, files) =>
  card(page).evaluate((element, specs) => {
    const data = new DataTransfer()
    for (const { name, type, size, lastModified } of specs) {
      const bytes = new Uint8Array(size)
      bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      data.items.add(new File([bytes], name, { type, lastModified }))
    }
    element.dispatchEvent(
      new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }),
    )
  }, files)

/** Uploads of a file named `slow…` wait for `release()`. */
async function holdSlowUploads(page) {
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  await page.route('**/api/sessions/attachments', async (route) => {
    const name = route.request().headers()['x-skein-filename'] ?? ''
    if (name.startsWith('slow')) await gate
    await route.continue()
  })
  return release
}

/** An accepted send takes its text out of the prompt. */
const sendDone = (page, sent) =>
  page.waitForFunction((text) => !document.querySelector('.composer-input').value.includes(text), sent)
/** A refused send gives the send button back. */
const refusedDone = (page) => page.waitForFunction(() => !document.querySelector('.composer-send.is-main-disabled'))

const order = {
  'the id changes before the send resolves': async (page) => {
    await setProps(page, { sessionId: NEXT })
    await promoted(page)
    await page.evaluate(() => window.composerHost.accept(true))
  },
  'the send resolves before the id changes': async (page) => {
    await page.evaluate(() => window.composerHost.accept(true))
    await sendDone(page, 'the first prompt')
    await setProps(page, { sessionId: NEXT })
  },
  'both in one task': (page) =>
    page.evaluate((id) => {
      window.composerHost.set({ sessionId: id })
      window.composerHost.accept(true)
    }, NEXT),
}

const open = async (t, props) => {
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${SESSION}`)
  await card(page).waitFor()
  await mountHost(page, { sessionId: DRAFT, defaultExpanded: true, ...props })
  return page
}

for (const [name, promote] of Object.entries(order)) {
  test(name, async (t) => {
    const page = await open(t)
    const release = await holdSlowUploads(page)
    // Timers from here on are the page clock's: time runs, and can be run ahead.
    await page.clock.install()
    await field(page).click()
    await page.keyboard.type('the first prompt')
    await pasteFiles(page, [png('sent.png', 2000)])
    await page.locator('.attachment-chip.is-ready').waitFor()
    await page.keyboard.press('Control+Enter')
    await page.waitForFunction(() => window.composerHost.sends.length === 1)
    await page.keyboard.press('End')
    await page.keyboard.type(' and more')
    await pasteFiles(page, [png('slow.png', 3000)])
    await page.locator('.attachment-chip.is-uploading').waitFor()
    for (let step = 0; step < 3; step += 1) await page.keyboard.press('ArrowLeft')
    await page.evaluate(() => {
      const nodes = {
        card: '.composer-card',
        field: '.composer-input',
        ring: '.context-status',
        file: '.attachment-chip.is-uploading',
      }
      window.kept = Object.entries(nodes).map(([key, s]) => [key, document.querySelector(s)])
    })

    await promote(page)
    await page.waitForFunction(
      () => document.querySelectorAll('.attachment-chip').length === 1,
    )
    await promoted(page)
    await sendDone(page, 'the first prompt')
    await storedAre(page, null, 'and more')
    // The save the send's text removal started (300 ms) has had its turn too.
    await page.clock.runFor(400)
    await frames(page)
    const after = await page.evaluate(() => {
      const input = document.querySelector('.composer-input')
      return {
        text: input.value,
        caret: [input.selectionStart, input.selectionEnd],
        focused: document.activeElement === input,
        lost: window.kept.filter(([, node]) => !node.isConnected).map(([key]) => key),
        label: document.querySelector('.composer-card').getAttribute('aria-label'),
      }
    })
    assert.deepEqual(after, {
      text: 'and more',
      caret: [5, 5],
      focused: true,
      lost: [],
      label: `Prompt for ${NEXT}`,
    })
    assert.equal(await card(page).getAttribute('data-composer-state'), 'expanded')
    assert.equal(await stored(page, DRAFT), null)
    assert.equal(await stored(page, NEXT), 'and more')

    // The upload that was still running ends in the tray of the new session.
    release()
    await page.locator('.attachment-chip.is-ready').waitFor()
    assert.deepEqual(await chipNames(page), ['slow.png'])
    await page.keyboard.press('Control+Enter')
    await page.waitForFunction(() => window.composerHost.sends.length === 2)
    const [first, second] = await page.evaluate(() => window.composerHost.sends)
    assert.deepEqual([first.text, second.text], ['the first prompt', 'and more'])
    assert.equal(first.files.length, 1)
    assert.equal(second.files.length, 1)
    assert.notEqual(first.files[0], second.files[0])
  })
}

test('the same file again, dropped while the first prompt is sent, is kept', async (t) => {
  const page = await open(t)
  await field(page).click()
  await page.keyboard.type('the first prompt')
  const same = { ...png('same.png', 3_000_000), lastModified: 7 }
  await dropFiles(page, [same])
  await page.locator('.attachment-chip.is-ready').waitFor()
  await page.keyboard.press('Control+Enter')
  await page.waitForFunction(() => window.composerHost.sends.length === 1)
  await dropFiles(page, [same])
  await page.waitForFunction(
    () => document.querySelectorAll('.composer-card .attachment-chip.is-ready').length === 2,
  )
  assert.equal(await page.locator('.composer-card [role="alert"]').count(), 0, 'no limit is hit')
  await order['the id changes before the send resolves'](page)
  await page.waitForFunction(
    () => document.querySelectorAll('.composer-card .attachment-chip').length === 1,
  )
  assert.deepEqual(await chipNames(page), ['same.png'])
  await page.keyboard.type('next')
  await page.keyboard.press('Control+Enter')
  await page.waitForFunction(() => window.composerHost.sends.length === 2)
  const [first, second] = await page.evaluate(() => window.composerHost.sends)
  assert.deepEqual([first.files.length, second.files.length], [1, 1])
  assert.notEqual(first.files[0], second.files[0])
})

test('nothing typed meanwhile: nothing is stored under either scope', async (t) => {
  const page = await open(t)
  await field(page).click()
  await page.keyboard.type('only prompt')
  await storedAre(page, 'only prompt', null)
  await page.keyboard.press('Control+Enter')
  await order['the id changes before the send resolves'](page)
  await sendDone(page, 'only prompt')
  // The empty prompt is stored a moment after the send: then neither scope has one.
  await storedAre(page, null, null)
  assert.equal(await field(page).inputValue(), '')
  assert.deepEqual([await stored(page, DRAFT), await stored(page, NEXT)], [null, null])
})

test('a folded composer stays folded', async (t) => {
  const page = await open(t)
  await field(page).click()
  await page.keyboard.type('kept')
  await page.keyboard.press('Escape')
  await waitForState(page, 'compact')
  await setProps(page, { sessionId: NEXT })
  await promoted(page)
  await storedAre(page, null, 'kept')
  await frames(page)
  assert.equal(await card(page).getAttribute('data-composer-state'), 'compact')
  assert.equal(await page.locator('.composer-mini-text').textContent(), 'kept')
  assert.deepEqual([await stored(page, DRAFT), await stored(page, NEXT)], [null, 'kept'])
})

test('focus comes back when a starting session disabled the prompt', async (t) => {
  const page = await open(t)
  await field(page).click()
  await page.keyboard.type('start it')
  await page.keyboard.press('Control+Enter')
  await setProps(page, { status: 'starting', sessionId: NEXT })
  await page.evaluate(() => window.composerHost.accept(true))
  await page.waitForFunction(() => document.querySelector('.composer-input').disabled)
  assert.equal(await field(page).isDisabled(), true)
  await setProps(page, { status: 'working', requesting: true })
  await page.waitForFunction(() => document.activeElement?.className === 'composer-input')
  assert.equal(await card(page).getAttribute('data-composer-state'), 'expanded')
})

test('leaving the new session keeps its tray, and its upload goes on', async (t) => {
  const page = await open(t)
  const release = await holdSlowUploads(page)
  await field(page).click()
  await page.keyboard.type('left behind')
  await pasteFiles(page, [png('slow.png', 2000)])
  await page.locator('.attachment-chip.is-uploading').waitFor()
  await setProps(page, { sessionId: NEXT })
  await promoted(page)
  const trays = () =>
    page.evaluate(async () => {
      const { useAttachmentTrays } = await import('/src/attachment-tray.ts')
      const { trays: all } = useAttachmentTrays.getState()
      return Object.fromEntries(
        Object.entries(all).map(([key, { items }]) => [key, items.map((item) => item.status)]),
      )
    })
  assert.deepEqual([(await trays())[DRAFT], (await trays())[NEXT]], [undefined, ['uploading']])
  await page.evaluate(() => window.composerHost.unmount())
  release()
  await page.waitForFunction(
    (key) => JSON.parse(localStorage.getItem(key))?.files?.[0].id,
    `skein.unsent.v1.${NEXT}`,
  )
  assert.deepEqual([(await trays())[DRAFT], (await trays())[NEXT]], [undefined, ['ready']])
  assert.deepEqual([await stored(page, DRAFT), await stored(page, NEXT)], [null, 'left behind'])
})

test('a refused send keeps the prompt and its file', async (t) => {
  const page = await open(t)
  await field(page).click()
  await page.keyboard.type('refused')
  await pasteFiles(page, [png('stays.png', 2000)])
  await page.locator('.attachment-chip.is-ready').waitFor()
  await page.keyboard.press('Control+Enter')
  await page.waitForFunction(() => document.querySelector('.composer-send.is-main-disabled'))
  await page.evaluate(() => window.composerHost.accept(false))
  await refusedDone(page)
  await storedAre(page, 'refused', null)
  assert.equal(await field(page).inputValue(), 'refused')
  assert.deepEqual(await chipNames(page), ['stays.png'])
  assert.equal(await stored(page, DRAFT), 'refused')
})

test('without a stop callback the stop items are shown, disabled', async (t) => {
  const page = await open(t, { requesting: true, queueCount: 2 })
  const items = () =>
    page.locator('[role="menuitem"]').evaluateAll((nodes) =>
      nodes
        .filter((node) => node.textContent.includes('stop'))
        .map((node) => node.disabled || node.getAttribute('aria-disabled') === 'true'),
    )
  const chevron = page.locator('.split-button-chev')
  await chevron.click()
  assert.deepEqual(await items(), [true, true])
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    window.stops = []
    const stop = (name) => async () => Boolean(window.stops.push(name))
    window.composerHost.set({ onInterrupt: stop('turn'), onStopAll: stop('all') })
  })
  await chevron.click()
  assert.deepEqual(await items(), [false, false])
  await page.locator('[role="menuitem"]', { hasText: 'stop all' }).click()
  assert.deepEqual(await page.evaluate(() => window.stops), ['all'])
})
