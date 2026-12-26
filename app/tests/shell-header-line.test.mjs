// A subagent's facts are on its title's tooltip; the one-line header of every
// pane is in shell.test.mjs. The way to a parent agent is the agent menu and the crew pane.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openMock } from './helpers/gallery.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { TRIGGER, pick } from './shell-page.mjs'

const ui = useFixtureBrowser()

/** The session with subagents, at this size; its first task card is shown. */
async function openSubagents(t, options) {
  const { id } = ui.fixture.sessions.find((session) => session.label === 'subagents')
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${id}`, { ...options, ready: TRIGGER })
  await page.waitForSelector('.session-view-pane:not([hidden]) .task-card')
  return page
}

/** The tooltip of the focused or hovered host, as text and box. */
async function shownTip(page) {
  await page.waitForSelector('[role="tooltip"]')
  return page.locator('[role="tooltip"]').evaluate((e) => {
    const rect = e.getBoundingClientRect()
    return { text: e.textContent, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
  })
}

for (const [width, height] of [[1440, 900], [800, 1000], [480, 900]]) {
  test(`a subagent's facts are on its title's tooltip, in view, at ${width}`, async (t) => {
    const page = await openSubagents(t, { width, height })
    await pick(page, 1)
    const label = await page.locator('.session-back').getAttribute('aria-label')
    assert.match(label, /^Back to the main session — .+/)
    // Keyboard focus opens it, as hover does.
    await page.locator('.session-back').focus()
    const tip = await shownTip(page)
    assert.ok(tip.text.startsWith(label), 'the way back comes first')
    const facts = tip.text.slice(label.length).split(' · ').filter(Boolean)
    assert.match(facts[0], /^main \/ .+/, 'where the agent sits')
    assert.match(facts[1], /^(queued|running|done|failed|launched)$/, 'status')
    assert.match(facts[2], /^model .+/)
    assert.match(facts[3], /^effort .+/)
    assert.match(facts[4], /^(1 call|(?!1 )[\d,]+ calls)$/)
    assert.ok(facts[5], 'duration')
    assert.ok(tip.left >= 0 && tip.right <= width && tip.top >= 0 && tip.bottom <= height, 'inside the viewport')
    await page.keyboard.press('Escape')
    await page.waitForSelector('[role="tooltip"]', { state: 'detached' })

    // The main title opens its tooltip on keyboard focus too.
    await page.locator('.session-back').click()
    await page.locator('.session-title-text').focus()
    const main = await shownTip(page)
    assert.ok(main.left >= 0 && main.right <= width, 'inside the viewport')
  })
}

test('a parent of a nested agent opens from the agent menu and from the crew pane', async (t) => {
  // Its one view, `nested`, has no tab to wait for.
  const page = await openMock(t, ui.browser, ui.fixture.url, 'depth-2')
  await page.locator(TRIGGER).waitFor()
  // The menu lists main, then A, then B (depth 2).
  await page.locator(TRIGGER).click()
  await page.locator('.header-agent-pop').waitFor()
  assert.equal(await page.locator('.header-agent-option').count(), 3)
  await page.locator(TRIGGER).click()
  await page.waitForSelector('.header-agent-pop', { state: 'detached' })

  await pick(page, 2)
  assert.equal(await page.locator(`${TRIGGER}-label`).textContent(), 'Trace the schema generator')
  await page.locator('.session-back').focus()
  const tip = await shownTip(page)
  assert.ok(
    tip.text.includes('main / Map the config loader / Trace the schema generator'),
    tip.text,
  )
  await page.keyboard.press('Escape')

  // The parent through the agent menu.
  await pick(page, 1)
  assert.equal(await page.locator(`${TRIGGER}-label`).textContent(), 'Map the config loader')

  // The parent through the crew pane.
  await pick(page, 2)
  await page.locator('.crew-card[data-depth="1"]').click()
  assert.equal(await page.locator(`${TRIGGER}-label`).textContent(), 'Map the config loader')
})
