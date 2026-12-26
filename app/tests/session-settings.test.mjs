// Model, effort and permission mode are chosen together in the prompt card, for
// a draft, an opened session and a running one. Real route, fixture server: the
// CLI stub applies what it is asked to and reports it back.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { frames, sessionStarts } from './helpers/page-probes.mjs'
import { recordApiCalls } from './helpers/api-calls.mjs'
import { watchPage } from './helpers/page-watch.mjs'
import { useOrchard } from './shell-page.mjs'
import { act, choose, readModels } from './unsent-page.mjs'

const ui = useFixtureBrowser()

const model = (page) => page.getByRole('combobox', { name: 'Model' })
const mode = (page) => page.getByRole('combobox', { name: 'Permission mode' })
const bar = (page, name) => page.locator('.composer-card').getByRole('radio', { name, exact: true })
const tooltip = (page) => page.locator('[role="tooltip"]')

/** The Claude processes started so far; catalogue probes are not sessions. */
const processes = () => sessionStarts(ui.fixture).length

/**
 * The draft, made by hand so that the route for the list of models (`models`)
 * and the clock (`clock: true`) are there before the first load. The session API
 * calls are in `page.calls`; every request that is not a read, as `METHOD path`,
 * is in `page.writes`.
 */
async function openApp(t, { width = 1440, models, allow, clock = false } = {}) {
  const context = await ui.browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
  t.after(() => context.close())
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  page.watch = watchPage(t, page, { allow })
  page.calls = recordApiCalls(page)
  page.writes = []
  page.on('request', (request) => {
    if (request.method() !== 'GET') page.writes.push(`${request.method()} ${new URL(request.url()).pathname}`)
  })
  if (models) await page.route('**/api/models*', models)
  if (clock) await page.clock.install()
  await page.goto(ui.fixture.url)
  await useOrchard(page)
  return page
}
const sent = (page) => page.calls.bodies('/send')

/** The list of models is read when the group is first used, not by opening a page. */
const listed = (page) => page.locator('.composer-card option', { hasText: 'haiku' }).count()

/** Show a saved session with the card open. Nothing may start by that. */
async function openSaved(page, index, shownBefore = 0) {
  const { id } = ui.fixture.sessions[index]
  const started = processes()
  await choose(page, id)
  // A remembered model that is no list entry shows as one entry of its own.
  assert.equal(await listed(page), shownBefore, 'viewing does not ask for the models')
  await page.locator('.composer-card').click()
  await page.locator('.composer-card[data-composer-state="expanded"]').waitFor()
  await readModels(page)
  assert.equal(processes(), started, 'viewing starts no process')
  return id
}

async function chooseAll(page, values) {
  await model(page).selectOption(values.model)
  await bar(page, values.effort).click()
  await mode(page).selectOption(values.permissionMode)
}

async function send(page, text) {
  await page.locator('.composer-input').fill(text)
  await page.locator('.composer-card .split-button-main').click()
}

/** The body of the send that the page has made by now. */
async function sentBody(page) {
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    const [body] = sent(page)
    if (body) return body
    await frames(page)
  }
  throw new Error('the page made no send')
}

/** Wait until the controls can be used and show these values. */
async function expectShown(page, values) {
  const shown = () =>
    page.evaluate(() => {
      const value = (name) => document.querySelector(`.composer-card select[aria-label="${name}"]`)
      return {
        model: value('Model').value,
        effort: document.querySelector('.composer-card [role="radio"][aria-checked="true"]')?.ariaLabel ?? '',
        permissionMode: value('Permission mode').value,
        busy: value('Model').ariaDisabled === 'true',
      }
    })
  const deadline = Date.now() + 15_000
  let last = await shown()
  while (Date.now() < deadline) {
    if (Object.entries({ busy: false, ...values }).every(([key, value]) => last[key] === value)) return
    await frames(page)
    last = await shown()
  }
  assert.deepEqual(last, { ...last, busy: false, ...values })
}

const PARTS = ['.composer-card', '.session-settings', 'select[aria-label="Model"]', '.effort-control', 'select[aria-label="Permission mode"]']
const remember = (page) =>
  page.evaluate((list) => { window.parts = list.map((selector) => document.querySelector(`.shell-main ${selector}`)) }, PARTS)
const samePart = (page) =>
  page.evaluate(
    (list) => list.map((selector, index) => {
      const all = document.querySelectorAll(`.shell-main ${selector}`)
      return all.length === 1 && all[0] === window.parts[index]
    }),
    PARTS,
  )
const SAME = PARTS.map(() => true)

test('what is chosen in a draft is created, applied, and stays on the same elements', async (t) => {
  const page = await openApp(t)
  await page.waitForLoadState('networkidle')
  assert.equal(await listed(page), 0, 'the page did not ask for the models by itself')
  await readModels(page)
  await chooseAll(page, { model: 'haiku', effort: 'Low', permissionMode: 'default' })
  await remember(page)
  await send(page, 'hello')
  await page.waitForFunction(() => document.querySelector('.draft-cwd-bar') === null)
  await expectShown(page, { model: 'claude-haiku-5-5', effort: 'Low', permissionMode: 'default' })
  assert.deepEqual(await samePart(page), SAME)
  const create = { body: page.calls.bodies('POST ')[0] }
  const { model: name, effort, permissionMode } = create.body
  assert.deepEqual({ name, effort, permissionMode }, { name: 'haiku', effort: 'low', permissionMode: 'default' })
  assert.deepEqual(sent(page)[0], { text: 'hello' })
})

test('a saved session starts with the choices, changes while it runs, and goes on from there', async (t) => {
  const page = await openApp(t)
  const id = await openSaved(page, 1)
  await chooseAll(page, { model: 'haiku', effort: 'High', permissionMode: 'acceptEdits' })
  await remember(page)
  await send(page, 'hello')
  await expectShown(page, { model: 'claude-haiku-5-5', effort: 'High', permissionMode: 'acceptEdits' })
  const { mcpConsent, ...body } = sent(page)[0]
  assert.equal(mcpConsent, null)
  assert.deepEqual(body, { text: 'hello', model: 'haiku', effort: 'high', permissionMode: 'acceptEdits' })

  // Each one, on its own, changes the process.
  await model(page).selectOption('sonnet')
  await expectShown(page, { model: 'claude-sonnet-5-5' })
  await mode(page).selectOption('default')
  await expectShown(page, { permissionMode: 'default' })
  await bar(page, 'Max').click()
  await expectShown(page, { model: 'claude-sonnet-5-5', effort: 'Max', permissionMode: 'default' })
  assert.deepEqual(
    page.calls.bodies('/settings'),
    [{ model: 'sonnet' }, { permissionMode: 'default' }, { effort: 'max' }],
  )

  // Bypass and the CLI default belong to a start; the reason opens on Tab.
  assert.equal(await mode(page).locator('option[value="bypassPermissions"]').isDisabled(), true)
  assert.equal(await model(page).locator('option[value=""]').isDisabled(), true)
  await page.locator('.composer-attach').focus()
  await page.keyboard.press('Tab')
  assert.equal(await model(page).evaluate((node) => node === document.activeElement), true)
  assert.match(await tooltip(page).innerText(), /claude-sonnet-5-5[\s\S]*CLI default can only be used by a new one/)
  for (let stop = 0; stop < 3; stop += 1) await page.keyboard.press('Tab')
  assert.equal(await mode(page).evaluate((node) => node === document.activeElement), true)
  assert.match(await tooltip(page).innerText(), /default[\s\S]*Bypass can only be chosen before a session starts/)

  // The CLI changes its mode by itself; the control follows without a reload.
  await send(page, '[stub:mode plan] go on')
  await expectShown(page, { permissionMode: 'plan' })
  assert.deepEqual(await mode(page).locator('option').evaluateAll((all) => all.map((o) => o.value)),
    ['acceptEdits', 'default', 'bypassPermissions', 'plan'])

  // The process ends: what the next start uses is shown, on the same elements.
  // The effort it applied stays too (decision 74), and the send carries none of it.
  await act(page, 'stop', id)
  await page.waitForFunction(() => !document.querySelector('.composer-card select option[value="bypassPermissions"]').disabled)
  await expectShown(page, { model: 'claude-sonnet-5-5', effort: 'Max', permissionMode: 'plan' })
  // Choosing another mode and going back chooses nothing: plan is not sent.
  await mode(page).selectOption('default')
  await mode(page).selectOption('plan')
  page.calls.forget()
  await send(page, 'again')
  await expectShown(page, { model: 'claude-sonnet-5-5', effort: 'Max', permissionMode: 'plan' })
  assert.deepEqual(sent(page)[0], { text: 'again', mcpConsent: null })
  assert.deepEqual(await samePart(page), SAME)
})

/** Add the last answer of a session the way the CLI writes it: model and effort. */
function recordAnswer(id, model, effort) {
  const root = path.join(ui.fixture.tempDir, 'fixture', 'claude')
  const file = fs.readdirSync(root).map((dir) => path.join(root, dir, `${id}.jsonl`)).find((name) => fs.existsSync(name))
  const entry = {
    type: 'assistant', isSidechain: false, effort, uuid: '00000000-0000-4000-8000-0000000000e1',
    timestamp: '2026-11-21T09:59:00.000Z',
    message: { role: 'assistant', model, content: [{ type: 'text', text: 'recorded' }] },
  }
  fs.appendFileSync(file, `${JSON.stringify(entry)}\n`)
}

test('a stopped saved session shows the model and effort it last used, and a send carries none of them', async (t) => {
  recordAnswer(ui.fixture.sessions[4].id, 'claude-haiku-5-5', 'high')
  const page = await openApp(t)
  const id = await openSaved(page, 4, 1)
  // Before sending: the group shows the recorded values; the CLI default is no choice here.
  await expectShown(page, { model: 'claude-haiku-5-5', effort: 'High' })
  assert.equal(await model(page).locator('option[value=""]').isDisabled(), true)
  await send(page, 'hello')
  assert.deepEqual(await sentBody(page), { text: 'hello', mcpConsent: null })
  // The started process was asked for them, and reports them applied.
  await expectShown(page, { model: 'claude-haiku-5-5', effort: 'High' })
  const started = sessionStarts(ui.fixture, id)
  const args = started.at(-1)
  assert.equal(args[args.indexOf('--model') + 1], 'claude-haiku-5-5')
  assert.equal(args[args.indexOf('--effort') + 1], 'high')
  // A choice still beats it: one value, on its own.
  await act(page, 'stop', id)
  await page.waitForFunction(() => !document.querySelector('.composer-card select option[value="bypassPermissions"]').disabled)
  await page.locator('.composer-card').click()
  await page.locator('.composer-card[data-composer-state="expanded"]').waitFor()
  await bar(page, 'Low').click()
  page.calls.forget()
  await send(page, 'again')
  assert.deepEqual(await sentBody(page), { text: 'again', effort: 'low', mcpConsent: null })
  await expectShown(page, { model: 'claude-haiku-5-5', effort: 'Low' })
})

test('with an effort remembered the reset key is guarded and says why; with none it works', async (t) => {
  recordAnswer(ui.fixture.sessions[5].id, 'claude-haiku-5-5', 'high')
  const page = await openApp(t)
  await openSaved(page, 5, 1)
  await expectShown(page, { effort: 'High' })
  const key = page.locator('.composer-card .effort-key')
  assert.equal(await key.getAttribute('aria-disabled'), 'true')
  // Like the busy controls it keeps its tab stop; a click chooses nothing.
  assert.equal(await key.evaluate((node) => node.disabled), false)
  await key.click({ force: true })
  await expectShown(page, { effort: 'High' })
  assert.equal(await page.evaluate(async (key) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    return useSessionsStore.getState().startSettings[key]?.effort ?? null
  }, ui.fixture.sessions[5].id), null)
  await model(page).focus()
  await page.keyboard.press('Tab')
  assert.equal(await key.evaluate((node) => node === document.activeElement), true)
  assert.match(await tooltip(page).innerText(), /effort it last ran with/)
  // A level can still be chosen, and then the key stays guarded: the server would use the one it remembers.
  await bar(page, 'Low').click()
  await expectShown(page, { effort: 'Low' })
  // A session with nothing recorded can go back to the CLI default.
  await choose(page, ui.fixture.sessions[3].id)
  await page.waitForFunction(() => document.querySelector('.composer-card .effort-key')?.getAttribute('aria-disabled') === null)
})

test('a held prompt that starts the process carries the choices', async (t) => {
  const page = await openApp(t)
  const id = await openSaved(page, 2)
  await act(page, 'queuePaused', id, 'from the queue')
  await chooseAll(page, { model: 'sonnet', effort: 'Medium', permissionMode: 'bypassPermissions' })
  assert.match(await page.locator('.session-settings [role="status"]').innerText(), /every tool enabled/)
  await page.locator('.composer-queue-text', { hasText: 'from the queue' }).hover()
  await page.getByRole('button', { name: /^Resume .*: from the queue$/ }).click()
  // Started with bypass: it is the current mode, and one can switch away.
  await expectShown(page, { model: 'claude-sonnet-5-5', effort: 'Medium', permissionMode: 'bypassPermissions' })
  assert.equal(await page.locator('.session-settings [role="status"]').count(), 0)
  const { text, model: name, effort, permissionMode } = sent(page)[0]
  assert.deepEqual([text, name, effort, permissionMode], ['from the queue', 'sonnet', 'medium', 'bypassPermissions'])
  await mode(page).selectOption('default')
  await expectShown(page, { permissionMode: 'default' })
})

test('a refused change shows the server sentence and the applied value; one change at a time', async (t) => {
  // The model 'best' is refused on purpose; the browser logs the 400.
  const page = await openApp(t, { allow: [/status of 400 .*\/settings\)$/] })
  const id = await openSaved(page, 3)
  await model(page).selectOption('haiku')
  await send(page, 'hello')
  await expectShown(page, { model: 'claude-haiku-5-5' })
  await page.locator('.composer-input').fill('not sent yet')

  let release
  const gate = new Promise((resolve) => { release = resolve })
  await page.route('**/api/sessions/*/settings', async (route) => {
    if (route.request().method() === 'POST') await gate
    await route.continue()
  })
  page.calls.forget()
  page.writes.length = 0
  await model(page).focus()
  await model(page).selectOption('best')
  assert.equal(await model(page).getAttribute('aria-disabled'), 'true')
  assert.equal(await model(page).inputValue(), 'best', 'what was asked for, until it is answered')
  // Neither a key nor a click changes anything meanwhile, and the focus stays.
  await page.keyboard.press('ArrowDown')
  await bar(page, 'Max').click({ force: true })
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest('.session-settings'))), true)
  await model(page).focus()
  assert.match(await tooltip(page).innerText(), /still on its way/)
  const answer = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().endsWith('/settings'))
  release()
  const { error } = await (await answer).json()
  assert.ok(error)
  await page.locator('.session-settings [role="alert"]').waitFor()
  await expectShown(page, { model: 'claude-haiku-5-5' })
  assert.deepEqual(page.writes, [`POST /api/sessions/${id}/settings`], 'every request of the page that is not a read')
  assert.deepEqual(page.calls.bodies('/settings'), [{ model: 'best' }])
  assert.equal(await page.locator('.session-settings [role="alert"]').innerText(), error)
  assert.equal(await model(page).evaluate((node) => node === document.activeElement), true)
  assert.equal(await page.locator('.composer-input').inputValue(), 'not sent yet')
  // The sentence goes with the next change that works.
  await mode(page).selectOption('default')
  await expectShown(page, { permissionMode: 'default' })
  assert.equal(await page.locator('.session-settings [role="alert"]').count(), 0)
})

test('a press on a select stays there and keeps the card open', async (t) => {
  const page = await openApp(t, { clock: true })
  const box = await mode(page).boundingBox()
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  assert.equal(await mode(page).evaluate((node) => node === document.activeElement), true)
  // Past the press window (300 ms) and every zero-delay timer after the press:
  // a fold would have come by then.
  await page.clock.runFor(1000)
  await frames(page)
  assert.equal(await page.locator('.composer-card').getAttribute('data-composer-state'), 'expanded')
})

for (const width of [1440, 800, 480]) {
  test(`nothing overlaps, is cut off or moves when the models arrive at ${width}`, async (t) => {
    let release
    const gate = new Promise((resolve) => { release = resolve })
    const page = await openApp(t, { width, models: async (route) => { await gate; await route.continue() } })
    await mode(page).selectOption('bypassPermissions')
    const layout = () =>
      page.evaluate(() => {
        const card = document.querySelector('.composer-card')
        const parts = [...card.querySelectorAll('.composer-context-slot, .composer-attach, .session-settings-chip, .effort-control, .composer-send, [role="status"]:not(.effort-value)')]
        return {
          card: card.getBoundingClientRect().toJSON(),
          boxes: parts.map((node) => node.getBoundingClientRect().toJSON()),
          sideways: document.documentElement.scrollWidth - window.innerWidth,
          inner: card.querySelector('.composer-body').scrollWidth - card.querySelector('.composer-body').clientWidth,
        }
      })
    const before = await layout()
    await model(page).hover()
    release()
    await model(page).locator('option', { hasText: 'haiku' }).first().waitFor({ state: 'attached' })
    assert.deepEqual(await layout(), before)
    assert.equal(before.sideways, 0)
    assert.equal(before.inner, 0)
    assert.equal(before.boxes.length, 7)
    for (const [index, a] of before.boxes.entries()) {
      const inside = a.left >= before.card.left && a.right <= before.card.right && a.bottom <= before.card.bottom
      assert.equal(inside, true, `part ${index} is inside the card`)
      for (const b of before.boxes.slice(index + 1)) {
        const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
        assert.equal(apart, true, `part ${index} overlaps none`)
      }
    }
  })
}
