// The minimap scrolls the transcript, on the real route over the fixture server
// (stub CLI): a press jumps there, a drag of the viewport overlay follows the
// pointer until release, and the wheel over the map scrolls the transcript.
//
// The fixture session `main-turns` is the longest. At 900px height its map fits
// the rail at every width (`data-minimap-mode="full"`): the map is not windowed,
// so the viewport box is `.session-minimap-overlay` and the map's scale is the
// surface height over the transcript's scroll height. No production stylesheet
// sets `scroll-behavior`, so every scroll here is instant.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { settle } from './helpers/page-probes.mjs'

const ui = useFixtureBrowser()

const OVERLAY = '.session-view-pane.is-main .session-minimap-overlay'
const PREVIEW = '.session-view-pane.is-main [data-minimap-preview]'

/** Runs in the page: the transcript's scroll and the map, in surface pixels. */
function readMap() {
  const pane = document.querySelector('.session-view-pane.is-main')
  const scroller = pane.querySelector('.transcript-scroll')
  const rail = pane.querySelector('.session-minimap')
  const track = rail.querySelector('.session-minimap-track').getBoundingClientRect()
  const surface = rail.querySelector('.session-minimap-surface').getBoundingClientRect()
  const overlay = rail.querySelector('.session-minimap-overlay')
  const box = overlay.getBoundingClientRect()
  return {
    mode: rail.dataset.minimapMode,
    windowRail: rail.querySelectorAll('.session-minimap-window').length,
    scrollTop: scroller.scrollTop,
    maxScroll: scroller.scrollHeight - scroller.clientHeight,
    clientHeight: scroller.clientHeight,
    content: scroller.scrollHeight,
    trackLeft: track.left,
    x: track.left + track.width / 2,
    surfaceTop: surface.top,
    surfaceHeight: surface.height,
    overlayTop: box.top - surface.top,
    overlayHeight: box.height,
    travel: Number(rail.dataset.minimapWindow) - Number(rail.dataset.minimapOverlay),
    dragging: overlay.classList.contains('is-dragging'),
    locked: document.body.classList.contains('session-minimap-drag-active'),
  }
}

/** The session `main-turns` at `width`, measured, opened at its end. */
async function openLong(t, width) {
  const { id } = ui.fixture.sessions.find((session) => session.label === 'main-turns')
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${id}`, { width, ready: OVERLAY })
  await page.waitForFunction(() => {
    const pane = document.querySelector('.session-view-pane.is-main')
    const scroller = pane.querySelector('.transcript-scroll')
    const content = Number(pane.querySelector('.session-minimap').dataset.minimapContent)
    return scroller.scrollHeight > scroller.clientHeight && content === scroller.scrollHeight
  })
  const map = await settle(page, readMap)
  t.diagnostic(`${width}: ${JSON.stringify(map)}`)
  assert.equal(map.mode, 'full', 'the map fits the rail')
  assert.equal(map.windowRail, 0, 'so there is no window rail')
  assert.ok(Math.abs(map.scrollTop - map.maxScroll) <= 1, 'a session opens at its end')
  return { page, map, scale: map.surfaceHeight / map.content }
}

/** The overlay sits where the scroll position maps to, within its 1px rounding. */
function assertOverlayAt(map, scale, what) {
  assert.ok(
    Math.abs(map.overlayTop - map.scrollTop * scale) <= 1,
    `${what}: overlay top ${map.overlayTop} for scrollTop ${map.scrollTop} at scale ${scale}`,
  )
}

/** The element under the pointer is the map's track (nothing covers it there). */
async function assertOnTrack(page, x, y) {
  const hit = await page.evaluate(
    ([px, py]) => Boolean(document.elementFromPoint(px, py)?.closest('.session-minimap-track')),
    [x, y],
  )
  assert.equal(hit, true, `the point ${x},${y} is on the map's track`)
}

for (const width of [1440, 800, 480]) {
  test(`at ${width} a press on the minimap scrolls the transcript to centre that point and the overlay follows`, async (t) => {
    const { page, map, scale } = await openLong(t, width)
    // 35% down the surface: above the overlay (the view is at the end), and a
    // target that neither end of the scroll range clamps.
    const pressed = map.surfaceHeight * 0.35
    const y = map.surfaceTop + pressed
    assert.ok(pressed < map.overlayTop, 'the press is outside the overlay')
    const expected = pressed / scale - map.clientHeight / 2
    assert.ok(expected > 0 && expected < map.maxScroll, `the target ${expected} is inside the scroll range`)

    await page.mouse.move(map.x, y)
    await assertOnTrack(page, map.x, y)
    await page.mouse.down()
    await page.mouse.up()

    const after = await settle(page, readMap)
    // Within one map pixel of the pressed point, in transcript pixels.
    assert.ok(
      Math.abs(after.scrollTop - expected) <= 1 / scale + 1,
      `scrollTop ${after.scrollTop}, expected ${expected}`,
    )
    assertOverlayAt(after, scale, 'after the press')
    assert.equal(after.dragging, false, 'the release ended the drag')
  })

  test(`at ${width} dragging the overlay scrolls the transcript with the pointer, and the release ends it`, async (t) => {
    const { page, map, scale } = await openLong(t, width)
    const startY = map.surfaceTop + map.overlayTop + map.overlayHeight / 2
    await page.mouse.move(map.x, startY)
    await assertOnTrack(page, map.x, startY)
    await page.mouse.down()
    await page.waitForSelector(`${OVERLAY}.is-dragging`)
    const pressed = await page.evaluate(readMap)
    assert.equal(pressed.scrollTop, map.scrollTop, 'a press on the overlay does not jump')

    // Up by a quarter of the surface, in steps, while held.
    const dy = -Math.round(map.surfaceHeight * 0.25)
    await page.mouse.move(map.x, startY + dy, { steps: 4 })
    const moved = await settle(page, readMap)
    const expected = map.scrollTop + (dy / map.travel) * map.maxScroll
    assert.ok(Math.abs(moved.scrollTop - expected) <= 2, `scrollTop ${moved.scrollTop}, expected ${expected}`)
    assert.ok(Math.abs(moved.overlayTop - (map.overlayTop + dy)) <= 1.5, 'the overlay moved with the pointer')
    assertOverlayAt(moved, scale, 'while dragging')

    // Out of the rail sideways: the drag holds the pointer and locks text selection.
    await page.mouse.move(map.trackLeft - 120, startY + dy, { steps: 2 })
    const outside = await settle(page, readMap)
    assert.equal(outside.locked, true, 'leaving the rail locks the selection')
    assert.ok(Math.abs(outside.scrollTop - moved.scrollTop) <= 1, 'a sideways move does not scroll')

    await page.mouse.up()
    await page.waitForFunction(
      (selector) =>
        !document.querySelector(selector).classList.contains('is-dragging') &&
        !document.body.classList.contains('session-minimap-drag-active'),
      OVERLAY,
    )
    // After the release a move over the map is a hover: the preview card shows
    // (only without a drag) and the transcript stays where it was.
    const released = await page.evaluate(readMap)
    assert.equal(await page.locator(PREVIEW).count(), 0, 'the press hid the preview card')
    await page.mouse.move(map.x, map.surfaceTop + map.surfaceHeight * 0.1, { steps: 3 })
    await page.waitForSelector(PREVIEW)
    const hovered = await page.evaluate(readMap)
    assert.equal(hovered.scrollTop, released.scrollTop, 'no scroll after the release')
  })

  test(`at ${width} the wheel over the minimap scrolls the transcript by its delta and the overlay follows`, async (t) => {
    const { page, map, scale } = await openLong(t, width)
    const y = map.surfaceTop + map.surfaceHeight * 0.35
    await page.mouse.move(map.x, y)
    await assertOnTrack(page, map.x, y)
    await page.mouse.wheel(0, -120)
    await page.waitForFunction(
      (target) =>
        Math.abs(document.querySelector('.session-view-pane.is-main .transcript-scroll').scrollTop - target) <= 1,
      map.scrollTop - 120,
    )
    const after = await settle(page, readMap)
    assert.ok(Math.abs(after.scrollTop - (map.scrollTop - 120)) <= 1, `scrollTop ${after.scrollTop}`)
    assertOverlayAt(after, scale, 'after the wheel')
  })
}
