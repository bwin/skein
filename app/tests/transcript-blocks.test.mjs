// Transcript blocks on the real route, over the fixture server (stub CLI):
// tool rows with an image result, a long command and a denial, the clamp of a
// long user prompt, attachments, the compaction seam, and no native tooltip.
// The roll-up row of a nested agent is in the depth-2 mock scenario: no fixture
// session holds a subagent of a subagent.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openMock } from './helpers/gallery.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { frames } from './helpers/page-probes.mjs'
import { openCard } from './unsent-page.mjs'

const ui = useFixtureBrowser()

const sessionUrl = (index) => `${ui.fixture.url}?session=${ui.fixture.sessions[index].id}`
const TOOLS = 1
const SUBAGENTS = 2
const COMPACTION = 3
const ATTACHMENT = 4
const EMPTY = 5

const LONG_COMMAND =
  'npm test -- timer --reporter=verbose --coverage --coverage-reporter=text-summary --test-name-pattern="nextRun|midnight|schedule" --log-level=debug --output-file=artifacts/timer-report.json'
const IMAGE_PATH = 'docs/maps/bed-layout.png'
const DENY_REASON = 'Writes to src/ need a plan approved first.'

/** The picture of the attachment fixture, as the server answers it. */
async function fixturePicture() {
  const answer = await (await fetch(`${ui.fixture.url}api/sessions/${ui.fixture.sessions[ATTACHMENT].id}`)).json()
  // The loader moves a prompt's picture into `skein_attachments`.
  const files = answer.events.flatMap(({ event }) => event.skein_attachments ?? [])
  return files.find((file) => file.kind === 'image').inlineBase64
}

/**
 * One more turn for the `tools` session, as the CLI writes it: a Bash call whose
 * command the head cuts off, a Read whose result is a picture, and a Write the
 * permission check denied (`system/permission_denied`).
 */
function extraTurn(picture) {
  const base = { isSidechain: false, parent_tool_use_id: null }
  const at = (second) => `2026-11-22T09:02:${String(second).padStart(2, '0')}.000Z`
  const user = (n, content) => ({ ...base, type: 'user', uuid: `tc119-u${n}`, timestamp: at(n), message: { role: 'user', content } })
  const assistant = (n, content) => ({
    ...base,
    type: 'assistant',
    uuid: `tc119-a${n}`,
    timestamp: at(n),
    message: { id: `msg_tc119_${n}`, type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', content, stop_reason: 'tool_use' },
  })
  const call = (id, name, input) => ({ type: 'tool_use', id, name, input })
  const result = (id, content, isError = false) => [{ tool_use_id: id, type: 'tool_result', content, is_error: isError }]
  const events = [
    user(1, 'Run the long check, show me the bed map, then patch the timer.'),
    assistant(2, [{ type: 'text', text: 'Running the long check.' }, call('toolu_tc119_bash', 'Bash', { command: LONG_COMMAND })]),
    user(3, result('toolu_tc119_bash', 'PASS  test/timer.test.js')),
    assistant(4, [{ type: 'text', text: 'Here is the bed map.' }, call('toolu_tc119_read', 'Read', { file_path: IMAGE_PATH })]),
    user(5, result('toolu_tc119_read', [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: picture } }])),
    assistant(6, [{ type: 'text', text: 'Patching the timer.' }, call('toolu_tc119_write', 'Write', { file_path: 'src/timer.js' })]),
    { type: 'system', subtype: 'permission_denied', uuid: 'tc119-deny', timestamp: at(7), tool_use_id: 'toolu_tc119_write', tool_name: 'Write', decision_reason: DENY_REASON },
    user(8, result('toolu_tc119_write', 'Permission to use Write has been denied.', true)),
    { ...assistant(9, [{ type: 'text', text: 'The write was denied; nothing changed.' }]), stop_reason: 'end_turn' },
  ]
  return events.map((event, index) => ({ t: 100_000 + index * 1000, event }))
}

/** The `tools` session with the extra turn appended to the history the server answers. */
async function openToolsWithExtraTurn(t) {
  const extra = extraTurn(await fixturePicture())
  const id = ui.fixture.sessions[TOOLS].id
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: '.session-row' })
  await page.route(
    (url) => url.pathname === `/api/sessions/${id}`,
    async (route) => {
      const answer = await (await route.fetch()).json()
      await route.fulfill({ json: { ...answer, events: [...answer.events, ...extra] } })
    },
  )
  await page.goto(sessionUrl(TOOLS))
  await page.locator('.tool-row[data-mm-tool="Write"]').waitFor()
  return page
}

const rowOf = (page, name) => page.locator(`.tool-row[data-mm-tool="${name}"]`).filter({ has: page.locator('.tool-head') }).last()

test('a call the permission check denied shows the deny badge, and its tooltip gives the reason', async (t) => {
  const page = await openToolsWithExtraTurn(t)
  const denied = rowOf(page, 'Write')
  assert.equal(await denied.locator('.deny-badge').textContent(), 'denied')
  assert.equal(await page.locator('.deny-badge').count(), 1, 'only the denied call has a badge')
  await denied.locator('.deny-badge').hover()
  await page.locator('[role="tooltip"]', { hasText: DENY_REASON }).waitFor()
})

test('opening a call whose result is a picture shows the picture, its file name and its size', async (t) => {
  const page = await openToolsWithExtraTurn(t)
  const row = rowOf(page, 'Read')
  assert.equal(await row.locator('.tool-result-images').count(), 0, 'closed rows mount no result')
  await row.locator('.tool-head').click()
  const image = row.locator('.tool-result-image img')
  await image.waitFor()
  await page.waitForFunction((element) => element.complete && element.naturalWidth > 0, await image.elementHandle())
  assert.equal(await image.getAttribute('alt'), 'bed-layout.png')
  assert.equal(await row.locator('.tool-result-image-name').textContent(), 'bed-layout.png')
  assert.match(await row.locator('.tool-result-image-size').textContent(), /^\d+(\.\d+)? (B|KB|MB)$/)
  assert.equal(await row.locator('.result-count').textContent(), '1 image')
  assert.equal(await row.locator('.tool-result-body').count(), 0, 'a picture result says no "(no output)"')
})

test('opening a call whose command the head cuts off shows the whole command above the result', async (t) => {
  const page = await openToolsWithExtraTurn(t)
  const row = page.locator('.tool-row[data-mm-tool="Bash"]', { hasText: 'npm test -- timer --reporter' })
  assert.equal(await row.count(), 1)
  await row.locator('.tool-head').click()
  await row.locator('.tool-command').waitFor()
  assert.equal(await row.locator('.tool-command .result-word').textContent(), 'command')
  assert.equal(await row.locator('.tool-command-body').textContent(), LONG_COMMAND)
  assert.equal(await row.locator('.tool-result-body').textContent(), 'PASS  test/timer.test.js')
})

test('clicking the roll-up row of a nested agent opens that agent in the branch view', async (t) => {
  const page = await openMock(t, ui.browser, ui.fixture.url, 'depth-2')
  const nested = page.locator('.crew-card', { hasText: 'Trace the schema generator' })
  assert.equal(await nested.getAttribute('aria-pressed'), 'false')
  const rollup = page.locator('.rollup-row')
  assert.equal(await rollup.count(), 1)
  assert.match(await rollup.textContent(), /Trace the schema generator/)
  await rollup.click()
  await page.waitForFunction(
    () => document.querySelector('.crew-card[aria-pressed="true"]')?.textContent.includes('Trace the schema generator'),
  )
  const branch = page.locator('.session-view-pane.is-branch')
  await branch.waitFor()
  assert.match(await branch.getAttribute('aria-label'), /Trace the schema generator/)
  assert.match(await branch.locator('.entry-list').first().textContent(), /Trace src\/config\/schema\.ts/)
})

const LONG_PROMPT = [
  'Please check the schedule module.',
  'First, list each zone and its hour.',
  'Second, show how a missed run is found.',
  'Third, name the files a new zone touches.',
  'Fourth, say which tests cover the timer.',
  'Fifth, suggest one test that is missing.',
  'Sixth, keep the answer short.',
  'Seventh, end with a one-line summary.',
].join('\n')

test('a long prompt in the transcript is clamped, and its toggle opens and closes it', async (t) => {
  const page = await openPage(t, ui.browser, sessionUrl(EMPTY), { ready: '.composer-card' })
  await openCard(page)
  await page.locator('.composer-input').fill(LONG_PROMPT)
  await page.keyboard.press('Control+Enter')
  // The stub's answer echoes the prompt's start: the turn is over.
  await page.locator('.text-entry:not(.text-user)', { hasText: 'Please check the schedule module.' }).waitFor()
  const message = page.locator('.text-user', { hasText: 'Please check the schedule module.' })
  const body = message.locator('.text-body')
  const toggle = message.locator('.text-user-toggle')
  await toggle.waitFor()
  assert.equal(await toggle.textContent(), 'expand')
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await toggle.getAttribute('aria-controls'), await body.getAttribute('id'))
  assert.match(await body.getAttribute('class'), /\bis-clamped\b/)
  assert.equal(await message.locator('.text-clamp-ellipsis').count(), 1)
  const clamped = (await body.boundingBox()).height

  await toggle.click()
  await page.waitForFunction((element) => element.getAttribute('aria-expanded') === 'true', await toggle.elementHandle())
  await frames(page)
  assert.equal(await toggle.textContent(), 'collapse')
  assert.doesNotMatch(await body.getAttribute('class'), /\bis-clamped\b/)
  assert.equal(await message.locator('.text-clamp-ellipsis').count(), 0)
  const open = (await body.boundingBox()).height
  assert.ok(open > clamped + 40, `open ${open} is taller than clamped ${clamped}`)
  assert.match(await body.textContent(), /Seventh, end with a one-line summary\./)

  await toggle.click()
  await page.waitForFunction((element) => element.getAttribute('aria-expanded') === 'false', await toggle.elementHandle())
  await frames(page)
  assert.match(await body.getAttribute('class'), /\bis-clamped\b/)
  assert.equal(Math.round((await body.boundingBox()).height), Math.round(clamped))
})

test('a prompt with a picture and a file shows both as attachments under its text', async (t) => {
  const page = await openPage(t, ui.browser, sessionUrl(ATTACHMENT), { ready: '.transcript-attachments' })
  const message = page.locator('.text-user', { hasText: 'Here is the sketch of the new bed layout' })
  const list = message.locator('.transcript-attachments')
  assert.equal(await list.count(), 1)
  assert.equal(await page.locator('.transcript-attachments').count(), 1, 'only the prompt that carried them')
  const picture = list.locator('.attachment-chip.is-image')
  const thumb = picture.locator('.attachment-thumb img, img.attachment-thumb').first()
  await page.waitForFunction((element) => element.complete && element.naturalWidth > 0, await thumb.elementHandle())
  const file = list.locator('.attachment-chip.is-document')
  assert.equal(await file.locator('.attachment-name').textContent(), 'bed-notes.txt')
  // The attachment note is shown as the chip, not as prompt text.
  assert.doesNotMatch(await message.locator('.text-body').textContent(), /Attached file/)
  const text = await message.locator('.text-body').boundingBox()
  const chips = await list.boundingBox()
  assert.ok(chips.y >= text.y + text.height - 1, 'the attachments sit under the prompt text')
})

test('the compaction boundary is a done seam between the turns, with the numbers of its event', async (t) => {
  const page = await openPage(t, ui.browser, sessionUrl(COMPACTION), { ready: '.compaction-seam' })
  const seam = page.locator('.compaction-seam')
  assert.equal(await seam.count(), 1)
  assert.equal(await seam.getAttribute('data-compaction-seam'), 'done')
  assert.equal(await seam.getAttribute('data-compaction-trigger'), 'auto')
  assert.equal(await seam.getAttribute('aria-label'), 'Context compaction: Context compacted')
  assert.equal(await seam.locator('.compaction-seam-title').textContent(), 'Context compacted')
  assert.equal(await seam.locator('.compaction-seam-trigger').textContent(), 'auto')
  assert.equal(
    (await seam.locator('.compaction-seam-meta').textContent()).replace(/\s+/g, ' ').trim(),
    '188k in · 9.7k out · 179k dropped · 94.9% · 41.2s',
  )
  // In document order: the third turn's prompt, the seam, then the summary prompt.
  const order = await page.evaluate(() =>
    [...document.querySelectorAll('.text-user, .compaction-seam')].map((element) =>
      element.matches('.compaction-seam') ? 'seam' : element.textContent.slice(0, 20),
    ),
  )
  const at = order.indexOf('seam')
  assert.match(order[at - 1], /^Good\. Now add a note/)
  assert.match(order[at + 1], /^This session is bein/)
})

test('no element on the draft, on any fixture session or with a subagent selected has a title attribute', async (t) => {
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: '.composer-input' })
  await page.locator('.session-row').first().waitFor()
  const checked = []
  const check = async (label) => {
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('[title]')].map((e) => e.outerHTML.slice(0, 120))), [], label)
    checked.push(label)
  }
  await check('/')
  for (const [index, session] of ui.fixture.sessions.entries()) {
    await page.goto(sessionUrl(index))
    await page.locator('.transcript').first().waitFor()
    await page.locator('.composer-card').waitFor()
    if (session.label !== 'empty') await page.locator('.text-user').first().waitFor()
    await check(session.label)
  }
  await page.goto(sessionUrl(SUBAGENTS))
  await page.locator('.crew-card', { hasText: 'Audit irrigation docs' }).click()
  await page.locator('.session-view-pane.is-branch .text-user').waitFor()
  await check('subagents with a branch selected')
  assert.equal(checked.length, ui.fixture.sessions.length + 2)
})
