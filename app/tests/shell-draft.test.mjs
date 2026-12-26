// A draft is the same shell as a session, and the first prompt keeps its
// elements; another session is another instance. Real route, fixture server.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { frames } from './helpers/page-probes.mjs'
import { openPage, watchPage } from './helpers/page-watch.mjs'
import { useOrchard } from './shell-page.mjs'
import { sessionRow } from './unsent-page.mjs'

const ui = useFixtureBrowser()

/** The draft at `/`; `stored` is written once, so a reload finds what the app wrote. */
async function openDraft(t, { width = 1440, height = 900, motion = 'reduce', stored } = {}) {
  const page = await openPage(t, ui.browser, ui.fixture.url, {
    width, height, reducedMotion: motion, stored, ready: '.draft-cwd-bar',
  })
  await useOrchard(page)
  return page
}

const storedItem = (page, key) => page.evaluate((name) => localStorage.getItem(name), key)

/** One entry per element of the shell that a draft and its session share. */
const SHELL_PARTS = [
  '.session-view', '.session-head-wrap', '.session-head', '.session-head h1', '.session-title-text',
  '.session-head-toggle.is-rail', '.session-head-toggle.is-crew', '.session-stat:nth-of-type(5)',
  '.session-view-pane', '.session-transcript-pane', '.composer-card', '.composer-input',
]
const rememberShell = (page) =>
  page.evaluate((list) => {
    window.shellParts = list.map((selector) => document.querySelector(selector))
  }, SHELL_PARTS)
/** Per part: how many there are, and whether it is the remembered element. */
const shellParts = (page) =>
  page.evaluate(
    (list) =>
      list.map((selector, index) => {
        const all = document.querySelectorAll(`.shell-main ${selector}`)
        return [selector, all.length, all[0] === window.shellParts[index]]
      }),
    SHELL_PARTS,
  )
const everyPart = (same) => SHELL_PARTS.map((selector) => [selector, 1, same])

/** What the title's tooltip says: the facts a session's header keeps off its band. */
async function titleTip(page) {
  await page.locator('.session-title-text').hover()
  await page.waitForSelector('[role="tooltip"]')
  const text = await page.locator('[role="tooltip"]').innerText()
  await page.mouse.move(700, 500)
  await page.waitForSelector('[role="tooltip"]', { state: 'detached' })
  return text
}

/** The boxes of the header's parts that must not move at the first send. */
const headerBoxes = (page) =>
  page.evaluate(() => {
    const box = (selector) => {
      const rect = document.querySelector(`.shell-main ${selector}`)?.getBoundingClientRect()
      return rect ? [rect.x, rect.y, rect.width, rect.height].map((value) => Math.round(value * 10) / 10) : null
    }
    return Object.fromEntries(
      ['.session-head', '.session-head-toggle.is-crew', '.session-stat:nth-of-type(1)', '.session-stat:nth-of-type(5)', '.session-view-pane']
        .map((selector) => [selector, box(selector)]),
    )
  })

/** Answers `/send` only after `release()`; the stub process still gets the prompt. */
async function holdSend(page) {
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  let reach
  const reached = new Promise((resolve) => {
    reach = resolve
  })
  await page.route('**/api/sessions/*/send', async (route) => {
    const response = await route.fetch()
    reach()
    await gate
    await route.fulfill({ response })
  })
  return Object.assign(() => release(), { reached })
}

test('a draft is the same shell: its status, its facts and what it cannot do', async (t) => {
  const page = await openDraft(t, { stored: { 'skein.layout.crewOpen': 'true' } })
  const cwd = await page.locator('.draft-cwd-field input').inputValue()
  assert.notEqual(cwd, '')
  // No second line: the facts are on the title's tooltip, as a session's are.
  assert.equal(await page.locator('.session-head > :not(.session-head-band)').count(), 0) // one line
  assert.equal(
    await titleTip(page),
    `New session · not started · no session id · ${cwd} · first send starts claude`,
  )
  // The discard button stands left of the figures.
  const [discard, firstStat] = await page.evaluate(() =>
    ['.draft-discard', '.session-stat'].map((selector) => document.querySelector(selector).getBoundingClientRect().right),
  )
  assert.ok(discard <= firstStat, 'discard is left of the numbers')
  // After a refused first prompt the session exists: its id is a fact.
  await page.evaluate(async () => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    useSessionsStore.setState((store) => ({ draft: { ...store.draft, pendingSessionId: 'created-1' } }))
  })
  assert.ok((await titleTip(page)).includes('not started · created-1 · '))
  await page.evaluate(async () => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    useSessionsStore.setState((store) => ({ draft: { ...store.draft, pendingSessionId: undefined } }))
  })

  const crew = page.locator('.session-head-toggle.is-crew')
  assert.equal(await crew.isDisabled(), true)
  assert.equal(await page.locator('.draft-discard').isEnabled(), true)
  await page.keyboard.press('Control+Alt+b')
  await frames(page)
  assert.equal(await storedItem(page, 'skein.layout.crewOpen'), 'true')
  assert.equal(await page.locator('.session-workspace > .rail').count(), 0)

  // The stop items are there and disabled.
  await page.locator('.composer-send .split-button-chev').click()
  const items = page.locator('[role="menuitem"]')
  assert.deepEqual(
    await items.evaluateAll((all) =>
      all.map((item) => [/^stop (turn|all)/.test(item.textContent), item.disabled || item.ariaDisabled === 'true']),
    ),
    [[true, true], [true, true]],
  )
  await page.keyboard.press('Escape')

  // The effort works before there is a process, and belongs to the draft.
  await page.evaluate(async () => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    useSessionsStore.getState().updateDraft({ effort: '' })
  })
  await page.locator('.draft-cwd-field input').fill('')
  assert.equal(
    await titleTip(page),
    'New session · not started · no session id · no working directory · first send starts claude',
  )
  await page.locator('.effort-bar').nth(2).click()
  const chosen = await page.evaluate(async () => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    const { draft, startSettings } = useSessionsStore.getState()
    return [draft.effort !== '', Object.keys(startSettings).length]
  })
  assert.deepEqual(chosen, [true, 0])

  await page.locator('.draft-discard').click()
  await page.waitForSelector('.session-home')
})

for (const [width, height, motion] of [
  [1440, 900, 'no-preference'], [800, 1000, 'reduce'], [480, 900, 'reduce'],
]) {
  test(`the first prompt keeps the header, the pane and the composer at ${width}`, async (t) => {
    const stored = { 'skein.layout.crewOpen': 'true', 'skein.layout.railOpen': 'true' }
    const page = await openDraft(t, { width, height, motion, stored })
    const field = page.locator('.composer-input')
    await field.click()
    await page.keyboard.type('hello')
    await rememberShell(page)
    // Records every painted frame from the promotion on.
    await page.evaluate(async () => {
      const { useSessionsStore } = await import('/src/sessions.ts')
      window.sheet = document.querySelector('.draft-pane-main')
      window.empty = document.querySelector('.shell-main .session-view-pane .ui-empty-state')
      window.painted = []
      window.emptied = []
      window.lifts = new Set()
      const sample = () => {
        const pane = document.querySelector('.shell-main .session-transcript-pane')
        for (const animation of pane?.getAnimations() ?? []) window.lifts.add(animation.effect.getTiming().duration)
        const sheets = document.querySelectorAll('.first-turn-sheet')
        const own = sheets[0]?.querySelector('.ui-empty-state')
        window.emptied.push([sheets.length, own === window.empty])
        window.painted.push([sheets.length, sheets[0] === window.sheet, sheets[0]?.inert])
        if (sheets.length > 0 || window.painted.length < 3) requestAnimationFrame(sample)
      }
      const stop = useSessionsStore.subscribe((store) => {
        if (store.draft || !store.selectedId) return
        stop()
        requestAnimationFrame(sample)
      })
    })
    const release = await holdSend(page)
    const draftBoxes = await headerBoxes(page)
    await page.keyboard.press('Control+Enter')
    await release.reached
    // While the prompt is on its way: nothing of the header has moved.
    assert.deepEqual(await headerBoxes(page), draftBoxes, 'while the first prompt is on its way')
    release()
    await page.waitForSelector('.first-turn-sheet')
    assert.deepEqual(await shellParts(page), everyPart(true), 'while the sheet leaves')
    await page.waitForSelector('.first-turn-sheet', { state: 'detached' })
    assert.deepEqual(await shellParts(page), everyPart(true), 'after the first turn')
    // The header, the crew button, the figures and the first pixel of the pane
    // are where the draft had them; only the discard button is gone.
    assert.deepEqual(await headerBoxes(page), draftBoxes, 'after the first send')

    const painted = await page.evaluate(() => window.painted)
    assert.deepEqual(painted[0], [1, true, true], 'the first frame already has the sheet')
    assert.equal(painted.slice(0, -1).every(([count, same]) => count === 1 && same), true)
    // It is the draft's own empty state that leaves, in every frame of the lift.
    const emptied = await page.evaluate(() => window.emptied)
    assert.equal(emptied.slice(0, -1).every(([count, same]) => count === 1 && same), true, JSON.stringify(emptied))
    assert.equal(await page.locator('.shell-main .session-view-pane .ui-empty-state').count(), 0, 'a reply fills the pane')
    // The lift ran as one animation of the pane, for as long as the motion setting asks.
    const lifts = await page.evaluate(() => [...window.lifts])
    assert.deepEqual(lifts, [motion === 'no-preference' ? 960 : 360])

    await page.waitForFunction(() =>
      document.querySelector('.transcript')?.textContent.includes('Stub reply 1'),
    )
    assert.equal(await field.inputValue(), '')
    assert.equal(await storedItem(page, 'skein.draft.v1.__new__'), null)
    assert.equal(await page.locator('.composer-card').getAttribute('data-composer-state'), 'expanded')
    await page.waitForFunction(() => document.activeElement?.matches('.composer-input'))
    assert.equal(await page.locator('.session-head > :not(.session-head-band)').count(), 0) // one line
    assert.equal(await page.locator('.draft-discard, .draft-cwd-bar').count(), 0)
    // The pane stays single until the reader opens the crew.
    assert.equal(await page.locator('.session-head-toggle.is-crew').isEnabled(), true)
    assert.equal(await page.locator('.session-workspace > .rail').count(), 0)
    assert.equal(await storedItem(page, 'skein.layout.crewOpen'), 'true')

    // What is typed now belongs to the session, and a reload finds it there.
    await page.keyboard.type('next')
    const id = new URL(page.url()).searchParams.get('session')
    await page.waitForFunction((key) => localStorage.getItem(key) === 'next', `skein.draft.v1.${id}`)
    assert.equal(await storedItem(page, 'skein.draft.v1.__new__'), null)
    assert.deepEqual(await shellParts(page), everyPart(true), 'after the reply')
  })
}

/** What the empty state of `.shell-main` looks like: its parts and the rendered boxes of its title and art. */
const emptyState = (page) =>
  page.evaluate(() => {
    const all = document.querySelectorAll('.shell-main .session-view-pane .ui-empty-state')
    const node = all[0]
    const box = (selector) => {
      const part = node?.querySelector(selector)
      const rect = part?.getBoundingClientRect()
      return part ? [Math.round(rect.width), Math.round(rect.height)] : null
    }
    return {
      count: all.length,
      parts: ['art', 'label', 'title', 'note', 'steps'].map((name) => [name, Boolean(node?.querySelector(`.ui-empty-state-${name}`))]),
      text: ['title', 'note'].map((name) => node?.querySelector(`.ui-empty-state-${name}`)?.textContent),
      title: box('.ui-empty-state-title'),
      art: box('.ui-empty-state-art img'),
    }
  })

for (const width of [1440, 800, 480]) {
  test(`an empty session shows the draft's illustration and title at ${width}`, async (t) => {
    const page = await openDraft(t, { width, height: 900 })
    const draft = await emptyState(page)
    assert.equal(draft.count, 1)
    assert.deepEqual(draft.parts.map(([, there]) => there), [true, true, true, true, true])
    assert.equal(draft.text[0], 'Nothing has started yet.')

    // A session that was read from disk and has no messages.
    await page.evaluate(async () => {
      const { useSessionsStore } = await import('/src/sessions.ts')
      const store = useSessionsStore.getState()
      const meta = { ...store.sessions[0], id: 'empty-1', title: 'Empty', costUsd: null }
      store.closeDraft()
      useSessionsStore.setState((state) => ({
        sessions: [...state.sessions, meta],
        loaded: {
          ...state.loaded,
          'empty-1': {
            events: [], loaded: true, loading: false, error: null, truncated: false, dropped: 0, version: 1,
          },
        },
        selectedId: 'empty-1',
      }))
    })
    await page.waitForSelector('.shell-main .session-view-pane .ui-empty-state:not(:has(.ui-empty-state-steps))') // not the draft's
    await frames(page)
    const live = await emptyState(page)
    assert.equal(live.count, 1)
    assert.deepEqual(live.parts.map(([, there]) => there), [true, false, true, true, false])
    assert.deepEqual(live.text, ['Nothing has started yet.', "Claude's reply, tool calls and subagents will stream here."])
    assert.deepEqual(live.title, draft.title, 'the draft has the same rendered title')
    // A narrow pane scales the art to its width, and a draft's pane gives up the
    // map column to the waiting rail, so only a wide pane has the same art box;
    // a narrow one keeps its proportions.
    const ratio = ([w, h]) => w / h
    if (width >= 800) assert.deepEqual(live.art, draft.art, 'the same art box')
    else assert.ok(Math.abs(ratio(live.art) - ratio(draft.art)) < 0.05, `the art keeps its proportions: ${live.art} ${draft.art}`)
  })
}

test('the mock first turn keeps the view and the composer, with no duplicate key', async (t) => {
  // Made by hand so that the warnings of the first mount are heard too. The
  // watcher fails on any console error or API request; a key warning is a warning.
  const context = await ui.browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  t.after(() => context.close())
  const page = await context.newPage()
  watchPage(t, page, { offline: true, origin: new URL(ui.fixture.url).origin })
  const warnings = []
  page.on('console', (message) => {
    if (message.type() === 'warning') warnings.push(message.text())
  })
  await page.goto(new URL('/?mock=1&scenario=first-turn', ui.fixture.url).href)
  await page.locator('.mock-gallery[data-scenario="first-turn"]').waitFor()
  await page.locator('.draft-cwd-bar').waitFor()
  await page.evaluate(() => {
    window.view = document.querySelector('.shell-main .session-view')
    window.card = document.querySelector('.shell-main .composer-card')
  })
  await page.locator('[data-action="trigger-first-turn"]').click()
  await page.waitForSelector('.draft-cwd-bar', { state: 'detached' })
  await page.waitForFunction(() => document.querySelector('.first-turn-sheet') === null)
  assert.deepEqual(
    await page.evaluate(() => [
      document.querySelector('.shell-main .session-view') === window.view,
      document.querySelector('.shell-main .composer-card') === window.card,
    ]),
    [true, true],
  )
  assert.deepEqual(warnings.filter((text) => /key/i.test(text)), [])
})

// The store sends here: no click can send from a folded card, and the card does
// not fold while its own first prompt is on its way (Escape and an outside press).
test('a folded composer stays folded, with the text that was not sent from it', async (t) => {
  const page = await openDraft(t)
  const field = page.locator('.composer-input')
  await field.click()
  await page.keyboard.type('hello')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.composer-card').getAttribute('data-composer-state'), 'compact')
  await rememberShell(page)
  await page.evaluate(async () => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    await useSessionsStore.getState().submitDraft('hello')
  })
  await page.waitForFunction(() => document.querySelector('.draft-cwd-bar') === null)
  assert.deepEqual(await shellParts(page), everyPart(true))
  assert.equal(await page.locator('.composer-card').getAttribute('data-composer-state'), 'compact')
  assert.equal(await field.inputValue(), 'hello')
})

test('another session is another instance, and so is the next draft', async (t) => {
  const page = await openDraft(t)
  const field = page.locator('.composer-input')
  // By the keyboard on the row: a pointer press outside would close the popover
  // before the switch, and the check below is that switching drops it.
  const open = async (index) => {
    const { id } = ui.fixture.sessions[index]
    await (await sessionRow(page, id)).focus()
    assert.equal(await page.locator('.context-pop').count(), 1, 'the popover is open at the switch')
    await page.keyboard.press('Enter')
    await page.waitForFunction((key) => location.search.includes(key), id)
    await frames(page)
    return id
  }
  const expectFresh = async (where, files = 0) => {
    assert.deepEqual(await shellParts(page), everyPart(false), where)
    assert.equal(await page.locator('.context-pop, .split-button-menu').count(), 0, where)
    assert.equal(await page.locator('.composer-card .attachment-chip').count(), files, where)
  }
  const attach = () =>
    page.locator('.composer-card input[type="file"]').setInputFiles({
      name: 'one.txt', mimeType: 'text/plain', buffer: Buffer.from('one'),
    })
  const write = async (text) => {
    await page.locator('.composer-card').click()
    await field.fill(text)
    await attach()
    await page.waitForSelector('.composer-card .attachment-chip')
    await page.locator('.composer-card .context-status').first().click()
    await page.waitForSelector('.context-pop')
    // A popover that stays open by itself; the pointer would open the next one.
    await page.mouse.move(700, 300)
    await rememberShell(page)
  }

  await write('of the draft')
  const first = await open(0)
  await expectFresh('draft -> session')
  assert.equal(await field.inputValue(), '')

  await write('of the first')
  await open(1)
  await expectFresh('session -> session')
  assert.equal(await field.inputValue(), '')

  await write('of the second')
  await open(0)
  await expectFresh('and back', 1)
  assert.equal(await field.inputValue(), 'of the first')

  await rememberShell(page)
  await page.locator('.session-new-btn').click()
  await page.waitForSelector('.draft-cwd-bar')
  await expectFresh('session -> draft', 1)
  assert.equal(await field.inputValue(), 'of the draft')
  assert.equal(await storedItem(page, `skein.draft.v1.${first}`), 'of the first')
})

test('a drawer says nothing about the stored session list', async (t) => {
  const rail = 'skein.layout.railOpen'
  for (const preference of ['true', null]) {
    const stored = preference === null ? {} : { [rail]: preference }
    const page = await openDraft(t, { width: 1000, stored })
    const list = page.locator('.session-rail')
    assert.equal(await list.count(), 0, 'a drawer starts closed')
    assert.equal(await storedItem(page, rail), 'true')
    await page.locator('[aria-label="Show session list"]').click()
    await page.locator('.session-row:not(.is-draft)').first().click()
    await page.waitForFunction(() => document.querySelector('.session-rail') === null)
    assert.equal(await storedItem(page, rail), 'true', 'after a choice in the drawer')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.reload()
    await list.waitFor()
  }
  // A column's choice is kept, and a closed column stays closed.
  const page = await openDraft(t)
  await page.keyboard.press('Control+b')
  await frames(page)
  assert.equal(await storedItem(page, rail), 'false')
  await page.reload()
  await page.waitForSelector('.draft-cwd-bar')
  assert.equal(await page.locator('.session-rail').count(), 0)
})

/** A draft that opens before the server has named its default folder. */
async function openUnnamedDraft(page) {
  await page.evaluate(async () => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    const store = useSessionsStore.getState()
    store.closeDraft()
    useSessionsStore.setState({ defaultCwd: '', lastCwd: '' })
    store.openDraft()
  })
  await page.waitForSelector('.draft-cwd-bar')
}
const nameFolder = (page, defaultCwd) =>
  page.evaluate(async (value) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    useSessionsStore.setState({ defaultCwd: value })
  }, defaultCwd)

test('the default folder fills an empty folder field when it arrives', async (t) => {
  const page = await openDraft(t)
  await openUnnamedDraft(page)
  const input = page.locator('.draft-cwd-field input')
  assert.equal(await input.inputValue(), '')
  await page.locator('.composer-input').click()
  await page.keyboard.type('keep this')
  await page.evaluate(() => {
    window.cwdField = document.querySelector('.draft-cwd-field input')
  })
  await nameFolder(page, 'D:\\arrived')
  await page.waitForFunction(() => document.querySelector('.draft-cwd-field input').value === 'D:\\arrived')
  assert.equal(await page.evaluate(() => document.querySelector('.draft-cwd-field input') === window.cwdField), true)
  assert.equal(await page.locator('.composer-input').inputValue(), 'keep this')
  assert.equal(await page.evaluate(() => document.activeElement?.matches('.composer-input')), true)
})

test('the default folder does not replace what the user typed, or cleared', async (t) => {
  const page = await openDraft(t)
  for (const typed of ['D:\\mine', '']) {
    await openUnnamedDraft(page)
    const input = page.locator('.draft-cwd-field input')
    await input.fill('D:\\mine')
    if (typed === '') await input.fill('')
    await nameFolder(page, `D:\\arrived-${typed.length}`)
    await frames(page)
    assert.equal(await input.inputValue(), typed)
  }
})
