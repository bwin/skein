// The minimap band of a subagent's hand-back report follows the report's box,
// its hover card and the legend are overlays, and the band's gap does not notch
// it. The session-minimap-agents story mounts the real minimap and transcript.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { PNG } from 'pngjs'
import { startUiHarness } from './helpers/ui-harness.mjs'
import { openStory } from './helpers/gallery.mjs'
import { settle } from './helpers/page-probes.mjs'

let harness
before(async () => {
  harness = await startUiHarness({ diagnostic() {} }, 'storybook')
  // Vite transforms the app on the first load; pay that once here, not in a test's 15 s.
  await (await harness.browser.newPage()).goto(`${harness.baseUrl}?storybook=1`, { timeout: 120_000, waitUntil: 'networkidle' })
})
after(() => harness?.close())

const STORY = 'composites/session-minimap-agents'
const BAND = '.session-minimap-band[data-tone="hand-back"]'
const REPORT = '[data-mm-kind="handback"]'

async function openBands(t, variant, width = 1440, height = 900) {
  const page = await openStory(t, harness.browser, harness.baseUrl, STORY, { variant, width, height })
  await page.locator(BAND).first().waitFor()
  return page
}

/** Runs in the page: the band's map box and where the report really is, in the same terms. */
function measureInPage() {
  const rail = document.querySelector('.session-minimap')
  const surface = rail.querySelector('.session-minimap-surface').getBoundingClientRect()
  const band = rail.querySelector('.session-minimap-band[data-tone="hand-back"]')
  const report = document.querySelector('[data-mm-kind="handback"]')
  const scroller = rail.closest('.session-transcript-pane').querySelector('.transcript-scroll')
  const bandBox = band.getBoundingClientRect()
  const reportBox = report.getBoundingClientRect()
  const scrollerBox = scroller.getBoundingClientRect()
  const scale = Number(rail.dataset.minimapMap) / Number(rail.dataset.minimapContent)
  return {
    mode: rail.dataset.minimapMode,
    bandTop: bandBox.top - surface.top,
    bandHeight: bandBox.height,
    bandWidth: bandBox.width,
    blockWidth: band.closest('.session-minimap-message').getBoundingClientRect().width,
    expectedTop: (reportBox.top - scrollerBox.top + scroller.scrollTop) * scale,
    expectedHeight: reportBox.height * scale,
    open: report.dataset.blockOpen,
    tabStops: rail.querySelectorAll('[tabindex]').length,
    roles: Array.from(rail.querySelectorAll('[role]'), (node) => node.getAttribute('role')),
  }
}

/** The measure once the minimap has caught up with the report (three equal frames). */
const measure = (page) => settle(page, measureInPage)

/** The boxes that would move if an overlay took space, and the page's overflow. */
const boxes = (page) =>
  page.evaluate(() => [
    ...['.session-minimap', '.session-minimap-track', '.transcript-scroll'].map((selector) => {
      const rect = document.querySelector(selector).getBoundingClientRect()
      return [rect.x, rect.y, rect.width, rect.height].map((value) => +value.toFixed(2))
    }),
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
  ])

async function hoverBand(page) {
  const box = await page.locator(BAND).first().boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + Math.min(1, box.height / 2))
  await page.waitForFunction(() => document.querySelector('[data-minimap-preview="hand-back"]'))
}

async function toggleReport(page, open) {
  await page.locator('.handback-head').click()
  await page.waitForFunction(
    (want) => document.querySelector('[data-mm-kind="handback"]')?.dataset.blockOpen === want,
    String(open),
  )
}

for (const width of [1440, 800, 480]) {
  for (const [view, where] of [
    ['main', 'in a task card of the main session'],
    ['pane', 'as a row of a subagent pane'],
  ]) {
    test(`at ${width}px the hand-back band ${where} follows its report`, async (t) => {
      const page = await openBands(t, `${view}-closed`, width)

      // Closed: only the head. The band sits where the head is, full width, 2px at least.
      const closed = await measure(page)
      assert.equal(closed.mode, 'full')
      assert.equal(closed.open, 'false')
      assert.ok(Math.abs(closed.bandTop - closed.expectedTop) < 1.5, JSON.stringify(closed))
      assert.ok(Math.abs(closed.bandHeight - Math.max(2, closed.expectedHeight)) < 1.5)
      assert.ok(Math.abs(closed.bandWidth - closed.blockWidth) < 0.6, 'full width of the block')
      assert.equal(closed.tabStops, 0, 'the map stays mouse-only')
      assert.deepEqual(closed.roles, ['presentation'], 'and adds no role')

      // Hover: the card shows the label, the start of the report and its line count,
      // and nothing in the layout moves.
      const before = await boxes(page)
      await hoverBand(page)
      const card = page.locator('[data-minimap-preview="hand-back"]')
      assert.match(await card.locator('.session-minimap-preview-role').textContent(), /^hand-back$/)
      assert.match(await card.locator('.session-minimap-preview-line').textContent(), /^Release script/)
      assert.match(await card.locator('.session-minimap-preview-foot').textContent(), /^11 lines$/)
      assert.deepEqual(await boxes(page), before, 'the card is an overlay')
      assert.equal(await card.evaluate((node) => getComputedStyle(node).position), 'absolute')
      await page.mouse.move(5, 5)

      // Open: the band grows with the body and the card still works.
      await toggleReport(page, true)
      await page.waitForFunction((selector) => document.querySelector(selector).getBoundingClientRect().height > 100, REPORT)
      const open = await measure(page)
      assert.ok(Math.abs(open.bandTop - open.expectedTop) < 1.5, JSON.stringify(open))
      assert.ok(Math.abs(open.bandHeight - open.expectedHeight) < 1.5, JSON.stringify(open))
      assert.ok(open.bandHeight > closed.bandHeight * 3, 'the band grew')
      const openBefore = await boxes(page)
      await hoverBand(page)
      assert.match(await card.locator('.session-minimap-preview-line').textContent(), /^Release script/)
      assert.deepEqual(await boxes(page), openBefore)
      await page.mouse.move(5, 5)

      // Closed again: back to the head.
      await toggleReport(page, false)
      const again = await measure(page)
      assert.ok(Math.abs(again.bandHeight - closed.bandHeight) < 1.5)

      // The legend names it.
      const types = page.locator('.session-minimap-legend-section', { hasText: 'type' })
      assert.ok((await types.textContent()).includes('hand-back'))
    })
  }

  test(`at ${width}px the minimap legend shows on hover as an overlay and moves nothing`, async (t) => {
    const page = await openBands(t, 'main-closed', width)
    await measure(page)
    const legend = page.locator('.session-minimap-legend')
    const visibility = (want) =>
      page.waitForFunction((value) => getComputedStyle(document.querySelector('.session-minimap-legend')).visibility === value, want)
    await visibility('hidden')
    const before = await boxes(page)
    const rail = await page.locator('.session-minimap').boundingBox()
    // The rail's top edge, above the map's bands: the legend alone appears.
    await page.mouse.move(rail.x + rail.width / 2, rail.y + 2)
    await visibility('visible')
    const shown = await legend.boundingBox()
    assert.ok(shown.width > 0 && shown.height > 0, 'the legend has a box')
    assert.ok(shown.x + shown.width <= rail.x + 0.5, 'the legend lies over the transcript, left of the rail')
    assert.deepEqual(await boxes(page), before, 'nothing moved on hover')
    await page.mouse.move(5, 5)
    await visibility('hidden')
    assert.deepEqual(await boxes(page), before, 'nothing moved when the legend left')
  })
}

/** The band's own pixels at device scale 1: the first and last inner row, x = 5 and x = 6, 7. */
async function bandPixels(page) {
  const box = await page.locator(BAND).first().boundingBox()
  const left = Math.ceil(box.x)
  const rows = [Math.ceil(box.y), Math.floor(box.y + box.height) - 1]
  const png = PNG.sync.read(await page.screenshot())
  const at = (x, y) => Array.from(png.data.subarray((y * png.width + x) * 4, (y * png.width + x) * 4 + 3))
  return { rows, pixels: rows.map((y) => [5, 6, 7].map((dx) => at(left + dx, y))) }
}

// The agent band's 1px gap is a hole in the block mask at block x = 5. It must stop
// short of the report, so the report's first and last row stay whole.
for (const variant of ['main-closed', 'main-open']) {
  test(`the gap of the band under the report does not notch it (${variant})`, async (t) => {
    const page = await openBands(t, variant)
    for (const height of [900, 860, 777, 701]) {
      await page.setViewportSize({ width: 1440, height })
      if (variant === 'main-open' && (await page.locator(REPORT).getAttribute('data-block-open')) !== 'true') {
        await toggleReport(page, true)
      }
      await page.waitForFunction((h) => window.innerHeight === h, height)
      await measure(page)
      const { rows, pixels } = await bandPixels(page)
      assert.ok(rows[1] > rows[0], `the band is at least two rows tall at ${height}`)
      for (const [index, [gap, next, after]] of pixels.entries()) {
        assert.deepEqual(next, after, `reference columns agree at ${height}, row ${rows[index]}`)
        assert.deepEqual(gap, next, `x = 5 shows the band's colour at ${height}, row ${rows[index]}`)
      }
    }
  })
}
