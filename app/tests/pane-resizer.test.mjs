// The pane resizers on the real route, over the fixture server (stub CLI). The
// crew pane's handle ("Resize crew pane") sits on the crew rail's left edge,
// between the session's pane (the main transcript or an opened subagent) and
// the crew rail. Its width is kept in memory while the pane is hidden and shown
// again, and in localStorage (`skein.layout.crewWidth`) across a reload. At
// 1100px and below the handles are not shown.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { frames, settle } from './helpers/page-probes.mjs'

const ui = useFixtureBrowser()

const CREW_HANDLE = '[role="separator"][aria-label="Resize crew pane"]'
const LIST_HANDLE = '[role="separator"][aria-label="Resize session list"]'

/** Runs in the page: the crew rail, the pane beside it and the handle, as boxes. */
function readCrew() {
  const box = (selector) => {
    const node = document.querySelector(selector)
    if (!node) return null
    const rect = node.getBoundingClientRect()
    return { left: rect.left, right: rect.right, width: rect.width, top: rect.top, height: rect.height }
  }
  const handle = document.querySelector('[aria-label="Resize crew pane"]')
  return {
    main: box('.session-workspace > .session-main'),
    rail: box('.session-workspace > .rail'),
    handle: box('.session-workspace > .rail > .pane-resizer'),
    shown: handle ? getComputedStyle(handle).display !== 'none' : false,
    value: handle ? Number(handle.getAttribute('aria-valuenow')) : null,
    dragging: Boolean(handle?.classList.contains('is-dragging')),
    cursor: document.body.style.cursor,
    stored: localStorage.getItem('skein.layout.crewWidth'),
  }
}

/** The session `subagents` at `width`. */
async function openSubagents(t, width = 1440, ready = CREW_HANDLE) {
  const { id } = ui.fixture.sessions.find((session) => session.label === 'subagents')
  return openPage(t, ui.browser, `${ui.fixture.url}?session=${id}`, { width, ready })
}

/** Wait until the handle says `value`, then return the settled boxes. */
async function crewAt(page, value) {
  await page.waitForFunction(
    ([selector, expected]) => document.querySelector(selector)?.getAttribute('aria-valuenow') === String(expected),
    [CREW_HANDLE, value],
  )
  return settle(page, readCrew)
}

/** The rail is `value` wide on screen, and the handle says so. */
function assertWidth(crew, value, what) {
  assert.equal(crew.value, value, `${what}: aria-valuenow`)
  assert.ok(Math.abs(crew.rail.width - value) <= 0.5, `${what}: the rail is ${crew.rail.width}px wide, expected ${value}`)
}

/** Press the handle's centre and wait for the drag to start. */
async function pressHandle(page, selector) {
  const box = await page.locator(selector).boundingBox()
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.waitForSelector(`${selector}.is-dragging`)
  return at
}

test('at 1440 the crew handle sits between an opened subagent pane and the crew rail', async (t) => {
  const page = await openSubagents(t)
  // Open a subagent as a user does: its card in the crew rail.
  await page.locator('.session-workspace > .rail .crew-card:not(.crew-main)').first().click()
  await page.waitForSelector('.session-view-pane.is-main', { state: 'hidden' })
  await page.waitForSelector('.session-main > .session-view-pane:not(.is-main)')
  const crew = await settle(page, readCrew)
  t.diagnostic(JSON.stringify(crew))
  assert.equal(crew.shown, true)
  assertWidth(crew, 300, 'at first')
  assert.ok(Math.abs(crew.main.right - crew.rail.left) <= 1, 'the subagent pane ends where the rail starts')
  assert.ok(crew.handle.left < crew.rail.left && crew.handle.right > crew.rail.left, 'the handle straddles that edge')
  assert.ok(Math.abs(crew.handle.height - crew.rail.height) <= 1, 'the handle runs the full height of the rail')
})

for (const width of [800, 480]) {
  test(`at ${width} the crew pane opens without a resize handle`, async (t) => {
    const page = await openSubagents(t, width, '[aria-label="Show crew pane"]')
    await page.locator('[aria-label="Show crew pane"]').first().click()
    await page.waitForSelector('.session-workspace > .rail')
    const crew = await settle(page, readCrew)
    t.diagnostic(JSON.stringify(crew))
    assert.ok(crew.rail.width > 0, 'the crew pane is open')
    assert.equal(crew.shown, false, 'its handle is not displayed')
    assert.equal(await page.locator(CREW_HANDLE).isVisible(), false)
  })
}

test('at 1440 dragging the crew handle resizes the rail with the pointer until release', async (t) => {
  const page = await openSubagents(t)
  const start = await pressHandle(page, CREW_HANDLE)
  // The handle is on the rail's left edge: left grows it, right shrinks it.
  await page.mouse.move(start.x - 60, start.y, { steps: 3 })
  assertWidth(await crewAt(page, 360), 360, '60px left')
  const held = await settle(page, readCrew)
  assert.equal(held.cursor, 'col-resize', 'the page shows the resize cursor while dragging')
  await page.mouse.move(start.x + 40, start.y, { steps: 3 })
  assertWidth(await crewAt(page, 260), 260, '40px right of the start')

  await page.mouse.up()
  await page.waitForFunction((selector) => !document.querySelector(selector).classList.contains('is-dragging'), CREW_HANDLE)
  await frames(page)
  const released = await settle(page, readCrew)
  assert.equal(released.cursor, '', 'the cursor is restored')
  // A move after the release is delivered (page.mouse.move resolves after the
  // event is handled) and changes nothing.
  await page.mouse.move(start.x - 100, start.y, { steps: 3 })
  assertWidth(await settle(page, readCrew), 260, 'after the release')
})

test('at 1440 dragging the crew handle stops at 520 and 240', async (t) => {
  const page = await openSubagents(t)
  const start = await pressHandle(page, CREW_HANDLE)
  await page.mouse.move(start.x - 400, start.y, { steps: 4 })
  assertWidth(await crewAt(page, 520), 520, 'dragged 400px left')
  await page.mouse.move(start.x + 400, start.y, { steps: 4 })
  assertWidth(await crewAt(page, 240), 240, 'dragged 400px right')
  await page.mouse.up()
  const separator = page.locator(CREW_HANDLE)
  assert.equal(await separator.getAttribute('aria-valuemin'), '240')
  assert.equal(await separator.getAttribute('aria-valuemax'), '520')
})

test('at 1440 the focused crew handle steps by 16, by 48 with Shift, jumps to the ends and resets with Enter', async (t) => {
  const page = await openSubagents(t)
  await page.locator(CREW_HANDLE).focus()
  const steps = [
    ['ArrowLeft', 316],
    ['Shift+ArrowLeft', 364],
    ['ArrowRight', 348],
    ['Shift+ArrowRight', 300],
    ['Home', 240],
    ['ArrowRight', 240],
    ['End', 520],
    ['ArrowLeft', 520],
    ['Enter', 300],
  ]
  for (const [key, value] of steps) {
    await page.keyboard.press(key)
    assertWidth(await crewAt(page, value), value, key)
  }
})

test('at 1440 the crew width is kept when the pane is hidden and shown, and after a reload', async (t) => {
  const page = await openSubagents(t)
  const start = await pressHandle(page, CREW_HANDLE)
  await page.mouse.move(start.x - 80, start.y, { steps: 3 })
  await crewAt(page, 380)
  await page.mouse.up()
  await page.waitForFunction((selector) => !document.querySelector(selector).classList.contains('is-dragging'), CREW_HANDLE)

  await page.locator('[aria-label="Hide crew pane"]').first().click()
  await page.waitForSelector('.session-workspace > .rail', { state: 'detached' })
  await page.locator('[aria-label="Show crew pane"]').first().click()
  assertWidth(await crewAt(page, 380), 380, 'shown again')

  await page.reload()
  await page.waitForSelector(CREW_HANDLE)
  const reloaded = await crewAt(page, 380)
  assertWidth(reloaded, 380, 'after the reload')
  assert.equal(reloaded.stored, '380', 'the width is stored')
})

test('at 1440 dragging the session list handle right widens the list', async (t) => {
  const page = await openSubagents(t, 1440, LIST_HANDLE)
  const listWidth = () => page.locator('.session-rail').evaluate((node) => node.getBoundingClientRect().width)
  assert.equal(await listWidth(), 300)
  const start = await pressHandle(page, LIST_HANDLE)
  await page.mouse.move(start.x + 40, start.y, { steps: 3 })
  await page.waitForFunction((selector) => document.querySelector(selector).getAttribute('aria-valuenow') === '340', LIST_HANDLE)
  await page.mouse.up()
  await frames(page)
  assert.equal(await listWidth(), 340)
})
