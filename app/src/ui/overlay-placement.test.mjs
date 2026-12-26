import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../tests/helpers/load-ts.mjs'

const { placeOverlay } = await loadTs(new URL('./overlay-placement.ts', import.meta.url))

const viewport = { width: 1000, height: 600 }
const rect = (left, top, width = 40, height = 20) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
})
const size = { width: 200, height: 100 }

test('a panel sits on the preferred side when it fits', () => {
  assert.deepEqual(
    placeOverlay({ anchor: rect(400, 300), size, viewport, side: 'below', align: 'start', gap: 6 }),
    { left: 400, top: 326, side: 'below' },
  )
  assert.deepEqual(
    placeOverlay({ anchor: rect(400, 300), size, viewport, side: 'above', align: 'center', gap: 8 }),
    { left: 320, top: 192, side: 'above' },
  )
  assert.equal(
    placeOverlay({ anchor: rect(400, 300), size, viewport, side: 'below', align: 'end' }).left,
    240,
  )
})

test('it flips when the preferred side has no room', () => {
  const low = placeOverlay({ anchor: rect(400, 540), size, viewport, side: 'below', align: 'start', gap: 6 })
  assert.deepEqual([low.side, low.top], ['above', 434])
  const high = placeOverlay({ anchor: rect(400, 50), size, viewport, side: 'above', align: 'start', gap: 8 })
  assert.deepEqual([high.side, high.top], ['below', 78])
})

test('the exact fit does not flip, one pixel less does', () => {
  // 600 - 8 - 100 = 492 is the lowest top.
  const at = (top) =>
    placeOverlay({ anchor: rect(400, top), size, viewport, side: 'below', align: 'start' }).side
  assert.equal(at(472), 'below')
  assert.equal(at(473), 'above')
})

test('it is clamped to 8px at all four edges', () => {
  const place = (anchor, extra) =>
    placeOverlay({ anchor, size, viewport, side: 'below', align: 'center', ...extra })
  assert.equal(place(rect(0, 300)).left, 8, 'left')
  assert.equal(place(rect(960, 300)).left, 792, 'right')
  assert.equal(place(rect(400, -18)).top, 8, 'top')
  const tall = { width: 200, height: 500 }
  assert.equal(place(rect(400, 300), { size: tall }).top, 92, 'bottom')
  // Larger than the viewport: the top left corner stays visible.
  const huge = place(rect(400, 300), { size: { width: 2000, height: 2000 } })
  assert.deepEqual([huge.left, huge.top], [8, 8])
})

// The callers' requests: the split button menu, the agent menu, the context
// popover and the tooltip. Each row is [what, anchor, extra request, expected].
const splitButton = { side: 'below', align: 'end' }
const agentMenu = { side: 'below', align: 'start', gap: 6, flipAlign: true }
const popover = { side: 'above', align: 'center', gap: 8 }
const tooltip = (side) => ({ side, align: 'center', gap: 8, flip: 'more-room' })
const short = { width: 1000, height: 300 }
const square = { width: 200, height: 200 }

test('flipAlign moves a start-aligned menu to the right edge only when its left one overflows', () => {
  const rows = [
    ['agent menu with room', rect(400, 300), agentMenu, { left: 400, top: 326, side: 'below' }],
    // 792 + 200 = 992 is the last left that fits: no flip.
    ['agent menu at the last fit', rect(792, 300), agentMenu, { left: 792, top: 326, side: 'below' }],
    ['agent menu one px over', rect(793, 300), agentMenu, { left: 633, top: 326, side: 'below' }],
    ['agent menu far right', rect(850, 300), agentMenu, { left: 690, top: 326, side: 'below' }],
    ['start without flipAlign', rect(850, 300), { ...agentMenu, flipAlign: false }, { left: 792, top: 326, side: 'below' }],
    ['split button', rect(400, 300), splitButton, { left: 240, top: 320, side: 'below' }],
    ['split button low', rect(400, 540), splitButton, { left: 240, top: 440, side: 'above' }],
    // Clamped to the left margin.
    ['split button at the left edge', rect(0, 300), splitButton, { left: 8, top: 320, side: 'below' }],
    ['agent menu off the left edge', rect(-20, 300), agentMenu, { left: 8, top: 326, side: 'below' }],
  ]
  for (const [what, anchor, extra, expected] of rows) {
    assert.deepEqual(placeOverlay({ anchor, size, viewport, ...extra }), expected, what)
  }
})

test("'more-room' flips only to a larger side; 'overflow' always flips and rests on the bottom margin", () => {
  const rows = [
    ['popover fits above', rect(400, 300), popover, viewport, size, { left: 320, top: 192, side: 'above' }],
    ['popover flips below', rect(400, 50), popover, viewport, size, { left: 320, top: 78, side: 'below' }],
    ['tooltip fits above', rect(400, 300), tooltip('above'), viewport, size, { left: 320, top: 192, side: 'above' }],
    ['tooltip above flips to more room', rect(400, 50), tooltip('above'), viewport, size, { left: 320, top: 78, side: 'below' }],
    ['tooltip below flips to more room', rect(400, 540), tooltip('below'), viewport, size, { left: 320, top: 432, side: 'above' }],
    // Neither side fits a 200px tooltip in 300px. Below has 180 px, above 100: stay below.
    ['tooltip below keeps the larger side', rect(400, 100), tooltip('below'), short, square, { left: 320, top: 92, side: 'below' }],
    ['tooltip above keeps the larger side', rect(400, 170), tooltip('above'), short, square, { left: 320, top: 8, side: 'above' }],
    ['tooltip with equal room stays', rect(400, 140), tooltip('below'), short, square, { left: 320, top: 92, side: 'below' }],
    // The same anchors with 'overflow': always the other side, at the lowest top.
    ['popover below with no room', rect(400, 100), { ...popover, side: 'below' }, short, square, { left: 320, top: 92, side: 'above' }],
    ['popover above with no room', rect(400, 170), popover, short, square, { left: 320, top: 92, side: 'below' }],
    ['agent menu with no room', rect(400, 300), agentMenu, viewport, { width: 200, height: 500 }, { left: 400, top: 92, side: 'above' }],
  ]
  for (const [what, anchor, extra, view, box, expected] of rows) {
    assert.deepEqual(placeOverlay({ anchor, size: box, viewport: view, ...extra }), expected, what)
  }
})
