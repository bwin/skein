// The minimap's arithmetic without a DOM: the viewport window, the band and
// block boxes, and the gap mask. Every expected value is worked out by hand.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../../tests/helpers/load-ts.mjs'

const [geometry, layout] = await loadTs([
  new URL('./geometry.ts', import.meta.url),
  new URL('./layout.ts', import.meta.url),
])
const { viewportGeometry, scrollProgress } = geometry
const { hasEdge, blockHeight, layoutBand, layoutBlock, countMap } = layout

const metrics = (content, viewport, track) => ({
  content, viewport, track, surfaceWidth: 100, messages: [], turnTotal: 4, folds: [],
})

/** The 1px holes of a gap mask, read back from its data URL. */
function maskOf(url) {
  const svg = decodeURIComponent(url.slice('url("data:image/svg+xml,'.length, -'")'.length))
  const size = svg.match(/^<svg [^>]*width="([\d.]+)" height="([\d.]+)"/)
  const holes = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="1" height="([\d.]+)"/g)]
  return {
    width: Number(size[1]),
    height: Number(size[2]),
    holes: holes.map(([, x, y, h]) => ({ x: Number(x), y: Number(y), h: Number(h) })),
  }
}

const band = (key, tone, top, height, extra = {}) => ({
  key, tone, status: tone === 'thinking' || tone === 'hand-back' ? null : 'completed', label: key, count: 1,
  top, height, container: null, report: null, ...extra,
})
const message = (top, bottom, bands = [], lines = [], role = 'assistant') => ({
  key: 'm', role, turn: 1, element: null, texts: [], lines, top, bottom, bands,
})

test('a tall transcript is windowed at the target scale with a 5px inset top and bottom', () => {
  assert.deepEqual(viewportGeometry(metrics(4000, 800, 210), 0.1), {
    scale: 0.1,
    mapHeight: 400,
    usableHeight: 200,
    windowHeight: 200,
    maxScroll: 3200,
    maxWindowTop: 200,
    overlayHeight: 80,
    overlayVisible: true,
    maxOverlayTop: 120,
    windowed: true,
    windowPercent: 50,
    turnCount: 4,
  })
})

test('a short transcript fills the rail at its own scale and is not windowed', () => {
  assert.deepEqual(viewportGeometry(metrics(1000, 800, 210), 0.1), {
    scale: 0.2,
    mapHeight: 200,
    usableHeight: 200,
    windowHeight: 200,
    maxScroll: 200,
    maxWindowTop: 0,
    overlayHeight: 160,
    overlayVisible: true,
    maxOverlayTop: 40,
    windowed: false,
    windowPercent: 100,
    turnCount: 4,
  })
})

test('the map is windowed only when it is more than half a pixel taller than the rail', () => {
  const atEdge = viewportGeometry(metrics(401, 100, 210), 0.5)
  assert.equal(atEdge.windowed, false)
  assert.ok(atEdge.scale < 0.5, `fits the rail at ${atEdge.scale}`)
  const over = viewportGeometry(metrics(402, 100, 210), 0.5)
  assert.equal(over.windowed, true)
  assert.equal(over.scale, 0.5)
})

test('the viewport overlay is at least 20px and at most 2px shorter than the window', () => {
  assert.equal(viewportGeometry(metrics(4000, 50, 210), 0.1).overlayHeight, 20)
  assert.equal(viewportGeometry(metrics(4000, 3000, 210), 0.1).overlayHeight, 198)
})

test('a rail with no room shows no overlay, and an empty map reads as all of it in view', () => {
  const tiny = viewportGeometry(metrics(100, 50, 12), 0.1)
  assert.equal(tiny.usableHeight, 2)
  assert.equal(tiny.overlayHeight, 1)
  assert.equal(tiny.overlayVisible, false)
  const empty = viewportGeometry(metrics(0, 0, 0), 0.1)
  assert.deepEqual(
    [empty.scale, empty.mapHeight, empty.overlayHeight, empty.overlayVisible, empty.windowPercent],
    [0, 0, 0, false, 100],
  )
})

test('scroll progress is the share of the scroll range, held to 0..1', () => {
  const geo = viewportGeometry(metrics(4000, 800, 210), 0.1)
  assert.equal(scrollProgress(geo, 1600), 0.5)
  assert.equal(scrollProgress(geo, -10), 0)
  assert.equal(scrollProgress(geo, 5000), 1)
  assert.equal(scrollProgress(viewportGeometry(metrics(500, 800, 210), 0.1), 100), 0)
})

test('a block is its measured height at scale, at least 2px', () => {
  assert.equal(blockHeight(message(100, 150), 0.1), 5)
  assert.equal(blockHeight(message(100, 110), 0.1), 2)
})

test('a band keeps its measured box inside its block', () => {
  const block = message(100, 300)
  assert.deepEqual(layoutBand(block, band('b', 'shell', 150, 40, { container: 'g' }), 0.1), {
    key: 'b', tone: 'shell', status: 'completed', top: 5, height: 4, container: 'g',
  })
  const above = layoutBand(block, band('b', 'shell', 50, 40), 0.1)
  assert.deepEqual([above.top, above.height], [0, 4])
  const tall = layoutBand(block, band('b', 'shell', 150, 1000), 0.1)
  assert.deepEqual([tall.top, tall.height], [5, 15])
})

test('a thin band grows to 1px, a hand-back to 2px, and both stay inside the block bottom', () => {
  const block = message(100, 300)
  const thin = layoutBand(block, band('b', 'file', 150, 2), 0.1)
  assert.deepEqual([thin.top, thin.height], [5, 1])
  const report = layoutBand(block, band('r', 'hand-back', 150, 2), 0.1)
  assert.deepEqual([report.top, report.height], [5, 2])
  const last = layoutBand(block, band('b', 'file', 299, 1), 0.1)
  assert.deepEqual([last.top, last.height], [19, 1])
  const lastReport = layoutBand(block, band('r', 'hand-back', 299, 1), 0.1)
  assert.deepEqual([lastReport.top, lastReport.height], [18, 2])
})

test('thinking and hand-back bands have no status edge; every other tone has one', () => {
  assert.equal(hasEdge('thinking'), false)
  assert.equal(hasEdge('hand-back'), false)
  for (const tone of ['shell', 'file', 'search', 'agent', 'web', 'other', 'image', 'document']) {
    assert.equal(hasEdge(tone), true, tone)
  }
})

test('a block without bands shown has no bands, ticks, outlines or gap mask', () => {
  const block = message(100, 300, [band('b', 'shell', 150, 40)], [
    { top: 10, leftFraction: 0, widthFraction: 1 },
  ])
  assert.deepEqual(layoutBlock(block, 0.1, 100, false), {
    key: 'm', role: 'assistant', top: 10, height: 20, bands: [], lines: [], containers: [],
    gapMask: null,
  })
})

test('prose ticks sit inside the block width with a 3px inset', () => {
  const lines = [
    { top: 30, leftFraction: 0.5, widthFraction: 0.25 },
    { top: 500, leftFraction: 0.5, widthFraction: 1 },
  ]
  const block = layoutBlock(message(0, 200, [], lines), 0.1, 100, true)
  assert.deepEqual(block.lines, [
    { key: 'm-tick-0', top: 3, left: 46, width: 21.5 },
    { key: 'm-tick-1', top: 19, left: 46, width: 46 },
  ])
  const user = layoutBlock(message(0, 200, [], [], 'user'), 0.1, 100, true)
  assert.equal(user.role, 'user')
})

test('a bulk group of two or more bands gets one outline 2px outside its bands', () => {
  const bands = [
    band('a', 'shell', 10, 20, { container: 'g' }),
    band('b', 'shell', 40, 20, { container: 'g' }),
    band('c', 'file', 100, 20, { container: 'h' }),
  ]
  const block = layoutBlock(message(0, 200, bands), 0.1, 100, true)
  assert.deepEqual(block.containers, [{ key: 'g', top: -1, height: 9 }])
  const mask = maskOf(block.gapMask)
  assert.deepEqual([mask.width, mask.height], [92, 20])
  assert.deepEqual(mask.holes, [
    { x: 9, y: 1, h: 2 },
    { x: 9, y: 4, h: 2 },
    { x: 9, y: 10, h: 2 },
  ])
})

test('the gap of a band stops 1px above a hand-back and starts again 1px below it', () => {
  const bands = [
    band('a', 'shell', 0, 200),
    band('r', 'hand-back', 50, 40),
    band('t', 'thinking', 100, 20),
  ]
  const block = layoutBlock(message(0, 200, bands, [], 'user'), 0.1, 100, true)
  const mask = maskOf(block.gapMask)
  assert.deepEqual([mask.width, mask.height], [76, 20])
  assert.deepEqual(mask.holes, [
    { x: 5, y: 0, h: 4 },
    { x: 5, y: 10, h: 10 },
  ])
})

test('gap mask holes are held inside the mask, at least half a pixel high', async () => {
  const { gapMaskUrl } = await loadTs(new URL('./gap-mask.ts', import.meta.url))
  const mask = maskOf(gapMaskUrl(10.004, 20, [
    { x: 4.5, top: 3, height: 5 },
    { x: 50, top: 30, height: 5 },
    { x: -3, top: 2, height: 0 },
  ]))
  assert.deepEqual([mask.width, mask.height], [10, 20])
  assert.deepEqual(mask.holes, [
    { x: 4.5, y: 3, h: 5 },
    { x: 9, y: 19.5, h: 0.5 },
    { x: 0, y: 2, h: 0.5 },
  ])
  assert.deepEqual([maskOf(gapMaskUrl(0, 0, [])).width, maskOf(gapMaskUrl(0, 0, [])).height], [1, 1])
})

test('the map counts bands, ticks, contained bands, outlines and status edges', () => {
  const lines = [{ top: 0, leftFraction: 0, widthFraction: 1 }]
  const messages = [
    message(0, 100, [
      band('a', 'shell', 0, 10, { container: 'g' }),
      band('b', 'shell', 10, 10, { container: 'g' }),
      band('t', 'thinking', 20, 10),
    ], [...lines, ...lines]),
    message(100, 200, [band('r', 'hand-back', 100, 10), band('c', 'file', 110, 10, { container: 'h' })], lines),
  ]
  assert.deepEqual(countMap(messages, true), {
    bands: 5, ticks: 3, containerBands: 3, outlines: 2, gapEdges: 3,
  })
  assert.deepEqual(countMap(messages, false), {
    bands: 0, ticks: 0, containerBands: 0, outlines: 0, gapEdges: 0,
  })
})
