// PickerHud moves nothing in its host rail at 1440, 800 and 480 and takes the
// 31px of the strip (or of the raised cap): on the real route, in the real
// SessionSidebar and CrewRail, and in the story's hosts for the label and target
// cases the fixture sessions cannot reach. Also: the real rails print the
// primitive's markup.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openStory } from './helpers/gallery.mjs'
import { frames } from './helpers/page-probes.mjs'
import { openPage } from './helpers/page-watch.mjs'

const ui = useFixtureBrowser()

const WIDTHS = [[1440, 900], [800, 1000], [480, 900]]

/** Runs in the page: the boxes of a rail, without the picker's own strip and badges. */
function railBoxes({ rail, rows, list }) {
  const host = document.querySelector(rail)
  const boxes = (selector) =>
    [...host.querySelectorAll(selector)].map((element) => {
      const box = element.getBoundingClientRect()
      return [box.x, box.y, box.width, box.height]
    })
  return {
    rail: (({ x, y, width, height }) => [x, y, width, height])(host.getBoundingClientRect()),
    rows: boxes(`${rows}, ${rows} *:not([class*="badge"])`),
    foot: boxes('.session-rail-foot'),
    list: host.querySelector(list).clientHeight,
    strip: boxes('.ui-picker-strip').length,
    badges: boxes('.ui-picker-badge').length,
  }
}

const RAILS = {
  Control: { name: 'session list', rail: '.session-rail', rows: '.session-row', list: '.session-list', show: 'Show session list' },
  Alt: { name: 'crew rail', rail: '.session-workspace > .rail', rows: '.crew-card', list: '.rail-list', show: 'Show crew pane' },
}

for (const [width, height] of WIDTHS) {
  for (const [modifier, where] of Object.entries(RAILS)) {
    test(`${modifier} held: the real ${where.name} moves no row and its strip takes 31px at ${width}`, async (t) => {
      const { id } = ui.fixture.sessions.find((session) => session.label === 'subagents')
      const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${id}`, { width, height })
      await page.locator('.session-workspace > .rail .crew-card, [aria-label="Show crew pane"]').first().waitFor()
      // A closed pane is opened the way the user does, so the rest state shows it.
      const show = page.getByRole('button', { name: where.show })
      if (await show.count()) await show.click()
      await page.locator(`${where.rail} ${where.rows}`).first().waitFor()
      await frames(page)
      const rest = await page.evaluate(railBoxes, where)

      await page.keyboard.down(modifier)
      await page.locator(`${where.rail} .ui-picker-strip`).waitFor()
      await page.keyboard.press('1')
      await page.locator(`${where.rail} .ui-picker-badge[data-exact="true"]`).waitFor()
      await frames(page)
      const held = await page.evaluate(railBoxes, where)
      await page.keyboard.press('Escape')
      await page.keyboard.up(modifier)

      assert.equal(rest.strip + rest.badges, 0, 'nothing of the picker at rest')
      assert.ok(held.strip === 1 && held.badges > 0, `strip and badges show: ${held.strip}, ${held.badges}`)
      assert.deepEqual(held.rows, rest.rows, 'no row moves')
      assert.deepEqual(held.foot, rest.foot, 'the foot stays')
      // Up to 900px the crew rail is a capped strip; CrewRail raises the cap by 31px.
      const capped = modifier === 'Alt' && width <= 900
      assert.equal(rest.list - held.list, capped ? 0 : 31, 'the strip takes 31px of the list, or of the raised cap')
      assert.equal(held.rail[3] - rest.rail[3], capped ? 31 : 0, 'the rail grows only when its cap is raised')
    })
  }
}

/** Runs in the page: every box of a story specimen, with and without the HUD. */
function measureHost(specimen) {
  const origin = specimen.getBoundingClientRect()
  const boxes = (selector) =>
    [...specimen.querySelectorAll(selector)].map((element) => {
      const box = element.getBoundingClientRect()
      return [box.x - origin.x, box.y - origin.y, box.width, box.height]
    })
  const rows = 'aside button, aside button *:not([class*="badge"])'
  const badges = [...specimen.querySelectorAll('[class*="badge"]')]
  const strip = specimen.querySelector('[role="status"]')
  const list = strip.previousElementSibling
  const read = () => ({ rows: boxes(rows), foot: boxes('.session-rail-foot'), list: list.clientHeight })
  const out = {
    host: boxes('aside'),
    strip: boxes('[role="status"], [role="status"] *'),
    badges: boxes('[class*="badge"]'),
    on: read(),
  }
  // The story host has no CrewRail around it: the test lowers the capped
  // strip by the 31px that CrewRail raises it by (checked on the real route above).
  const host = specimen.querySelector('aside')
  const { height } = host.style
  out.capped = host.matches('.rail') && window.innerWidth <= 900
  for (const element of [...badges, strip]) element.style.display = 'none'
  if (out.capped) host.style.height = `${host.offsetHeight - 31}px`
  out.off = read()
  for (const element of [...badges, strip]) element.style.display = ''
  host.style.height = height
  return out
}

for (const [width] of WIDTHS) {
  test(`story hosts with the production rail classes: the HUD moves no row and takes 31px at ${width}`, async (t) => {
    const page = await openStory(t, ui.browser, ui.fixture.url, 'foundations/ui-picker-hud', { width })
    const pairs = await page.locator('[data-pair]').all()
    assert.equal(pairs.length, 7)
    for (const pair of pairs) {
      const name = await pair.getAttribute('data-pair')
      const shown = await pair.locator('[data-specimen]').evaluate(measureHost)
      assert.ok(shown.strip.length > 0 && shown.badges.length > 0, `${name}: strip and badges show`)
      assert.deepEqual(shown.on.rows, shown.off.rows, `${name}: no row moves`)
      assert.deepEqual(shown.on.foot, shown.off.foot, `${name}: the foot stays`)
      assert.equal(
        shown.off.list - shown.on.list,
        shown.capped ? 0 : 31,
        `${name}: the strip takes 31px of the list, or of the raised cap`,
      )
    }
  })
}

test('the real rails print the primitive markup', async (t) => {
  // Structure without the text and the digits: the labels differ, the markup must not.
  const shape = async (page, selector) =>
    (await page.locator(selector).first().evaluate((element) => element.outerHTML)).replace(/>[^<]*</g, '><')
  const hud = await openStory(t, ui.browser, ui.fixture.url, 'foundations/ui-picker-hud')
  const stripOf = await shape(hud, '[data-pair="picker-session-exact"] .ui-picker-strip')
  const badgeOf = await shape(hud, '[data-pair="picker-session-exact"] .ui-picker-badge')
  const sidebar = await openStory(t, ui.browser, ui.fixture.url, 'views/session-sidebar', { variant: 'hotkeys' })
  await sidebar.waitForSelector('.ui-picker-strip')
  assert.equal(await shape(sidebar, '.session-rail .ui-picker-strip'), stripOf, 'SessionSidebar strip')
  assert.equal(await shape(sidebar, '.session-rail .ui-picker-badge'), badgeOf, 'SessionSidebar badge')
  const crew = await openStory(t, ui.browser, ui.fixture.url, 'composites/crew-rail', { variant: 'hotkeys' })
  await crew.waitForSelector('.ui-picker-strip')
  assert.equal(await shape(crew, '.rail .ui-picker-strip'), stripOf, 'CrewRail strip')
  assert.equal(await shape(crew, '.rail .ui-picker-badge'), badgeOf, 'CrewRail badge')
  assert.equal(await crew.locator('.session-hotkey-strip, .session-hotkey-badge').count(), 0)
})
