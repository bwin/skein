// Decision 58: a lone row becomes the first row of a tool group when the next
// call arrives. It stays the same element, and an open row opens the group.
// Also the running tone of decision 56 and the line counts, on the stories.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { startUiHarness } from './helpers/ui-harness.mjs'
import { openStory } from './helpers/gallery.mjs'
import { settle as settled } from './helpers/page-probes.mjs'

let harness
before(async () => {
  harness = await startUiHarness({ diagnostic() {} }, 'storybook')
  // Vite transforms the app on the first load; pay that once here, not in a test's 15 s.
  await (await harness.browser.newPage()).goto(`${harness.baseUrl}?storybook=1`, { timeout: 120_000, waitUntil: 'networkidle' })
})
after(() => harness?.close())

const open = (t, story, variant) =>
  openStory(t, harness.browser, harness.baseUrl, story, { variant, width: 1000, height: 700 })

const FIRST = '.transcript .tool-row, .transcript .thinking-block'
const SCROLLER = '[data-demo="scroller"]'

async function openForming(t, variant) {
  const page = await open(t, 'composites/tool-group-forming', variant)
  await page.waitForSelector(FIRST)
  /** Wait until the scroll position, the content height and the first row's place hold still. */
  const settle = () =>
    settled(
      page,
      ([scroller, first]) => {
        const box = document.querySelector(scroller)
        return [box.scrollTop, box.scrollHeight, document.querySelector(first).getBoundingClientRect().top]
      },
      [SCROLLER, FIRST],
    )
  await settle()
  // An attribute of our own on the element: it is gone if the row mounts again.
  await page.evaluate((selector) => {
    const row = document.querySelector(selector)
    row.dataset.probe = 'first'
    row.querySelector('button').dataset.probeHead = 'first'
  }, FIRST)
  const scroller = page.locator(SCROLLER)
  return {
    page,
    settle,
    group: page.locator('.tool-group'),
    /** Press the story button without moving the pointer or the focus. */
    next: async (times = 1) => {
      for (let i = 0; i < times; i += 1) {
        await page.locator('[data-demo="next event"]').evaluate((element) => element.click())
        await settle()
      }
    },
    press: async (selector) => {
      await page.locator(selector).first().click()
      await settle()
    },
    scrollBy: async (pixels) => {
      await scroller.evaluate((element, value) => {
        element.scrollTop += value
      }, pixels)
      await settle()
    },
    distance: () =>
      scroller.evaluate((element) => element.scrollHeight - element.scrollTop - element.clientHeight),
    /** The marked row: still there, its place, and what it shows. */
    row: () =>
      page.evaluate(() => {
        const marked = document.querySelectorAll('[data-probe="first"]')
        const [row] = marked
        if (!row) return null
        const body = row.querySelector('.tool-expanded, .thinking-body')
        return {
          count: marked.length,
          first: row === document.querySelector('.tool-row, .thinking-block'),
          sameHead: row.querySelector('[data-probe-head="first"]') !== null,
          open: row.dataset.blockOpen === 'true',
          shown: row.getClientRects().length > 0,
          bodyShown: Boolean(body && body.getClientRects().length > 0),
          inGroup: row.closest('.tool-group') !== null,
          bodyTop: body ? body.getBoundingClientRect().top : null,
          pinned: row.dataset.pinned === 'true',
        }
      }),
    topOf: (text) =>
      page.getByText(text, { exact: false }).first().evaluate((element) => element.getBoundingClientRect().top),
  }
}

const TOGGLE = { call: '.tool-head', failed: '.tool-head', thought: '.thinking-head' }
/** Events until the group stands: the next call (after a second thought). */
const UNTIL_GROUP = { call: 1, failed: 1, thought: 2 }

for (const variant of ['call', 'failed', 'thought']) {
  test(`${variant}: an open row stays the same element and opens its group`, async (t) => {
    const f = await openForming(t, variant)
    await f.press(TOGGLE[variant])
    assert.equal((await f.row()).bodyShown, true)
    await f.next(UNTIL_GROUP[variant])
    assert.equal(await f.group.count(), 1)
    const kept = { count: 1, first: true, sameHead: true, open: true, shown: true, bodyShown: true, inGroup: true }
    const { bodyTop, pinned, ...row } = await f.row()
    assert.deepEqual(row, kept)
    assert.equal(pinned, variant === 'failed')
    assert.equal(await f.group.getAttribute('data-block-open'), 'true')

    // The result, the third call and its result.
    await f.next(3)
    const { bodyTop: _top, pinned: _pinned, ...later } = await f.row()
    assert.deepEqual(later, kept)
    assert.equal(await f.group.count(), 1)
    assert.equal(await f.group.getAttribute('data-block-open'), 'true')
  })

  test(`${variant}: a closed row stays the same element in a folded group`, async (t) => {
    const f = await openForming(t, variant)
    await f.next(UNTIL_GROUP[variant])
    const kept = {
      count: 1,
      first: true,
      sameHead: true,
      open: false,
      // A failed call is pinned: it stays visible in the folded group.
      shown: variant === 'failed',
      bodyShown: false,
      inGroup: true,
      bodyTop: null,
      pinned: variant === 'failed',
    }
    assert.deepEqual(await f.row(), kept)
    assert.equal(await f.group.getAttribute('data-block-open'), 'false')
    await f.next(3)
    assert.deepEqual(await f.row(), kept)
    assert.equal(await f.group.getAttribute('data-block-open'), 'false')
    // The group opens on the same row.
    await f.press('.tool-group-head')
    assert.deepEqual(await f.row(), { ...kept, shown: true, pinned: variant === 'failed' })
  })
}

test('a row that was closed again, and a group the reader folded, stay folded', async (t) => {
  const f = await openForming(t, 'call')
  await f.press('.tool-head')
  await f.press('.tool-head')
  await f.next()
  assert.equal(await f.group.getAttribute('data-block-open'), 'false')
  const g = await openForming(t, 'call')
  await g.press('.tool-head')
  await g.next()
  await g.press('.tool-group-head')
  await g.next(3)
  assert.equal(await g.group.getAttribute('data-block-open'), 'false')
  assert.equal((await g.row()).open, true, 'the row keeps its own state')
})

test('the focus stays on the row when the group forms around it', async (t) => {
  const f = await openForming(t, 'call')
  await f.page.locator('.tool-head').evaluate((element) => element.focus({ preventScroll: true }))
  await f.page.keyboard.press('Enter')
  await f.settle()
  await f.next()
  assert.equal(await f.page.evaluate(() => document.activeElement?.dataset.probeHead), 'first')
})

test('a reader at the end stays at the end', async (t) => {
  for (const pressed of [false, true]) {
    const f = await openForming(t, 'call')
    if (pressed) {
      await f.press('.tool-head')
      await f.scrollBy(10_000)
    }
    for (let i = 0; i < 4; i += 1) {
      await f.next()
      assert.ok((await f.distance()) <= 1, `open: ${pressed}, event ${i + 1}: ${await f.distance()}px from the end`)
    }
  }
})

test('a reader at the opened row sees it stay in place', async (t) => {
  // The row's head in the upper half of the pane, then its body over the edge.
  for (const variant of ['call', 'thought']) {
    for (const scrolled of [160, 380]) {
      const f = await openForming(t, variant)
      await f.press(TOGGLE[variant])
      await f.scrollBy(scrolled)
      const before = (await f.row()).bodyTop
      for (let i = 0; i < UNTIL_GROUP[variant] + 3; i += 1) {
        await f.next()
        const moved = (await f.row()).bodyTop - before
        assert.ok(Math.abs(moved) <= 1, `${variant}, scrolled ${scrolled}px, event ${i + 1}: moved ${moved}px`)
      }
    }
  }
})

test('a reader above the row sees nothing move', async (t) => {
  for (const variant of ['call', 'failed', 'thought']) {
    for (const pressed of [false, true]) {
      const f = await openForming(t, variant)
      if (pressed) await f.press(TOGGLE[variant])
      await f.scrollBy(-200)
      const before = await f.topOf('Note 6')
      await f.next(UNTIL_GROUP[variant] + 3)
      const moved = (await f.topOf('Note 6')) - before
      assert.ok(Math.abs(moved) <= 1, `${variant}, open: ${pressed}: moved ${moved}px`)
    }
  }
})

test('one line is “1 line”', async (t) => {
  const f = await openForming(t, 'failed')
  await f.press('.tool-head')
  assert.equal(await f.page.locator('.result-count').textContent(), '1 line')
  const many = await openForming(t, 'call')
  await many.press('.tool-head')
  assert.equal(await many.page.locator('.result-count').textContent(), '40 lines')
})

test('a one-line hand-back is “1 line”', async (t) => {
  const page = await open(t, 'controls/handback', 'short')
  assert.equal(await page.locator('.handback-count').textContent(), '1 line')
})

const colour = (page, selector, property) =>
  page
    .locator(selector)
    .first()
    .evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property)

/**
 * The colour a status token resolves to on this page, read from a probe element:
 * the expected value comes from the stylesheet's token, not from a literal here.
 */
const tone = (page, token) =>
  page.evaluate((name) => {
    const probe = document.body.appendChild(document.createElement('i'))
    probe.style.color = `var(${name})`
    const resolved = getComputedStyle(probe).color
    probe.remove()
    return resolved
  }, token)

test('a running task card has the running tone on its edge', async (t) => {
  const page = await open(t, 'composites/task-card', 'running')
  await page.waitForSelector('.task-card.status-running')
  assert.equal(
    await colour(page, '.task-card.status-running', 'border-left-color'),
    await tone(page, '--status-working'),
  )
})

test('the crew pane: a card at work has the tone of its status, the active count is blue', async (t) => {
  const page = await open(t, 'composites/crew-rail', 'running')
  const card = (title) => page.locator('.crew-card', { hasText: title })
  const style = (locator, property) =>
    locator.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property)
  await card('List the open questions').waitFor()
  const running = await tone(page, '--status-working')
  assert.equal(await page.locator('.rail-count.is-active').textContent(), '4 active')
  assert.equal(await colour(page, '.rail-count.is-active', 'color'), running)
  const selected = card('Sweep exporter')
  const other = card('Check the release notes')
  const edges = [
    [selected, running],
    [other, running],
    [card('Watch the nightly build'), await tone(page, '--status-launched')],
    [card('List the open questions'), await tone(page, '--status-queued')],
  ]
  for (const [locator, expected] of edges) assert.equal(await style(locator, 'border-left-color'), expected)
  // The edge does not tell the selected card apart; the fill and the outline do.
  for (const property of ['background-color', 'border-top-color']) {
    assert.notEqual(await style(selected, property), await style(other, property), property)
  }
})

test('a finished crew card has the plain edge of a card with no tone', async (t) => {
  const page = await open(t, 'composites/crew-rail', 'main')
  const card = page.locator('.crew-card:not(.crew-main)')
  await card.waitFor()
  assert.equal(await card.locator('.crew-status-text').textContent(), 'done')
  // The plain edge has no token: read it from a card with no tone in the same list.
  const plain = await card.evaluate((element) => {
    const probe = element.parentElement.appendChild(document.createElement('button'))
    probe.className = 'crew-card'
    const edge = getComputedStyle(probe).borderLeftColor
    probe.remove()
    return edge
  })
  assert.equal(await colour(page, '.crew-card:not(.crew-main)', 'border-left-color'), plain)
})

test('counts of one in the crew pane have no plural', async (t) => {
  const page = await open(t, 'composites/crew-rail', 'running')
  const stats = (title) => page.locator('.crew-card', { hasText: title }).locator('.crew-stats > span').allTextContents()
  await page.waitForSelector('.crew-card')
  assert.ok((await stats('Sweep exporter')).includes('1 call'))
  assert.ok((await stats('Check the release notes')).includes('0 calls'))
})
