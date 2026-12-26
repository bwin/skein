// Browser back and forward between sessions and the draft, on the real route.
// The app writes `?session=` with `replaceState` only: choosing a session in
// the list makes no history entry of its own. The test makes the entries the
// way any same-page navigation would (`pushState` of the current address, as
// scene setup), then the user's choice replaces it, and `page.goBack` /
// `page.goForward` move between them without reloading the page. No step
// starts a Claude process.
import test from 'node:test'
import assert from 'node:assert/strict'
import { field } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { sessionStarts } from './helpers/page-probes.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { openCard, type } from './unsent-page.mjs'

const ui = useFixtureBrowser()

/** The last words of each fixture session's transcript, by its position. */
const LAST = { 0: 'Skip a day when it rained 10 mm or more', 6: 'press and hold the pairing button' }

const sessionParam = (page) => page.evaluate(() => new URLSearchParams(location.search).get('session'))
const shownTitle = (page) => page.locator('.session-row[aria-current="true"] .session-row-title').textContent()

/** A history entry for the address shown now, so the next choice gets its own. */
const keepEntry = (page) => page.evaluate(() => history.pushState(null, '', location.href))

/** Choose the session at `index` in the list, by its title. */
async function choose(page, index) {
  const { id } = ui.fixture.sessions[index]
  const title = await page.evaluate(async (key) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    return useSessionsStore.getState().sessions.find((session) => session.id === key).title
  }, id)
  await page.locator('.session-row:not(.is-draft)').filter({ has: page.locator('.session-row-title', { hasText: title }) }).first().click()
  await shows(page, index)
  return title
}

/** The session at `index` is shown in full and named in the address. */
async function shows(page, index) {
  const { id } = ui.fixture.sessions[index]
  await page.waitForFunction((key) => new URLSearchParams(location.search).get('session') === key, id)
  await page.locator('.session-transcript-pane').getByText(LAST[index]).waitFor()
}

/** The page was not loaded again: what was set on `window` is still there. */
const samePage = (page) => page.evaluate(() => window.__historyProbe === true)

test('back and forward between two sessions show each one again, in the same page, with no process started', async (t) => {
  const { url, sessions } = ui.fixture
  const page = await openPage(t, ui.browser, `${url}?session=${sessions[0].id}`)
  await shows(page, 0)
  await page.evaluate(() => {
    window.__historyProbe = true
  })
  const first = await shownTitle(page)
  await keepEntry(page)
  const second = await choose(page, 6)

  await page.goBack()
  await shows(page, 0)
  assert.equal(await shownTitle(page), first)
  assert.equal(await page.getByText(LAST[6]).count(), 0, 'the other transcript is gone')

  await page.goForward()
  await shows(page, 6)
  assert.equal(await shownTitle(page), second)
  assert.equal(await page.getByText(LAST[0]).count(), 0, 'the other transcript is gone')

  assert.equal(await samePage(page), true, 'no reload: the history was moved within the page')
  assert.deepEqual(sessionStarts(ui.fixture, sessions[0].id), [])
  assert.deepEqual(sessionStarts(ui.fixture, sessions[6].id), [])
  assert.equal(await page.locator('.mcp-consent').count(), 0)
})

test('back from a session to the address without one shows the draft again', async (t) => {
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: '.draft-cwd-bar' })
  await keepEntry(page)
  await choose(page, 0)
  await page.goBack()
  await page.waitForFunction(() => !new URLSearchParams(location.search).has('session'))
  await page.locator('.draft-cwd-bar').waitFor({ timeout: 5000 })
  assert.equal(await page.locator('.session-row.is-draft').count(), 1)
})

test('back from a session to the address without one shows the draft that was left, with its text, and no session; forward shows the session again, in the same page, with no process started', async (t) => {
  const { url, sessions } = ui.fixture
  const page = await openPage(t, ui.browser, url, { ready: '.session-row.is-draft' })
  await page.evaluate(() => {
    window.__historyProbe = true
  })
  const starts = sessionStarts(ui.fixture).length
  await type(page, 'the words of the draft')
  await keepEntry(page)
  await choose(page, 0)
  assert.equal(await page.locator('.draft-cwd-bar').count(), 0, 'the session is shown, not the draft')

  await page.goBack()
  await page.waitForFunction(() => !new URLSearchParams(location.search).has('session'))
  await page.waitForFunction(() => !document.querySelector('.session-row[aria-current="true"]:not(.is-draft)'))
  assert.equal(await page.locator('.session-transcript-pane').getByText(LAST[0]).count(), 0)
  await page.locator('.draft-cwd-bar').waitFor()
  assert.equal(await page.locator('.session-row.is-draft').count(), 1)
  await openCard(page)
  assert.equal(await field(page).inputValue(), 'the words of the draft')

  await page.goForward()
  await shows(page, 0)
  assert.equal(await sessionParam(page), sessions[0].id)
  assert.equal(await page.locator('.draft-cwd-bar').count(), 0, 'the session is shown, not the draft')
  assert.equal(await samePage(page), true, 'no reload: the history was moved within the page')
  assert.equal(sessionStarts(ui.fixture).length, starts, 'no Claude process')
  assert.equal(await page.locator('.mcp-consent').count(), 0)
})

test('"close current session" in the palette shows the home pane and opens no draft', async (t) => {
  const { url, sessions } = ui.fixture
  const page = await openPage(t, ui.browser, `${url}?session=${sessions[0].id}`)
  await shows(page, 0)
  await page.keyboard.press('Control+k')
  await page.locator('.palette-row').filter({ hasText: 'close current session' }).click()
  await page.locator('.session-home').waitFor()
  await page.waitForFunction(() => !new URLSearchParams(location.search).has('session'))
  assert.equal(await page.locator('.draft-cwd-bar').count(), 0)
  assert.equal(await page.locator('.session-row.is-draft').count(), 0)
})
