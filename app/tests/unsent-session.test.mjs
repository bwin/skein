// The unsent prompt of a saved session, and the files of its held prompts: after
// a reload both are there with names, sizes and previews. Only a file the user
// drops is deleted on the server.
import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { field } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import {
  NOTES, PICTURE, act, attach, chips, eventually, openApp, reload, send, serverSide, show, stored, trayIds,
  type,
} from './unsent-page.mjs'

const ui = useFixtureBrowser()
let server
// A root `before` here would run before the fixture is there; a test runs after.
beforeEach(() => {
  server ??= serverSide(ui.fixture)
})

const READY = [['shot.png', '70 B · PNG', 'blob'], ['notes.txt', '10 B · TXT', 'file']]
const rows = (page) => page.locator('.composer-queue-row .composer-queue-text').allTextContents()
const hoverRow = (page, index) => page.locator('.composer-queue-text').nth(index).hover()
const button = (page, name) => page.getByRole('button', { name })
const queueOf = (page, id) =>
  page.evaluate(async (key) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    return (useSessionsStore.getState().queues[key] ?? []).map((item) => [
      item.text, item.paused ? 'paused' : item.state, item.attachments ?? [],
    ])
  }, id)

async function open(t, index, options) {
  const { id } = ui.fixture.sessions[index]
  const page = await openApp(t, ui.browser, `${ui.fixture.url}?session=${id}`, options)
  await show(page, id)
  return { page, id }
}

/** Upload files and hold them as a prompt; returns their ids. */
async function hold(page, id, text, files) {
  const ids = await attach(page, files)
  await act(page, 'queuePaused', id, text, ids)
  await page.evaluate(async (scope) => {
    const { updateTray } = await import('/src/attachment-tray.ts')
    updateTray(scope, () => ({ items: [] }))
  }, id)
  return ids
}

/** Turn a held prompt into one that waits for the turn, or one that failed. */
const setState = (page, id, text, patch) =>
  page.evaluate(async ([key, wanted, change]) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    useSessionsStore.setState(({ queues }) => ({
      queues: {
        ...queues,
        [key]: queues[key].map((item) =>
          item.text === wanted ? { ...item, paused: undefined, ...change } : item),
      },
    }))
  }, [id, text, patch])

test('an opened session returns with its text, its files and its choices, and sends them', async (t) => {
  const { page, id } = await open(t, 1)
  const started = server.processes()
  await page.getByRole('combobox', { name: 'Model' }).hover()
  await page.locator('.composer-card option', { hasText: 'haiku' }).first().waitFor({ state: 'attached' })
  await page.getByRole('combobox', { name: 'Model' }).selectOption('haiku')
  await page.locator('.composer-card').getByRole('radio', { name: 'Low', exact: true }).click()
  await page.getByRole('combobox', { name: 'Permission mode' }).selectOption('acceptEdits')
  await type(page, 'of the session')
  const ids = await attach(page, [PICTURE, NOTES])
  await reload(page)
  assert.equal(await field(page).inputValue(), 'of the session')
  await eventually(page, () => chips(page), READY)
  assert.deepEqual(await trayIds(page), ids)
  assert.equal(server.processes(), started, 'a reload starts no process')

  // Another session and back, without a reload.
  await show(page, ui.fixture.sessions[5].id)
  assert.deepEqual([await field(page).inputValue(), await chips(page)], ['', []])
  await show(page, id)
  assert.equal(await field(page).inputValue(), 'of the session')
  await eventually(page, () => chips(page), READY)

  await send(page)
  await page.waitForFunction(() => document.querySelector('.composer-input').value === '')
  assert.deepEqual(page.bodies('/send'), [{
    text: 'of the session', attachments: ids, model: 'haiku', effort: 'low', permissionMode: 'acceptEdits', mcpConsent: null,
  }])
  assert.deepEqual(await stored(page, id), [null, null])
  await reload(page)
  assert.deepEqual([await field(page).inputValue(), await chips(page)], ['', []])
  assert.deepEqual(await server.has(ids), [true, true])
})

test('held prompts show their files after a reload, in the queue and in the transcript', async (t) => {
  const { page, id } = await open(t, 0)
  const bare = await hold(page, id, '', [PICTURE, NOTES])
  const named = await hold(page, id, 'with words', [{ ...NOTES, name: 'plan.txt' }])
  await hold(page, id, 'it failed', [{ ...NOTES, name: 'failed.txt' }])
  await setState(page, id, 'it failed', { state: 'failed', error: 'no' })
  const started = server.processes()
  await reload(page)
  await eventually(page, () => rows(page), ['it failed', 'shot.png, notes.txt', 'with words'])
  await page.locator('.composer-queue-files').nth(1).hover()
  await page.locator('[role="tooltip"]', {
    hasText: '2 attachments sent with this prompt: shot.png (70 B), notes.txt (10 B)',
  }).waitFor()
  const all = () => chips(page, '.transcript').then((list) => list.map(([name, meta]) => `${name} ${meta}`).sort())
  await eventually(page, all, ['failed.txt 10 B · TXT', 'notes.txt 10 B · TXT', 'plan.txt 10 B · TXT', 'shot.png 70 B · PNG'])
  assert.equal(server.processes(), started, 'a reload starts no process')

  // Cancelling a paused and a failed prompt deletes their files, and only those.
  await hoverRow(page, 2)
  await button(page, /^Cancel .*: with words$/).click()
  await eventually(page, () => server.has([...named, ...bare]), [false, true, true])
  const failed = (await queueOf(page, id))[0][2]
  await hoverRow(page, 0)
  await button(page, /^Cancel .*: it failed$/).click()
  await eventually(page, () => server.has([...failed, ...bare]), [false, true, true])

  // Resuming sends exactly those files, and keeps them.
  await setState(page, id, '', { paused: true })
  await hoverRow(page, 0)
  await button(page, /^Resume .*: shot\.png, notes\.txt$/).click()
  await eventually(page, async () => page.bodies('/send').map((body) => body.attachments), [bare])
  await eventually(page, () => queueOf(page, id), [])
  assert.deepEqual(await server.has(bare), [true, true])
})

test('editing a waiting prompt after a reload moves its files into the field', async (t) => {
  const { page, id } = await open(t, 2)
  const ids = await hold(page, id, 'to edit', [PICTURE, NOTES])
  await setState(page, id, 'to edit', {})
  await reload(page)
  await hoverRow(page, 0)
  await button(page, /^Edit queued .*: to edit$/).click()
  await eventually(page, () => chips(page), READY)
  assert.equal(await field(page).inputValue(), 'to edit')
  assert.deepEqual(await server.has(ids), [true, true])
  // They belong to the field now, and come back with it.
  await reload(page)
  await eventually(page, () => chips(page), READY)
  assert.deepEqual(await queueOf(page, id), [])
})

test('"Stop all · drop queue" deletes the files of the dropped prompts, pausing does not', async (t) => {
  const { page, id } = await open(t, 3)
  // A turn that stays open: the prompt waits, and "stop all" can be chosen.
  await type(page, '[stub:hold] long work')
  await send(page)
  await page.getByText('working', { exact: true }).first().waitFor()
  const ids = await hold(page, id, 'dropped', [NOTES])
  await setState(page, id, 'dropped', {})
  await hoverRow(page, 0)
  await button(page, /^Pause .*: dropped$/).click()
  await show(page, ui.fixture.sessions[5].id)
  await show(page, id)
  assert.deepEqual(await server.has(ids), [true])
  await page.getByRole('button', { name: /^Prompt options/ }).click()
  await page.getByRole('menuitem', { name: /stop all/ }).click()
  await eventually(page, () => server.has(ids), [false])
  assert.deepEqual(await queueOf(page, id), [])
})

test('a failed prompt without a clear answer keeps its files when it is cancelled', async (t) => {
  // Both refusals are this test's own: an aborted send and a 400.
  const allow = [/^Failed to load resource: net::ERR_FAILED /, /status of 400 .*\/send\)$/]
  const { page, id } = await open(t, 4, { allow })
  const lost = await hold(page, id, 'no answer', [NOTES])
  await page.route('**/send', (route) => route.abort(), { times: 1 })
  await hoverRow(page, 0)
  await button(page, /^Resume .*: no answer$/).click()
  await page.locator('.composer-queue-row.is-failed').waitFor()
  await reload(page)
  await hoverRow(page, 0)
  await button(page, /^Cancel .*: no answer$/).click()
  await eventually(page, () => queueOf(page, id), [])

  const refused = await hold(page, id, 'refused', [NOTES])
  await page.route('**/send', (route) => route.fulfill({ status: 400, json: { error: 'no' } }), { times: 1 })
  await hoverRow(page, 0)
  await button(page, /^Resume .*: refused$/).click()
  await page.locator('.composer-queue-row.is-failed').waitFor()
  await hoverRow(page, 0)
  await button(page, /^Cancel .*: refused$/).click()
  await eventually(page, () => server.has([...lost, ...refused]), [true, false])
})
