// The project MCP consent sheet on a real first send, against the fixture
// server and the stub CLI. The folder `harbor` (ui.fixture.mcpProject) has an
// .mcp.json with two inert servers and no session; `lantern` has one server
// and holds session sessions[6]. Every test opens its own browser context, so
// an approval one test stores is not seen by the next.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { sessionStarts } from './helpers/page-probes.mjs'
import { openCard, send, type } from './unsent-page.mjs'

const ui = useFixtureBrowser()

const STORE_KEY = 'skein.mcpConsent.v1'
const sheet = (page) => page.locator('.mcp-consent')
const button = (page, name) => page.locator('.mcp-consent-foot button', { hasText: name })
const storedConsent = (page) => page.evaluate((key) => localStorage.getItem(key), STORE_KEY)
const sessionId = (page) => page.evaluate(() => new URLSearchParams(location.search).get('session'))

/** A draft in the consent folder with a message sent: the gate decides now. */
async function sendDraft(page, text) {
  await openCard(page)
  await page.locator('.draft-cwd-field input').fill(ui.fixture.mcpProject.cwd)
  await type(page, text)
  await send(page)
}

/** Wait for the stub's answer to `text`, then return the new session's starts. */
async function startsAfterReply(page, text) {
  await page.waitForFunction(
    (said) => document.querySelector('.transcript')?.textContent.includes(`You said: ${said}`),
    text,
  )
  const id = await sessionId(page)
  assert.ok(id, 'the draft became a session')
  return sessionStarts(ui.fixture, id)
}

/** The MCP arguments of one start; a config file in the fixture's temp folder reads `<file>`. */
const mcpArgs = (args) =>
  args.flatMap((arg, at) => {
    if (arg === '--strict-mcp-config') return [arg]
    if (arg === '--mcp-config') return [arg, args[at + 1]?.startsWith(ui.fixture.tempDir) ? '<file>' : args[at + 1]]
    return []
  })

async function approveAll(page) {
  await page.locator('.mcp-consent-tools button', { hasText: 'select all' }).click()
  await page.locator('.mcp-consent-foot-count', { hasText: '2 of 2 approved' }).waitFor()
  await button(page, 'start with 2 approved').click()
}

test('a first send in a folder with an .mcp.json opens the sheet; a press on the scrim keeps it; cancel starts nothing', async (t) => {
  const page = await openPage(t, ui.browser, ui.fixture.url, { calls: true })
  const before = sessionStarts(ui.fixture).length
  await sendDraft(page, 'consent cancel')
  await sheet(page).waitFor()
  assert.equal(await page.locator('#mcp-consent-title').textContent(), 'This project defines 2 MCP servers.')
  assert.deepEqual(await page.locator('.mcp-consent-name').allTextContents(), ui.fixture.mcpProject.servers)
  assert.equal(await page.locator('.mcp-consent-foot-count').textContent(), '0 of 2 approved')
  assert.deepEqual(
    await page.locator('.mcp-consent button').allTextContents(),
    ['select all', 'clear', 'cancel', 'start without project servers', 'start with 0 approved'],
  )
  assert.match(await page.locator('.mcp-consent-eyebrow').textContent(), /before the session starts$/)

  // A press on the scrim, outside the sheet.
  const box = await sheet(page).boundingBox()
  const point = { x: Math.max(2, box.x / 2), y: Math.max(2, box.y / 2) }
  assert.equal(
    await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.classList.contains('mcp-consent-scrim'), point),
    true,
    'the press lands on the scrim',
  )
  await page.mouse.click(point.x, point.y)
  // The same sheet still takes a choice, so it was not dismissed and remounted.
  await page.locator('.mcp-consent-check').first().check()
  await page.locator('.mcp-consent-foot-count', { hasText: '1 of 2 approved' }).waitFor()
  assert.equal(await sheet(page).count(), 1)

  await button(page, 'cancel').click()
  await sheet(page).waitFor({ state: 'detached' })
  assert.equal(await sessionId(page), null, 'the draft stays on /')
  assert.equal(await page.locator('.draft-cwd-field input').inputValue(), ui.fixture.mcpProject.cwd)
  assert.equal(sessionStarts(ui.fixture).length, before, 'no Claude process started')
  assert.deepEqual(page.calls.named(/^POST /), [], 'no create or send was posted')
  assert.equal(await storedConsent(page), null)
})

test('"start without project servers" starts with --strict-mcp-config only and stores nothing', async (t) => {
  const page = await openPage(t, ui.browser, ui.fixture.url)
  await sendDraft(page, 'consent without')
  await sheet(page).waitFor()
  await button(page, 'start without project servers').click()
  await sheet(page).waitFor({ state: 'detached' })
  const starts = await startsAfterReply(page, 'consent without')
  assert.deepEqual(starts.map(mcpArgs), [['--strict-mcp-config']])
  assert.equal(await storedConsent(page), null, 'start without is not stored')
})

test('approving both servers starts with --mcp-config and stores the approval; a new draft in the folder reuses it', async (t) => {
  const page = await openPage(t, ui.browser, ui.fixture.url)
  await sendDraft(page, 'consent approve')
  await sheet(page).waitFor()
  await approveAll(page)
  await sheet(page).waitFor({ state: 'detached' })
  const starts = await startsAfterReply(page, 'consent approve')
  assert.deepEqual(starts.map(mcpArgs), [['--strict-mcp-config', '--mcp-config', '<file>']])

  const raw = await storedConsent(page)
  assert.ok(raw, 'the approval is stored')
  const stored = Object.values(JSON.parse(raw))
  assert.equal(stored.length, 1, 'one project is stored')
  assert.match(stored[0].hash, /\S/)
  assert.deepEqual([...stored[0].servers].sort(), ['fixture-files', 'fixture-search'])

  // A new draft in the same folder: the answer arriving proves no sheet held the send.
  await page.goto(ui.fixture.url)
  await sendDraft(page, 'consent reused')
  const again = await startsAfterReply(page, 'consent reused')
  assert.deepEqual(again.map(mcpArgs), [['--strict-mcp-config', '--mcp-config', '<file>']])
  assert.equal(await sheet(page).count(), 0)
})

test('after the .mcp.json changed, the next draft in the folder asks again', async (t) => {
  const { mcpFile } = ui.fixture.mcpProject
  const original = fs.readFileSync(mcpFile, 'utf8')
  // Put the file back, so the folder is as the fixture made it for any later test.
  t.after(() => fs.writeFileSync(mcpFile, original))
  const page = await openPage(t, ui.browser, ui.fixture.url)
  await sendDraft(page, 'consent before change')
  await sheet(page).waitFor()
  await approveAll(page)
  await startsAfterReply(page, 'consent before change')
  const before = JSON.parse(await storedConsent(page))

  // Same server names, other content: a new version of the file.
  const changed = JSON.parse(original)
  changed.mcpServers['fixture-files'].args = ['-e', 'process.exit(1)']
  fs.writeFileSync(mcpFile, JSON.stringify(changed, null, 2))

  await page.goto(ui.fixture.url)
  await sendDraft(page, 'consent after change')
  await sheet(page).waitFor()
  assert.equal(await page.locator('.mcp-consent-foot-count').textContent(), '0 of 2 approved')
  assert.deepEqual(JSON.parse(await storedConsent(page)), before, 'the old approval is still the stored one')
  await button(page, 'cancel').click()
  await sheet(page).waitFor({ state: 'detached' })
})

test('the first send into a session in a folder with an .mcp.json asks before it resumes', async (t) => {
  const { id } = ui.fixture.sessions[6]
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${id}`)
  await type(page, 'consent resume')
  await send(page)
  await sheet(page).waitFor()
  assert.equal(await page.locator('#mcp-consent-title').textContent(), 'This project defines 1 MCP server.')
  assert.match(await page.locator('.mcp-consent-eyebrow').textContent(), /before the session resumes$/)
  assert.deepEqual(
    await page.locator('.mcp-consent-foot button').allTextContents(),
    ['cancel', 'resume without project servers', 'resume with 0 approved'],
  )
  await button(page, 'resume without project servers').click()
  await sheet(page).waitFor({ state: 'detached' })
  const starts = await startsAfterReply(page, 'consent resume')
  assert.deepEqual(starts.map(mcpArgs), [['--strict-mcp-config']])
  assert.ok(starts[0].includes('--resume'), 'the session is resumed')
})
