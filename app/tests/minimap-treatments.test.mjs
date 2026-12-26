// The combined minimap's treatments in the minimap-combined mock scenario:
// ticks, container bands with a dotted outline and the gap mask in density mode,
// none of them in turns mode; and the status vocabulary of the wide minimap.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { startUiHarness } from './helpers/ui-harness.mjs'
import { openMock } from './helpers/gallery.mjs'
import { duplicateIds, settle } from './helpers/page-probes.mjs'

let harness
before(async () => {
  harness = await startUiHarness({ diagnostic() {} }, 'mock gallery')
  // Vite transforms the app on the first load; pay that once here, not in a test's 15 s.
  await (await harness.browser.newPage()).goto(`${harness.baseUrl}?mock=1`, { timeout: 120_000, waitUntil: 'networkidle' })
})
after(() => harness?.close())

/** The rail's rendered width: 83px on a desktop, 79px at 1100px and below. */
const RAIL = { 1440: 83, 800: 79, 480: 79 }

/** A fixture page keeps its settings in memory; change them in its store (scene set-up). */
const updateSettings = (page, value) =>
  page.evaluate(async (change) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    const { settings, updateSettings: update } = useSessionsStore.getState()
    update({ ...settings, ...change })
  }, value)

async function openCombined(t, width, map = 'density') {
  const page = await openMock(t, harness.browser, harness.baseUrl, 'minimap-combined', { width })
  if (map !== 'density') await updateSettings(page, { minimapMap: map })
  await page.waitForFunction((mode) => {
    const root = document.querySelector('.session-minimap:not(.is-empty)')
    if (!root || Number(root.dataset.minimapMessages ?? 0) < 6) return false
    if (mode === 'turns') return Number(root.dataset.minimapTicks ?? 0) === 0
    return document.querySelectorAll('.session-minimap-band.is-container').length === 4
  }, map)
  // The gallery opens the tool groups and pins the view to the end until the
  // height holds for 10 frames (mock/open-on-entry.ts); the map follows that.
  await settle(page, () => document.querySelector('.session-minimap').dataset.minimapBands, undefined, { count: 15 })
  return page
}

/** Runs in the page: what the density map renders. */
function densityInPage() {
  const root = document.querySelector('.session-minimap:not(.is-empty)')
  const width = (selector) => root.querySelector(selector).getBoundingClientRect().width
  const ticks = Array.from(root.querySelectorAll('.session-minimap-tick'))
  const containers = Array.from(root.querySelectorAll('.session-minimap-band.is-container'))
  const band = containers[0].getBoundingClientRect()
  const block = containers[0].closest('.session-minimap-message').getBoundingClientRect()
  const outline = getComputedStyle(root.querySelector('.session-minimap-container-outline'))
  const masked = Array.from(root.querySelectorAll('.session-minimap-message.has-gap'))
  const holes = masked.map((message) => decodeURIComponent(getComputedStyle(message).getPropertyValue('--mm-gap-mask')))
  const edge = root.querySelector('.session-minimap-band.has-edge')
  const tick = getComputedStyle(ticks[0])
  return {
    mapMode: root.dataset.minimapMapMode,
    attrTicks: Number(root.dataset.minimapTicks),
    tickCount: ticks.length,
    tickHeights: [...new Set(ticks.map((node) => node.getBoundingClientRect().height))],
    tick: { background: tick.backgroundColor, radius: tick.borderRadius },
    railW: root.getBoundingClientRect().width,
    trackW: width('.session-minimap-track'),
    surfaceW: width('.session-minimap-surface'),
    containers: containers.length,
    inset: { left: band.left - block.left, right: block.right - band.right },
    outline: {
      border: `${outline.borderTopWidth} ${outline.borderTopStyle} ${outline.borderTopColor}`,
      radius: outline.borderTopLeftRadius,
    },
    masks: masked.length,
    maskImage: masked[0] ? getComputedStyle(masked[0]).maskImage : 'none',
    hole5: holes.some((svg) => svg.includes('x="5"')),
    hole9: holes.some((svg) => svg.includes('x="9"')),
    gradient: edge ? getComputedStyle(edge).backgroundImage : '',
    titles: document.querySelectorAll('[title]').length,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }
}

for (const width of [1440, 800, 480]) {
  test(`at ${width}px the density map has 1px ticks, four inset container bands with a dotted outline, and gap masks at 5px and 9px`, async (t) => {
    const page = await openCombined(t, width)
    const data = await page.evaluate(densityInPage)
    assert.equal(data.mapMode, 'density')
    assert.ok(Math.abs(data.railW - RAIL[width]) < 1, `rail ${data.railW}`)
    assert.ok(Math.abs(data.trackW - 56) < 1, `track ${data.trackW}`)
    assert.ok(Math.abs(data.surfaceW - 46) < 1, `surface ${data.surfaceW}`)
    assert.ok(data.tickCount > 0)
    assert.equal(data.tickCount, data.attrTicks)
    assert.deepEqual(data.tickHeights, [1], 'every tick is 1px tall')
    assert.deepEqual(data.tick, { background: 'rgba(214, 229, 244, 0.27)', radius: '1px' })
    assert.equal(data.containers, 4)
    assert.ok(Math.abs(data.inset.left - 7) < 0.6)
    assert.ok(Math.abs(data.inset.right - 7) < 0.6)
    assert.deepEqual(data.outline, { border: '1px dotted rgba(226, 238, 250, 0.88)', radius: '3px' })
    assert.equal(data.masks, 2)
    assert.notEqual(data.maskImage, 'none')
    assert.ok(data.hole5, 'normal band gap at 5px')
    assert.ok(data.hole9, 'container band gap at 9px')
    assert.ok(data.gradient.includes('3px'))
    assert.equal(data.titles, 0)
    assert.deepEqual(await duplicateIds(page), [])
    assert.equal(data.overflow, 0)
  })

  test(`at ${width}px the turns map has no ticks, outline, mask or bands and a solid assistant fill`, async (t) => {
    const page = await openCombined(t, width, 'turns')
    const turns = await page.evaluate(() => {
      const root = document.querySelector('.session-minimap:not(.is-empty)')
      const message = root.querySelector('.session-minimap-message.is-assistant')
      const count = (selector) => root.querySelectorAll(selector).length
      return {
        mapMode: root.dataset.minimapMapMode,
        ticks: count('.session-minimap-tick'),
        outlines: count('.session-minimap-container-outline'),
        masks: count('.session-minimap-message.has-gap'),
        bands: count('.session-minimap-band'),
        background: getComputedStyle(message).backgroundColor,
        maskImage: getComputedStyle(message).maskImage,
      }
    })
    assert.deepEqual(turns, {
      mapMode: 'turns',
      ticks: 0,
      outlines: 0,
      masks: 0,
      bands: 0,
      background: 'rgba(229, 168, 75, 0.26)',
      maskImage: 'none',
    })
  })
}

test('legend, band edges and wide labels use the status vocabulary', async (t) => {
  const page = await openMock(t, harness.browser, harness.baseUrl, 'background', { view: 'ack' })
  await updateSettings(page, { wideMinimap: true })
  const band = page.locator('.session-minimap.is-wide .session-minimap-band[data-status="async"]')
  await band.waitFor()

  const legend = page.locator('.session-minimap-legend-section', { hasText: '2px edge' })
  assert.deepEqual(await legend.locator('.session-minimap-legend-items > span').allTextContents(), [
    'running',
    'done',
    'failed',
    'queued',
    'launched',
  ])
  assert.equal(await band.locator('.session-minimap-band-status').textContent(), 'launched')

  const [edge, token] = await band.evaluate((node) => {
    const probe = document.body.appendChild(document.createElement('i'))
    probe.style.color = 'var(--status-launched)'
    return [getComputedStyle(node).boxShadow, getComputedStyle(probe).color]
  })
  assert.ok(edge.startsWith(token), `edge ${edge}, token ${token}`)
})
