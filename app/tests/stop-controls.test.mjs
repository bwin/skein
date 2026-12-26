// The stop controls on the real `?session=` route, by real clicks: "stop turn"
// from the send menu, and the header's stop button of one subagent. The turn is
// held open by the stub CLI (`[stub:hold]`). A running subagent is something
// the stub cannot produce: the test answers the session read itself and leaves
// out the end of one subagent, so the app sees it still running.
import test from 'node:test'
import assert from 'node:assert/strict'
import { field } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { openCard } from './unsent-page.mjs'

const ui = useFixtureBrowser()

/** In the `subagents` fixture: "Audit irrigation docs" and "Review config loader". */
const TASK = 'a1b2c3d4e5f60001'
const AUDIT = 'Audit irrigation docs'
const banner = (page, extra = '') => page.locator(`.session-head-wrap .crew-stop-banner${extra}`)
const trigger = (page) => page.locator('.header-agent-trigger')

/**
 * Open the `subagents` session with its first subagent still running: the read
 * of the session is answered without that subagent's end.
 */
async function withRunningSubagent(t, options = {}) {
  const { id } = ui.fixture.sessions[2]
  const context = { id, page: null }
  const read = (url) => new URL(url).pathname === `/api/sessions/${id}`
  const page = await openPage(t, ui.browser, 'about:blank', { calls: true, ...options })
  await page.route(read, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const response = await route.fetch()
    const body = await response.json()
    const ended = (event) => JSON.stringify(event).includes('"task_notification"') && JSON.stringify(event).includes(TASK)
    assert.equal(body.events.filter(ended).length, 1, 'the fixture ends the subagent once')
    await route.fulfill({ response, json: { ...body, events: body.events.filter((event) => !ended(event)) } })
  })
  await page.goto(`${ui.fixture.url}?session=${id}`)
  await page.waitForFunction((label) => document.querySelector('.header-agent-trigger')?.textContent === label, '1/2 subagents')
  context.page = page
  return context
}

test('stop turn from the send menu stops the running subagent, then interrupts; the banner says so and the header still counts it running', async (t) => {
  const { id, page } = await withRunningSubagent(t)
  await openCard(page)
  await field(page).fill('[stub:hold] long work')
  await field(page).press('Control+Enter')
  await page.getByText('working', { exact: true }).first().waitFor()
  // The process has to accept the per-task stop first; the app reads that from its state.
  await page.evaluate(async (key) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    const accepted = (store) => store.states[key]?.perTaskStop === true
    if (accepted(useSessionsStore.getState())) return
    await new Promise((done) => {
      const off = useSessionsStore.subscribe((store) => accepted(store) && (off(), done()))
    })
  }, id)
  page.calls.forget()

  await page.getByRole('button', { name: /^Prompt options/ }).click()
  await page.getByRole('menuitem', { name: /stop turn/ }).click()
  // The interrupt ends the held turn: the stub answers it only now.
  await page.getByText('Stub reply 1: no model is running. You said: [stub:hold] long work').waitFor()
  assert.deepEqual(page.calls.named(/./), [`POST /${id}/tasks/${TASK}/stop`, `POST /${id}/interrupt`])
  assert.deepEqual(await banner(page).allTextContents(), ['stopped 1 running subagent'])
  assert.equal(await trigger(page).textContent(), '1/2 subagents', 'the subagent runs until the CLI says it ended')
})

/** Show the subagent by the header's selector, as the user does. */
async function viewSubagent(page) {
  await trigger(page).click()
  await page.getByRole('option', { name: new RegExp(AUDIT) }).click()
  await page.waitForFunction((label) => document.querySelector('.header-agent-trigger')?.textContent === label, AUDIT)
  return page.locator('.session-head .session-stop')
}

test('the stop button of a running subagent posts one task stop and reads "stopping…" until the answer', async (t) => {
  const { id, page } = await withRunningSubagent(t)
  let release
  const answered = new Promise((resolve) => {
    release = resolve
  })
  await page.route(`**/api/sessions/${id}/tasks/${TASK}/stop`, async (route) => {
    await answered
    await route.fulfill({ json: { ok: true, taskId: TASK, response: {} } })
  })
  const stop = await viewSubagent(page)
  assert.equal(await stop.textContent(), 'stop')
  assert.equal(await stop.getAttribute('aria-disabled'), null, 'a running subagent can be stopped')
  page.calls.forget()

  await stop.click()
  await page.waitForFunction(() => document.querySelector('.session-stop')?.textContent === 'stopping…')
  assert.equal(await stop.getAttribute('aria-disabled'), 'true', 'no second stop while one is pending')
  release()
  await page.waitForFunction(() => document.querySelector('.session-stop')?.textContent === 'stop')
  assert.deepEqual(page.calls.named(/./), [`POST /${id}/tasks/${TASK}/stop`])
  assert.equal(await banner(page).count(), 0, 'an accepted stop shows no error')
})

test('a refused subagent stop shows the server\'s reason under the header', async (t) => {
  // The refusal is the one the real server gives a session without a process
  // (an earlier test of this file may have started one, so it is answered here).
  const { id, page } = await withRunningSubagent(t, { allow: [/status of 409/] })
  const reason = `Session is not live: ${id}. It starts with its next message.`
  await page.route(`**/api/sessions/${id}/tasks/${TASK}/stop`, (route) => route.fulfill({ status: 409, json: { error: reason } }))
  const stop = await viewSubagent(page)
  page.calls.forget()
  await stop.click()
  await banner(page, '.is-error').waitFor()
  assert.equal(await banner(page, '.is-error').textContent(), reason)
  assert.deepEqual(page.calls.named(/./), [`POST /${id}/tasks/${TASK}/stop`])
  assert.equal(await stop.textContent(), 'stop')
})
