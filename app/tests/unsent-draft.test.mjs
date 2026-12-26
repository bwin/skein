// The draft of a new session and its files: they survive a reload and a visit to
// another session, and nothing of them is left once they are sent or discarded.
import test, { after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { field } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { frames } from './helpers/page-probes.mjs'
import { watchPage } from './helpers/page-watch.mjs'
import { startProxy } from './offline-page.mjs'
import {
  DRAFT, NOTES, PICTURE, attach, chips, choose, eventually, openApp, openCard, readModels, reload, send,
  serverSide, show, stored, trayIds, type,
} from './unsent-page.mjs'

const UUID = /[0-9a-f-]{36}/
const READY = [['shot.png', '70 B · PNG', 'blob'], ['notes.txt', '10 B · TXT', 'file']]

const ui = useFixtureBrowser()
let proxy
let server

// A root `before` here would run before the fixture is there; a test runs after.
beforeEach(async () => {
  proxy ??= await startProxy(ui.fixture.url)
  server ??= serverSide(ui.fixture)
})
after(() => proxy?.close())
/** A request this test refuses or leaves unanswered logs its failure. */
const REFUSED = [/^Failed to load resource: net::ERR_(FAILED|EMPTY_RESPONSE|INCOMPLETE_CHUNKED_ENCODING) /]

const folder = (page) => page.locator('.draft-cwd-field input')
const model = (page) => page.getByRole('combobox', { name: 'Model' })
const mode = (page) => page.getByRole('combobox', { name: 'Permission mode' })
const effort = (page, name) => page.locator('.composer-card').getByRole('radio', { name, exact: true })
const warning = (page) => page.locator('.session-settings [role="status"]')
/** A folder that exists, is not the default one and has no MCP servers. */
const elsewhere = () => path.join(ui.fixture.tempDir, 'fixture', 'workspaces')

/** Change every field of the draft by hand and attach an image and a text file. */
async function fillDraft(page, text = 'of the draft') {
  await openCard(page)
  await folder(page).fill(elsewhere())
  await readModels(page)
  await model(page).selectOption('haiku')
  await effort(page, 'Low').click()
  await mode(page).selectOption('bypassPermissions')
  await type(page, text)
  return attach(page, [PICTURE, NOTES])
}

async function expectDraft(page, text = 'of the draft') {
  await folder(page).waitFor()
  await openCard(page)
  assert.equal(await folder(page).inputValue(), elsewhere())
  assert.equal(await field(page).inputValue(), text)
  await readModels(page)
  assert.equal(await model(page).inputValue(), 'haiku')
  assert.equal(await effort(page, 'Low').getAttribute('aria-checked'), 'true')
  assert.equal(await mode(page).inputValue(), 'bypassPermissions')
  assert.match(await warning(page).innerText(), /every tool enabled/)
  await eventually(page, () => chips(page), READY)
}

test('the uploads of these tests are in the temporary folder of the server', async (t) => {
  const page = await openApp(t, ui.browser, ui.fixture.url)
  const [id] = await attach(page, [NOTES])
  const names = fs.readdirSync(server.folder, { recursive: true }).join('\n')
  assert.match(names, new RegExp(id))
})

test('a draft with every field changed survives a reload and is sent as it was', async (t) => {
  const page = await openApp(t, ui.browser, ui.fixture.url)
  const ids = await fillDraft(page)
  const started = server.processes()
  page.forget()
  await reload(page)
  await expectDraft(page)
  assert.deepEqual(await trayIds(page), ids)
  assert.equal(server.processes(), started, 'a reload starts no process')
  assert.deepEqual(page.named(/^(?!POST \/attachments\/lookup)/), [], 'it only asks for the descriptions')

  const same = await page.evaluateHandle(() =>
    ['.shell-main .session-view', '.composer-card', '.composer-input', '.session-settings'].map((selector) => [
      selector, document.querySelector(selector),
    ]),
  )
  await send(page)
  await page.waitForFunction(() => document.querySelector('.draft-cwd-bar') === null)
  assert.deepEqual(
    await same.evaluate((list) => list.filter(([selector, node]) => document.querySelector(selector) !== node).map(([s]) => s)),
    [],
    'the same elements',
  )
  const { mcpConsent, ...created } = page.bodies('POST ')[0]
  assert.equal(mcpConsent, null)
  assert.deepEqual(created, {
    cwd: elsewhere(), model: 'haiku', effort: 'low', permissionMode: 'bypassPermissions',
  })
  assert.deepEqual(page.bodies('/send'), [{ text: 'of the draft', attachments: ids }])

  // Nothing is left, here, after a reload or in the next draft.
  const id = new URL(page.url()).searchParams.get('session')
  assert.match(id, UUID)
  const nothing = [null, null]
  assert.deepEqual([await stored(page, DRAFT), await stored(page, id)], [nothing, nothing])
  await reload(page)
  assert.equal(await field(page).inputValue(), '')
  assert.deepEqual(await chips(page), [])
  await page.locator('.session-new-btn').click()
  await folder(page).waitFor()
  assert.equal(await field(page).inputValue(), '')
  assert.deepEqual(await chips(page), [])
  assert.equal(await mode(page).inputValue(), 'acceptEdits')
  assert.deepEqual(await server.has(ids), [true, true], 'sent files stay')
})

test('the last word typed is there after a reload', async (t) => {
  const page = await openApp(t, ui.browser, ui.fixture.url)
  await type(page, 'typed')
  await field(page).pressSequentially(' just now')
  await reload(page)
  assert.equal(await field(page).inputValue(), 'typed just now')
})

test('an untouched field follows the settings after a reload, an emptied folder stays empty', async (t) => {
  const page = await openApp(t, ui.browser, ui.fixture.url)
  await openCard(page)
  await effort(page, 'High').click()
  await page.waitForFunction(() => document.querySelector('.draft-cwd-field input').value !== '')
  assert.deepEqual((await stored(page, DRAFT))[1], { start: { effort: 'high' } })
  const set = (patch) =>
    page.evaluate(async (next) => {
      const { useSessionsStore } = await import('/src/sessions.ts')
      const { settings, updateSettings } = useSessionsStore.getState()
      updateSettings({ ...settings, ...next })
    }, patch)
  await set({ defaultPermissionMode: 'default', defaultEffort: 'max', defaultCwd: elsewhere() })
  const expectValues = async () => {
    await eventually(page, () => folder(page).inputValue(), elsewhere())
    assert.equal(await mode(page).inputValue(), 'default')
    assert.equal(await effort(page, 'High').getAttribute('aria-checked'), 'true')
  }
  await expectValues()
  await reload(page)
  await expectValues()

  await folder(page).fill('')
  await reload(page)
  await page.waitForLoadState('networkidle')
  assert.equal(await folder(page).inputValue(), '')
})

test('leaving is not discarding: "New" brings the whole draft back', async (t) => {
  const page = await openApp(t, ui.browser, ui.fixture.url)
  const ids = await fillDraft(page)
  // One more file is still on its way while another session is shown.
  let release
  const gate = new Promise((resolve) => { release = resolve })
  await page.route('**/api/sessions/attachments', async (route) => { await gate; await route.continue() })
  await page.locator('.composer-card input[type="file"]').setInputFiles({ ...NOTES, name: 'slow.txt' })
  await page.locator('.composer-card .is-uploading').waitFor()
  await show(page, ui.fixture.sessions[0].id)
  assert.equal(await field(page).inputValue(), '')
  assert.deepEqual(await chips(page), [])
  release()
  await page.waitForResponse((response) => response.url().endsWith('/attachments'))
  await page.locator('.session-new-btn').click()
  await folder(page).waitFor()
  await openCard(page)
  await eventually(page, () => chips(page), [...READY, ['slow.txt', '10 B · TXT', 'file']])
  const now = await trayIds(page)
  assert.deepEqual(now.slice(0, 2), ids)
  await page.getByRole('button', { name: 'Remove attachment slow.txt' }).click()
  await expectDraft(page)
  assert.deepEqual(await server.has(ids), [true, true])
  await eventually(page, () => server.has([now[2]]), [false])
})

test('a reload on another session leaves the draft where it is', async (t) => {
  const page = await openApp(t, ui.browser, ui.fixture.url)
  await fillDraft(page)
  await show(page, ui.fixture.sessions[0].id)
  await reload(page)
  assert.equal(await folder(page).count(), 0)
  assert.equal(await field(page).inputValue(), '')
  await page.locator('.session-new-btn').click()
  await expectDraft(page)
})

test('a refused first prompt keeps everything; a retry after a reload makes no second session', async (t) => {
  // The refused send is this test's own.
  const page = await openApp(t, ui.browser, ui.fixture.url, { allow: [/status of 400 .*\/send\)$/] })
  const ids = await fillDraft(page, 'again')
  await page.route('**/send', (route) => route.fulfill({ status: 400, json: { error: 'not now' } }), { times: 1 })
  await send(page)
  await page.locator('.composer-inline-error').waitFor()
  assert.equal(page.bodies('POST ').length, 1)
  await reload(page)
  await expectDraft(page, 'again')
  await send(page)
  await page.waitForFunction(() => document.querySelector('.draft-cwd-bar') === null)
  assert.equal(page.bodies('POST ').length, 1, 'one session')
  assert.deepEqual(page.bodies('/send').map((body) => body.attachments), [ids, ids])
  assert.deepEqual(await stored(page, DRAFT), [null, null])
})

test('discarding deletes the files and leaves nothing for the next draft', async (t) => {
  const page = await openApp(t, ui.browser, ui.fixture.url)
  const ids = await fillDraft(page)
  await page.locator('.draft-discard').click()
  await eventually(page, () => server.has(ids), [false, false])
  assert.deepEqual(await stored(page, DRAFT), [null, null])
  await reload(page)
  assert.equal(await field(page).inputValue(), '')
  assert.deepEqual(await chips(page), [])
  assert.notEqual(await folder(page).inputValue(), elsewhere())
})

test('an interrupted upload and a file that is gone say so, block the send and can be removed', async (t) => {
  // The picture this test deleted on the server has no preview any more.
  const page = await openApp(t, ui.browser, ui.fixture.url, { allow: [/status of 404 .*\/image\)$/] })
  await type(page, 'with files')
  const ids = await attach(page, [PICTURE, NOTES])
  await page.route('**/api/sessions/attachments', () => {})
  await page.locator('.composer-card input[type="file"]').setInputFiles({ ...NOTES, name: 'cut.txt' })
  await page.locator('.composer-card .is-uploading').waitFor()
  await server.remove(ids[0])
  const box = () => page.locator('.composer-attachments').evaluate((node) => node.getBoundingClientRect().height)
  const height = await box()

  let answer
  const gate = new Promise((resolve) => { answer = resolve })
  await page.route('**/attachments/lookup', async (route) => { await gate; await route.continue() })
  await reload(page)
  assert.equal(await box(), height, 'while the descriptions load')
  answer()
  await eventually(page, () => chips(page), [
    ['shot.png', 'no longer on the server', 'img'],
    ['notes.txt', '10 B · TXT', 'file'],
    ['cut.txt', 'upload interrupted by the reload, attach it again', 'file'],
  ])
  assert.equal(await box(), height, 'when they are there')
  const main = page.locator('.composer-card .split-button-main')
  assert.equal(await main.isDisabled(), true)
  await page.getByRole('button', { name: 'Remove attachment shot.png' }).click()
  assert.equal(await main.isDisabled(), true)
  await page.getByRole('button', { name: 'Remove attachment cut.txt' }).click()
  assert.equal(await main.isDisabled(), false)
  await reload(page)
  await eventually(page, () => chips(page), [['notes.txt', '10 B · TXT', 'file']])
})

test('a file that went while the page was open is called missing after the refusal', async (t) => {
  // The server refuses the send that names the file this test deleted.
  const page = await openApp(t, ui.browser, ui.fixture.url, { allow: [/status of 400 .*\/send\)$/] })
  await type(page, 'too late')
  const ids = await attach(page, [NOTES])
  await server.remove(ids[0])
  await send(page)
  await eventually(page, () => chips(page), [['notes.txt', 'no longer on the server', 'file']])
  assert.equal(await field(page).inputValue(), 'too late')
})

test('without a server nothing is called missing; the files are there when it is back', async (t) => {
  const page = await openApp(t, ui.browser, proxy.url, { allow: REFUSED })
  await page.routeWebSocket(/.*/, () => {})
  await type(page, 'offline')
  const ids = await attach(page, [PICTURE, NOTES])
  await page.route('**/attachments/**', (route) => route.abort())
  const refused = page.waitForEvent('requestfailed', (request) => request.url().includes('/attachments/lookup'))
  await reload(page)
  await refused
  await frames(page)
  const offline = [['shot.png', '70 B · PNG', 'img'], ['notes.txt', '10 B · TXT', 'file']]
  assert.deepEqual(await chips(page), offline)
  proxy.cut()
  await page.locator('.connection-pill', { hasText: 'unavailable' }).waitFor()
  assert.deepEqual(await chips(page), offline)
  await server.remove(ids[1])
  await page.unroute('**/attachments/**')
  proxy.mend()
  await eventually(page, () => chips(page), [READY[0], ['notes.txt', 'no longer on the server', 'file']])
})

test('previews are fetched only for what is shown, and revoked when nobody shows them', async (t) => {
  const page = await openApp(t, ui.browser, ui.fixture.url)
  await openCard(page)
  await attach(page, [PICTURE])
  await page.addInitScript(() => {
    window.urls = []
    const { createObjectURL, revokeObjectURL } = URL
    URL.createObjectURL = (blob) => {
      const url = createObjectURL.call(URL, blob)
      window.urls.push(url)
      return url
    }
    URL.revokeObjectURL = (url) => {
      window.urls = window.urls.filter((entry) => entry !== url)
      revokeObjectURL.call(URL, url)
    }
  })
  const images = []
  page.on('request', (request) => {
    if (request.url().endsWith('/image')) images.push(request.url())
  })
  await show(page, ui.fixture.sessions[0].id)
  await reload(page)
  await page.waitForLoadState('networkidle')
  assert.deepEqual(images, [], 'the draft is not shown')
  await page.locator('.session-new-btn').click()
  await eventually(page, () => chips(page), [READY[0]])
  assert.equal(images.length, 1)
  const urls = () => page.evaluate(() => window.urls.length)
  assert.equal(await urls(), 1)
  await choose(page, ui.fixture.sessions[0].id)
  await eventually(page, urls, 0)
})

test('two tabs: removing a file here keeps one that another tab still names', async (t) => {
  const page = await openApp(t, ui.browser, ui.fixture.url)
  await type(page, 'shared')
  const ids = await attach(page, [PICTURE, NOTES])
  const other = await page.context().newPage()
  watchPage(t, other)
  await other.goto(`${ui.fixture.url}?session=${ui.fixture.sessions[5].id}`)
  await other.locator('.composer-card').waitFor()
  await other.evaluate(
    async ([id, file]) => {
      const { useSessionsStore } = await import('/src/sessions.ts')
      useSessionsStore.getState().queuePaused(id, 'held in the other tab', [file])
    },
    [ui.fixture.sessions[5].id, ids[0]],
  )
  for (const name of ['shot.png', 'notes.txt']) {
    await page.getByRole('button', { name: `Remove attachment ${name}` }).click()
  }
  await eventually(page, () => server.has([ids[1]]), [false])
  assert.deepEqual(await server.has([ids[0]]), [true])
})
