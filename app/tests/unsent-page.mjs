// The real app with unsent prompts and their files, for unsent-*.test.mjs. The
// fixture server keeps the uploads in its own temporary folder.
import assert from 'node:assert/strict'
import path from 'node:path'
import { card, field, waitForState } from './composer-page.mjs'
import { frames, sessionStarts } from './helpers/page-probes.mjs'
import { openPage } from './helpers/page-watch.mjs'

/** A real picture, so the preview can be drawn. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)
export const PICTURE = { name: 'shot.png', mimeType: 'image/png', buffer: PIXEL }
export const NOTES = { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('some notes') }
export const DRAFT = '__new__'

/**
 * The app on `url`, opened and watched by `openPage`, with every request to the
 * session API that is not a read: `page.bodies(suffix)`, `page.named(pattern)`
 * and `page.forget()` (helpers/api-calls.mjs). `allow`: console messages the
 * test causes itself, as for `openPage`.
 */
export async function openApp(t, browser, url, { width = 1440, height = 900, allow } = {}) {
  const page = await openPage(t, browser, url, { width, height, calls: true, allow })
  await card(page).waitFor()
  const { bodies, named, forget } = page.calls
  return Object.assign(page, { bodies, named, forget })
}

/** Reload and open the card, as the user would to see what is there. */
export async function reload(page) {
  await page.reload()
  await card(page).waitFor()
  await openCard(page)
}

export async function openCard(page) {
  if ((await card(page).getAttribute('data-composer-state')) === 'compact') {
    await page.locator('.composer-mini').click()
  }
  await waitForState(page, 'expanded')
}

export const act = (page, name, ...args) =>
  page.evaluate(async ([action, list]) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    return useSessionsStore.getState()[action](...list)
  }, [name, args])

/** The list of models is read when the group is first used: hover it until it is there. */
export async function readModels(page) {
  const model = page.getByRole('combobox', { name: 'Model' })
  await model.hover()
  await model.locator('option', { hasText: 'haiku' }).first().waitFor({ state: 'attached' })
}

/** The row of a saved session in the session list, found by its title. */
export async function sessionRow(page, id) {
  const title = await page.evaluate(async (key) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    return useSessionsStore.getState().sessions.find((session) => session.id === key)?.title
  }, id)
  assert.ok(title, `session ${id} is in the list`)
  const name = page.locator('.session-row-title').getByText(title, { exact: true })
  return page.locator('.session-row:not(.is-draft)').filter({ has: name })
}

/** Choose a saved session by a click on its row in the session list. */
export async function choose(page, id) {
  await (await sessionRow(page, id)).click()
  await page.waitForFunction((key) => location.search.includes(key), id)
}

/** Show a saved session by a click in the list, with the card open. */
export async function show(page, id) {
  await choose(page, id)
  await openCard(page)
}

/** Attach files and return their ids on the server, in the order of the tray. */
export async function attach(page, files) {
  const before = await page.locator('.composer-card .attachment-chip').count()
  await page.locator('.composer-card input[type="file"]').setInputFiles(files)
  await page.waitForFunction(
    (count) => document.querySelectorAll('.composer-card .attachment-chip.is-ready').length === count,
    before + files.length,
  )
  return trayIds(page)
}

export const trayIds = (page) =>
  page.evaluate(async () => {
    const { useAttachmentTrays } = await import('/src/attachment-tray.ts')
    const id = new URLSearchParams(location.search).get('session') ?? '__new__'
    return (useAttachmentTrays.getState().trays[id]?.items ?? []).map((item) => item.remoteId ?? null)
  })

/** Name, second line and kind of picture of every chip in the card. */
export const chips = (page, where = '.composer-card') =>
  page.locator(`${where} .attachment-chip`).evaluateAll((all) =>
    all.map((chip) => [
      chip.querySelector('.attachment-name').textContent,
      chip.querySelector('.attachment-meta').textContent,
      chip.querySelector('img')?.dataset.previewKind ?? chip.querySelector('.attachment-mark').textContent,
    ]),
  )

/**
 * Wait until `read` gives this value, and say what it gave otherwise. `read`
 * may ask the server, so it is read again after every two frames of the page.
 */
export async function eventually(page, read, wanted) {
  const deadline = Date.now() + 10_000
  let last = await read()
  while (Date.now() < deadline && JSON.stringify(last) !== JSON.stringify(wanted)) {
    await frames(page)
    last = await read()
  }
  assert.deepEqual(last, wanted)
}

/** What is stored for a scope: the text and the record. */
export const stored = (page, scope) =>
  page.evaluate(
    (id) => [
      localStorage.getItem(`skein.draft.v1.${id}`),
      JSON.parse(localStorage.getItem(`skein.unsent.v1.${id}`)),
    ],
    scope,
  )

export const send = (page) => page.locator('.composer-card .split-button-main').click()
export const type = async (page, text) => {
  await openCard(page)
  await field(page).fill(text)
}

export function serverSide(fixture) {
  const url = (name) => new URL(`api/sessions/attachments${name}`, fixture.url)
  return {
    /** Which of these ids the server still has. */
    async has(ids) {
      const response = await fetch(url('/lookup'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      })
      const { attachments } = await response.json()
      return ids.map((id) => attachments.some((file) => file.id === id))
    },
    remove: (id) => fetch(url(`/${id}`), { method: 'DELETE' }),
    /** Claude processes started so far. */
    processes: () => sessionStarts(fixture).length,
    folder: path.join(fixture.tempDir, 'attachments'),
  }
}
