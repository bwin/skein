// A subagent's transcript on the real route, over the fixture server (stub
// CLI), selected the way a user does: from the header's agent select or from
// the crew rail. It is the same transcript as the main one (AGENTS.md, "One
// transcript renderer"): turn footers, the start at the bottom, and the task
// prompt and hand-back report as blocks inside it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { frames, settle } from './helpers/page-probes.mjs'

const ui = useFixtureBrowser()

const SUBAGENTS = 2
const subagentsUrl = () => `${ui.fixture.url}?session=${ui.fixture.sessions[SUBAGENTS].id}`
const DOCS = 'Audit irrigation docs'
const DOCS_PROMPT = 'Read docs/irrigation.md and list any statement that no longer matches the code in src/.'
const IDLE = 'Stand by for the release'
const IDLE_PROMPT = 'Wait until the release branch is cut, then report back.'

const branchPane = (page) => page.locator('.session-view-pane.is-branch')
const branchList = (page) => branchPane(page).locator('.transcript-scroll .entry-list').first()

async function selectInHeader(page, title) {
  await page.locator('.header-agent-trigger').click()
  await page.locator('.header-agent-option', { hasText: title }).click()
  await branchPane(page).and(page.locator(`[aria-label="Subagent branch: ${title}"]`)).waitFor()
}

async function selectInRail(page, title) {
  await page.locator('.crew-card', { hasText: title }).click()
  await branchPane(page).and(page.locator(`[aria-label="Subagent branch: ${title}"]`)).waitFor()
}

test('a subagent picked in the agent select has a turn footer after its turn, revealed by hovering the turn', async (t) => {
  const page = await openPage(t, ui.browser, subagentsUrl(), { ready: '.header-agent-trigger' })
  await selectInHeader(page, DOCS)
  const list = branchList(page)
  const heads = list.locator('.assistant-turn-head')
  const footers = list.locator('.turn-footer')
  assert.equal(await heads.count(), 1)
  assert.equal(await footers.count(), 1)
  assert.equal(await footers.getAttribute('data-turn'), await heads.getAttribute('data-turn'))
  assert.equal(await footers.locator('.turn-footer-provider').textContent(), 'claude')
  assert.equal(await footers.locator('.turn-footer-model').textContent(), 'sonnet-5.5')
  assert.equal(await footers.getAttribute('data-revealed'), 'false')
  await list.locator('.assistant-turn-body .tool-group').hover()
  await list.locator('.turn-footer[data-revealed="true"]').waitFor({ state: 'attached' })
})

test('the task prompt and the hand-back report are blocks inside the subagent transcript', async (t) => {
  const page = await openPage(t, ui.browser, subagentsUrl(), { ready: '.crew-card' })
  await selectInRail(page, DOCS)
  const list = branchList(page)
  const prompt = list.locator(':scope > .text-entry.text-user').first()
  assert.match(await prompt.textContent(), new RegExp(DOCS_PROMPT.replace(/[.]/g, '\\.')))
  assert.equal(await branchPane(page).getByText(DOCS_PROMPT, { exact: false }).count(), 1, 'the prompt is shown once')
  const report = list.locator(':scope > .handback')
  assert.equal(await report.count(), 1)
  const head = report.locator('.handback-head')
  assert.equal(await head.getAttribute('aria-expanded'), 'false')
  await head.click()
  await page.waitForFunction((element) => element.getAttribute('aria-expanded') === 'true', await head.elementHandle())
  const body = page.locator(`[id="${await head.getAttribute('aria-controls')}"]`)
  await body.waitFor()
  assert.match(await body.textContent(), /The docs list a --dry flag; the CLI no longer parses it\./)
  // Both are rows of the transcript's own list, between its left and right edges.
  const listBox = await list.boundingBox()
  for (const block of [prompt, report]) {
    const box = await block.boundingBox()
    assert.ok(box.x >= listBox.x - 0.5 && box.x + box.width <= listBox.x + listBox.width + 0.5)
  }
})

test('a subagent picked in the crew rail starts at the bottom of its transcript, also when picked again', async (t) => {
  // 360 high: the branch pane is shorter than this transcript, and the page still fits.
  const page = await openPage(t, ui.browser, subagentsUrl(), { height: 360, ready: '.crew-card' })
  const position = () =>
    settle(page, () => {
      const element = document.querySelector('.session-view-pane.is-branch .transcript-scroll')
      return { top: Math.round(element.scrollTop), bottom: element.scrollHeight - element.clientHeight }
    })
  await selectInRail(page, DOCS)
  const first = await position()
  t.diagnostic(`first pick: scrollTop ${first.top} of ${first.bottom}`)
  assert.ok(first.bottom > 0, 'the transcript is taller than its pane')
  assert.ok(Math.abs(first.top - first.bottom) <= 1, 'starts at the bottom')

  // Scroll it to the top with the wheel, go back to main, and pick it again.
  const box = await branchPane(page).locator('.transcript-scroll').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, -2000)
  await page.waitForFunction(() => document.querySelector('.session-view-pane.is-branch .transcript-scroll').scrollTop === 0)
  await page.locator('.crew-card.crew-main').click()
  await branchPane(page).waitFor({ state: 'detached' })
  await selectInRail(page, DOCS)
  const again = await position()
  assert.ok(Math.abs(again.top - again.bottom) <= 1, `picked again: scrollTop ${again.top} of ${again.bottom}`)
})

/** The `subagents` session plus one more helper that never wrote a line. */
function withIdleHelper(events) {
  const id = 'toolu_tc119_idle'
  const stamp = '2026-11-23T09:00:49.500Z'
  const call = { type: 'tool_use', id, name: 'Task', input: { description: IDLE, subagent_type: 'general-purpose', prompt: IDLE_PROMPT } }
  const extra = [
    { type: 'assistant', uuid: 'tc119-idle-a', timestamp: stamp, parent_tool_use_id: null, message: { id: 'msg_tc119_idle', role: 'assistant', model: 'claude-sonnet-5-5', content: [call], stop_reason: 'tool_use' } },
    { type: 'system', subtype: 'task_started', uuid: 'tc119-idle-s', timestamp: stamp, task_id: 'tc119idle', tool_use_id: id, description: IDLE, subagent_type: 'general-purpose', spawn_depth: 1, prompt: IDLE_PROMPT, task_type: 'local_agent' },
    { type: 'system', subtype: 'task_notification', uuid: 'tc119-idle-n', timestamp: stamp, task_id: 'tc119idle', tool_use_id: id, status: 'completed' },
  ]
  return [...events, ...extra.map((event) => ({ t: 40_000, event }))]
}

/** Boxes of the branch pane, its scroller, its list and the prompt block. */
const branchLayout = (page) =>
  page.evaluate(() => {
    const pane = document.querySelector('.session-view-pane.is-branch')
    const box = (element) => {
      const { x, width } = element.getBoundingClientRect()
      return [Math.round(x * 100) / 100, Math.round(width * 100) / 100]
    }
    const list = pane.querySelector('.transcript-scroll .entry-list')
    return {
      pane: box(pane),
      scroller: box(pane.querySelector('.transcript-scroll')),
      list: box(list),
      prompt: box(list.querySelector(':scope > .text-entry.text-user')),
      classes: [pane.className, pane.querySelector('.transcript-scroll').className.replace(/\s+/g, ' ')],
    }
  })

test('a subagent with no entries shows its prompt in the same transcript layout as one with entries', async (t) => {
  const id = ui.fixture.sessions[SUBAGENTS].id
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: '.session-row' })
  await page.route((url) => url.pathname === `/api/sessions/${id}`, async (route) => {
    const answer = await (await route.fetch()).json()
    return route.fulfill({ json: { ...answer, events: withIdleHelper(answer.events) } })
  })
  await page.goto(subagentsUrl())
  await selectInRail(page, DOCS)
  await frames(page)
  const full = await branchLayout(page)
  await selectInRail(page, IDLE)
  const list = branchList(page)
  await list.locator('.text-user', { hasText: IDLE_PROMPT }).waitFor()
  await frames(page)
  const empty = await branchLayout(page)
  assert.deepEqual(empty, full)
  assert.equal(await list.locator('.assistant-turn-head, .turn-footer, .tool-group, .tool-row').count(), 0, 'no turn of its own')
  assert.equal(await branchPane(page).getByText(IDLE_PROMPT).count(), 1)
})
