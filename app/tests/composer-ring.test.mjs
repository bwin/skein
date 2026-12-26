import test from 'node:test'
import assert from 'node:assert/strict'
import { SESSION, card, mountHost, waitForState } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { frames, settle } from './helpers/page-probes.mjs'
import { openPage } from './helpers/page-watch.mjs'

// The context ring is one node: it lies over the slot of the layer that shows,
// slides there while the card folds, and Tab meets it where it is seen.

const ui = useFixtureBrowser()
const WIDTHS = [1440, 800, 480]
const ring = (page) => page.locator('.composer-context .context-status')
const live = () => `${ui.fixture.url}?session=${SESSION}`

/** The card's height animation is over (also with reduced motion it is marked for its time). */
const still = (page) => page.waitForFunction(() => !document.querySelector('.composer-card.is-height-animating'))

/** Counts the rings on every change of the card and in every frame. */
function watchRing() {
  const query = () => document.querySelectorAll('.context-status')
  const seen = { counts: new Set(), covered: 0, tops: [], node: query()[0] }
  const look = () => seen.counts.add(query().length)
  new MutationObserver(look).observe(document.querySelector('.composer-card'), {
    childList: true,
    subtree: true,
  })
  const frame = () => {
    look()
    const box = seen.node.getBoundingClientRect()
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    if (!seen.node.contains(hit) || seen.node.closest('[inert]')) seen.covered += 1
    seen.tops.push(box.top)
    requestAnimationFrame(frame)
  }
  frame()
  window.ringSeen = seen
}

const ringReport = (page) =>
  page.evaluate(() => {
    const { counts, covered, node } = window.ringSeen
    return {
      counts: [...counts],
      covered,
      same: document.querySelector('.context-status') === node,
    }
  })

/** Runs in the page: distance of the ring from the slot of the layer that shows. */
const offSlot = () => {
  const open = document.querySelector('.composer-card.is-expanded')
  const slot = document.querySelector(open ? '.composer-context-slot' : '.composer-mini-context')
  const a = document.querySelector('.context-status').getBoundingClientRect()
  const b = slot.getBoundingClientRect()
  return [a.x - b.x, a.y - b.y, a.width - b.width, a.height - b.height]
}

/** Where the ring is once the card has settled. */
async function settledOffSlot(page) {
  await still(page)
  return settle(page, offSlot)
}

/** Accessible name of what has focus, or `ring`. */
const focused = (page) =>
  page.evaluate(() => {
    const active = document.activeElement
    if (active.matches('.context-status')) return 'ring'
    return active.id || (active.getAttribute('aria-label') ?? active.textContent.trim())
  })

/** What Tab reaches from `#before` (or back from `#after`) up to the other button. */
async function walk(page, back = false) {
  await page.locator(back ? '#after' : '#before').focus()
  const names = []
  for (let step = 0; step < 25; step += 1) {
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab')
    const name = await focused(page)
    if (name === 'after' || name === 'before') return names
    names.push(name)
  }
  assert.fail(`Tab did not leave the composer: ${names.join(' | ')}`)
}

// At 400 the card is under 420 px wide, where paddings change and the row wraps.
for (const width of [...WIDTHS, 400]) {
  test(`one node over the visible slot at ${width}`, async (t) => {
    // The slide itself is what is watched here.
    const page = await openPage(t, ui.browser, live(), { width, reducedMotion: 'no-preference' })
    await waitForState(page, 'compact')
    await page.evaluate(watchRing)
    assert.deepEqual(await page.evaluate(offSlot), [0, 0, 0, 0])
    for (let round = 0; round < 2; round += 1) {
      await page.locator('.composer-mini').click()
      await waitForState(page, 'expanded')
      assert.deepEqual(await settledOffSlot(page), [0, 0, 0, 0])
      await page.keyboard.press('Escape')
      await waitForState(page, 'compact')
      assert.deepEqual(await settledOffSlot(page), [0, 0, 0, 0])
    }
    // Turned round half way: Escape while the card still grows.
    await page.locator('.composer-mini').click()
    await page.locator('.composer-card.is-expanded.is-height-animating').waitFor()
    await page.keyboard.press('Escape')
    await waitForState(page, 'compact')
    assert.deepEqual(await settledOffSlot(page), [0, 0, 0, 0])
    assert.deepEqual(await ringReport(page), { counts: [1], covered: 0, same: true })
  })

  test(`Tab meets the ring where it is seen at ${width}`, async (t) => {
    const page = await openPage(t, ui.browser, live(), { width })
    await card(page).waitFor()
    const queue = [{ id: 'q', text: 'queued', createdAt: 0, state: 'queued' }]
    await mountHost(page, { defaultExpanded: true, queue })
    const forwards = await walk(page)
    const at = forwards.indexOf('ring')
    assert.deepEqual(forwards.slice(at - 1, at + 2), ['Prompt', 'ring', 'Attach files'])
    assert.ok(at > 2, `the queue comes first: ${forwards.join(' | ')}`)
    await mountHost(page, { defaultExpanded: true, queue })
    assert.deepEqual(await walk(page, true), forwards.toReversed())

    await mountHost(page, {})
    await page.locator('#before').focus()
    await page.keyboard.press('Tab')
    assert.ok(await ring(page).evaluate((node) => node === document.activeElement))
    assert.equal(await card(page).getAttribute('data-composer-state'), 'compact')
    await page.keyboard.press('Shift+Tab')
    assert.equal(await page.evaluate(() => document.activeElement.id), 'before')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    // The bar is next; it opens the card and hands the focus to the prompt.
    await waitForState(page, 'expanded')
    assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Prompt')
  })
}

for (const width of WIDTHS) {
  const press = async (page, keys) => {
    const names = []
    for (const key of keys) {
      await page.keyboard.press(key)
      names.push(await focused(page))
    }
    return names
  }
  const through = async (page) => {
    assert.deepEqual(await press(page, ['Tab', 'Tab', 'Shift+Tab', 'Shift+Tab']), [
      'ring',
      'Attach files',
      'ring',
      'Prompt',
    ])
  }

  test(`Tab in an open session at ${width}`, async (t) => {
    const page = await openPage(t, ui.browser, live(), { width })
    await waitForState(page, 'compact')
    await ring(page).focus()
    const [outside, back] = await press(page, ['Shift+Tab', 'Tab'])
    assert.notEqual(outside, 'ring')
    assert.equal(back, 'ring')
    assert.deepEqual(await press(page, ['Tab']), ['Prompt'])
    await waitForState(page, 'expanded')
    await through(page)
  })

  test(`Tab in a draft at ${width}`, async (t) => {
    const page = await openPage(t, ui.browser, ui.fixture.url, { width })
    await waitForState(page, 'expanded')
    // From the folder field on, the prompt is the composer's first stop.
    await page.locator('.session-view input:not([type=file])').first().focus()
    const stop = () => page.evaluate(() => document.activeElement.closest('.composer-card') !== null)
    for (let step = 0; step < 20 && !(await stop()); step += 1) await page.keyboard.press('Tab')
    assert.equal(await focused(page), 'Prompt')
    await through(page)
  })
}

test('the ring comes first while the prompt is disabled', async (t) => {
  const page = await openPage(t, ui.browser, live())
  await card(page).waitFor()
  await mountHost(page, { defaultExpanded: true, status: 'starting' })
  const forwards = await walk(page)
  assert.deepEqual(forwards.slice(0, 2), ['ring', 'Attach files'])
  assert.deepEqual(await walk(page, true), forwards.toReversed())
  // A notice without rows still has the queue's toggle before the ring.
  await page.evaluate(() => window.composerHost.set({ queue: [], queueNotice: 'why' }))
  await page.locator('.composer-queue-notice').waitFor()
  const withNotice = await walk(page)
  assert.deepEqual(withNotice.slice(1, 3), ['ring', 'Attach files'])
  assert.deepEqual(await walk(page, true), withNotice.toReversed())
})

for (const reducedMotion of ['no-preference', 'reduce']) {
  test(`the move with prefers-reduced-motion: ${reducedMotion}`, async (t) => {
    const page = await openPage(t, ui.browser, live(), { reducedMotion })
    await card(page).waitFor()
    await mountHost(page)
    await settle(page, () => document.querySelector('.context-status').getBoundingClientRect().top)
    await page.evaluate(watchRing)
    // The slide is a CSS transition of the ring's `left` and `bottom`; note the
    // frame (an index into the watched tops) where `bottom` starts and ends.
    await page.evaluate(() => {
      const ring = document.querySelector('.composer-context')
      window.slides = []
      window.slide = {}
      ring.addEventListener('transitionrun', (event) => {
        if (event.target !== ring) return
        window.slides.push(event.propertyName)
        if (event.propertyName === 'bottom') window.slide.from = window.ringSeen.tops.length
      })
      ring.addEventListener('transitionend', (event) => {
        if (event.target === ring && event.propertyName === 'bottom') window.slide.to = window.ringSeen.tops.length
      })
    })
    // In here the card grows downwards, so the ring has some way to go.
    await page.locator('.composer-mini').click()
    await waitForState(page, 'expanded')
    if (reducedMotion !== 'reduce') await page.waitForFunction(() => window.slide.to !== undefined)
    await settledOffSlot(page)
    await frames(page)
    const tops = await page.evaluate(() => window.ringSeen.tops)
    const [start, end] = [tops[0], tops.at(-1)]
    assert.ok(end - start > 20, `${start} to ${end}`)
    const slides = await page.evaluate(() => [...new Set(window.slides)].sort())
    if (reducedMotion === 'reduce') {
      assert.deepEqual(slides, [], 'no transition')
      assert.deepEqual(tops.filter((top) => top > start + 0.5 && top < end - 0.5), [], 'no frame on the way')
    } else {
      assert.ok(slides.includes('bottom'), `it slides down: ${slides}`)
      const { from, to } = await page.evaluate(() => window.slide)
      const between = new Set(tops.slice(from, to + 1).filter((top) => top > start + 0.5 && top < end - 0.5))
      assert.ok(between.size >= 2, `painted on the way: ${[...between]}`)
    }
    assert.deepEqual(tops, tops.toSorted((a, b) => a - b), 'straight there')
  })
}

test('an open popover follows the ring down a card that opens', async (t) => {
  // With motion, so the popover follows a ring that slides.
  const page = await openPage(t, ui.browser, live(), { reducedMotion: 'no-preference' })
  await card(page).waitFor()
  await mountHost(page)
  /** Runs in the page: the gap between the ring and the popover above it. */
  const gap = () => {
    const panel = document.querySelector('.context-pop').getBoundingClientRect()
    const anchor = document.querySelector('.context-status').getBoundingClientRect()
    return Math.round(anchor.top - panel.bottom)
  }
  await page.evaluate(() => {
    document.querySelector('#before').style.marginTop = '260px'
  })
  await ring(page).click()
  await page.locator('.context-pop').waitFor()
  await page.evaluate(() => {
    window.panel = document.querySelector('.context-pop')
  })
  assert.equal(await page.evaluate(gap), 8)
  // A file drag opens the card without a press that would dismiss the popover.
  const drag = (type) =>
    card(page).evaluate((node, name) => {
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(new File(['x'], 'x.txt'))
      node.dispatchEvent(new DragEvent(name, { dataTransfer, bubbles: true, cancelable: true }))
    }, type)
  await drag('dragenter')
  await waitForState(page, 'expanded')
  await still(page)
  assert.equal(await settle(page, gap), 8)
  await drag('dragleave')
  assert.ok(await page.evaluate(() => window.panel.isConnected))
  await page.keyboard.press('Escape')
  await page.locator('.context-pop').waitFor({ state: 'detached' })
  assert.ok(await ring(page).evaluate((node) => node === document.activeElement))
  assert.equal(await card(page).getAttribute('data-composer-state'), 'expanded')
})

test('a popover open by hover survives opening and folding', async (t) => {
  // With motion, so the popover follows a ring that slides.
  const page = await openPage(t, ui.browser, live(), { reducedMotion: 'no-preference' })
  await waitForState(page, 'compact')
  // Timers from here on are the page clock's: time runs, and can be run ahead.
  await page.clock.install()
  await ring(page).hover()
  await page.locator('.context-pop').waitFor()
  await page.evaluate(() => {
    window.panel = document.querySelector('.context-pop')
    document.querySelector('.composer-mini').focus()
  })
  /**
   * The gap between the ring and its popover once the card has settled, or
   * `closed`; read after the close delay of a pointer leave (180 ms) has passed.
   */
  const gap = async () => {
    await still(page)
    await page.clock.runFor(200)
    return settle(page, () => {
      const anchor = document.querySelector('.context-status').getBoundingClientRect()
      return window.panel.isConnected
        ? Math.round(anchor.top - window.panel.getBoundingClientRect().bottom)
        : 'closed'
    })
  }
  await waitForState(page, 'expanded')
  assert.equal(await gap(), 8)
  await page.evaluate(() => document.activeElement.blur())
  await waitForState(page, 'compact')
  assert.equal(await gap(), 8)
})

test('no usage tracked: no ring, the bar keeps its dot', async (t) => {
  const page = await openPage(t, ui.browser, live())
  await card(page).waitFor()
  await mountHost(page)
  assert.equal(await page.locator('.composer-mini .ui-status-dot').count(), 0)
  await page.evaluate(() => window.composerHost.set({ context: undefined }))
  await ring(page).waitFor({ state: 'detached' })
  assert.equal(await page.locator('.composer-mini-context, .composer-context-slot').count(), 0)
  assert.equal(await page.locator('.composer-mini .ui-status-dot').count(), 1)
})
