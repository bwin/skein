// The session list on the real route: the filter by typing and its clear
// button, and opening a session by clicking its row. Viewing never starts a
// session (AGENTS.md): the click starts no Claude process, sends nothing that
// is not a read, and opens no MCP consent sheet, also for the session that
// lives in a folder with a project `.mcp.json`.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { frames, sessionStarts } from './helpers/page-probes.mjs'
import { openPage } from './helpers/page-watch.mjs'

const ui = useFixtureBrowser()

const SAVED = '.session-list .session-row:not(.is-draft)'
const filterField = (page) => page.getByRole('searchbox', { name: 'Filter sessions' })
const projects = (page) => page.locator(`${SAVED} .session-project-name`).allTextContents()

test('typing in the filter keeps the matching rows, says when none match, and clear shows every row again', async (t) => {
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: SAVED })
  await page.waitForFunction((count) => document.querySelectorAll('.session-list .session-row:not(.is-draft)').length === count, ui.fixture.sessions.length)
  const all = await projects(page)
  assert.deepEqual([...new Set(all)].sort(), ['lantern', 'orchard'])

  await filterField(page).click()
  await page.keyboard.type('lantern')
  await page.waitForFunction(() => document.querySelectorAll('.session-list .session-row:not(.is-draft)').length === 1)
  assert.deepEqual(await projects(page), ['lantern'])
  assert.equal(await page.locator('.session-row.is-draft').count(), 1, 'the draft row is not filtered')

  await page.keyboard.type(' no-such-word')
  await page.locator('.session-list').getByText('No sessions match that filter.').waitFor()
  assert.equal(await page.locator(SAVED).count(), 0)

  await page.getByRole('button', { name: 'clear', exact: true }).click()
  await page.waitForFunction((count) => document.querySelectorAll('.session-list .session-row:not(.is-draft)').length === count, all.length)
  assert.deepEqual(await projects(page), all, 'the same rows in the same order')
  assert.equal(await filterField(page).inputValue(), '')
  assert.equal(await page.getByRole('button', { name: 'clear', exact: true }).count(), 0)
})

/** The paths the page asks for from now on; `settled()` waits until each has its answer. */
function openRequests(page) {
  const open = new Set()
  const seen = []
  const waiting = []
  const check = () => open.size === 0 && waiting.splice(0).forEach((done) => done())
  page.on('request', (request) => {
    open.add(request)
    seen.push(new URL(request.url()).pathname)
  })
  for (const event of ['requestfinished', 'requestfailed']) {
    page.on(event, (request) => {
      open.delete(request)
      check()
    })
  }
  return { seen, settled: () => new Promise((done) => (waiting.push(done), check())) }
}

const CASES = [
  { index: 0, label: 'an ordinary session', last: 'Skip a day when it rained 10 mm or more' },
  { index: 6, label: 'the session in the folder with a project .mcp.json', last: 'press and hold the pairing button' },
]

for (const { index, label, last } of CASES) {
  test(`clicking the row of ${label} shows it and starts no process, sends no command and opens no consent sheet`, async (t) => {
    const { id } = ui.fixture.sessions[index]
    const page = await openPage(t, ui.browser, ui.fixture.url, { ready: SAVED, calls: true })
    const title = await page.evaluate(async (key) => {
      const { useSessionsStore } = await import('/src/sessions.ts')
      return useSessionsStore.getState().sessions.find((session) => session.id === key).title
    }, id)
    const starts = sessionStarts(ui.fixture).length
    const requests = openRequests(page)

    await page.locator(SAVED).filter({ has: page.locator('.session-row-title', { hasText: title }) }).first().click()
    // The transcript in full: it comes after any start the click could make.
    await page.locator('.session-transcript-pane').getByText(last).waitFor()
    await page.waitForFunction((key) => new URLSearchParams(location.search).get('session') === key, id)
    // Every answer the page asked for is in, and what it set off is drawn.
    await requests.settled()
    await frames(page)

    assert.deepEqual(sessionStarts(ui.fixture, id), [], 'no Claude process for this session')
    assert.equal(sessionStarts(ui.fixture).length, starts, 'no Claude process at all')
    assert.deepEqual(page.calls.named(/./), [], 'nothing but reads')
    assert.deepEqual(requests.seen.filter((path) => path.includes('mcp-consent')), [], 'the consent sheet was not even asked for')
    assert.equal(await page.locator('.mcp-consent').count(), 0, 'no consent sheet')
    assert.equal(await page.locator('.session-row.is-selected .session-row-title').textContent(), title)
  })
}
