// The app shell on the real route, over the fixture server (stub CLI): one
// header for both panes, what stays visible in each, following, and the keys.
// The draft and its first prompt: shell-draft.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { frames } from './helpers/page-probes.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { TRIGGER, pick } from './shell-page.mjs'

const ui = useFixtureBrowser()

const SCROLLER = '.session-view-pane:not([hidden]) .transcript-scroll'

async function openSession(t, { width = 1440, height = 900 } = {}) {
  const { id } = ui.fixture.sessions.find((session) => session.label === 'subagents')
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${id}`, { width, height, ready: TRIGGER })
  await page.locator(TRIGGER).waitFor()
  await page.waitForSelector(`${SCROLLER} .task-card`)

  /** Changes the loaded session the way the event stream does. */
  const patch = (change) =>
    page.evaluate(
      async ([sessionId, { add = [], ...fields }]) => {
        const { useSessionsStore } = await import('/src/sessions.ts')
        useSessionsStore.setState(({ loaded }) => {
          const current = loaded[sessionId]
          const events = [...current.events, ...add.map((event) => ({ t: 1e6, event }))]
          const next = { ...current, ...fields, events, version: current.version + 1 }
          return { loaded: { ...loaded, [sessionId]: next } }
        })
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      },
      [id, change],
    )
  let sent = 0
  return {
    page,
    patch,
    /** An assistant message with a closed thinking block, at the end. */
    stream: async (text, { parent = null, thinking = 30 } = {}) => {
      sent += 1
      const blocks = [
        { type: 'thinking', thinking: Array(thinking).fill('a thought').join('\n\n') },
        { type: 'text', text },
      ]
      const message = { id: `sent-${sent}`, role: 'assistant', content: blocks }
      const event = { type: 'assistant', uuid: `sent-${sent}`, parent_tool_use_id: parent, message }
      await patch({ add: [event] })
    },
    /** Position 0 is the main session. */
    pick: (position) => pick(page, position),
    selected: () => page.locator('.header-agent-trigger-label').textContent(),
    distance: () =>
      page.locator(SCROLLER).evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight),
  }
}

const toolUseIdOf = (page, position) =>
  page.evaluate(async (index) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    const { buildModel } = await import('/src/model.ts')
    const { crewOrder } = await import('/src/components/CrewRail.tsx')
    const { loaded, selectedId } = useSessionsStore.getState()
    const model = buildModel(loaded[selectedId].events.map((entry) => entry.event))
    return crewOrder(model)[index - 1].task.toolUseId
  }, position)

for (const [width, height] of [[1440, 900], [800, 1000], [480, 900]]) {
  test(`one header of one height for the main session and its subagents at ${width}`, async (t) => {
    const { page, pick, patch } = await openSession(t, { width, height })
    const headerHeight = () =>
      page.locator('.session-head').evaluate((e) => Math.round(e.getBoundingClientRect().height * 10) / 10)
    const mainHeight = await headerHeight()
    // One entry per logical item; the stats row and its toggle included.
    const parts = [
      '.session-head-wrap', '.session-head', '.session-head h1', TRIGGER,
      '.session-head-toggle.is-rail', '.session-head-toggle.is-crew',
      '.session-stat:nth-child(1)', '.session-stat:nth-child(5)',
    ]
    await page.evaluate((list) => {
      window.headerParts = list.map((selector) => document.querySelector(selector))
    }, parts)
    const check = async (where) => {
      const found = await page.evaluate(
        (list) =>
          list.map((selector, index) => {
            const all = document.querySelectorAll(`.session-view ${selector}`)
            const seen = all[0]?.getClientRects().length === 1
            return [selector, all.length, all[0] === window.headerParts[index], seen]
          }),
        parts,
      )
      assert.deepEqual(found, parts.map((selector) => [selector, 1, true, true]), where)
      // The header has one line, in every pane: nothing but the band.
      assert.equal(await page.locator('.session-head > :not(.session-head-band)').count(), 0, where)
      assert.equal(await headerHeight(), mainHeight, `${where}: the height of the main session's header`)
    }
    await check('main')
    await pick(1)
    await check('first subagent')
    assert.equal(await page.locator('.session-back').count(), 1)
    await pick(2)
    await check('second subagent')
    await page.locator('.session-back').click()
    await check('main again')
    assert.equal(await page.locator('.session-back, .session-stop').count(), 0)

    await patch({ truncated: true, dropped: 1234 })
    for (const position of [0, 1]) {
      await pick(position)
      assert.match(await page.locator('.session-banner').innerText(), /1,234 older events/)
    }
  })
}

test('opening the last block keeps the row in place, new messages are followed at the end', async (t) => {
  for (const position of [0, 1]) {
    const { page, pick, stream, distance } = await openSession(t, { height: 500 })
    if (position > 0) await pick(position)
    const parent = position > 0 ? await toolUseIdOf(page, position) : null
    for (const thinking of [1, 60]) {
      const which = `pane ${position}, ${thinking} paragraphs`
      for (let count = 0; count < 12; count += 1) await stream('A reply.', { parent })
      await stream('The last one.', { parent, thinking })
      assert.ok((await distance()) <= 1, `${which}: starts at the end`)

      const head = page.locator(`${SCROLLER} [data-block-head="thinking"]`).last()
      const row = await head.elementHandle()
      const top = () => row.evaluate((element) => element.getBoundingClientRect().top)
      const before = await top()
      await row.evaluate((element) => element.click())
      await frames(page)
      assert.equal(await row.evaluate((e) => e.getAttribute('aria-expanded')), 'true')
      assert.ok(Math.abs((await top()) - before) < 1, `${which}: ${before} -> ${await top()}`)
      // A tall block puts the end out of reach; the reader goes back to it.
      if (thinking > 1) {
        assert.ok((await distance()) > 80, which)
        await page.locator(SCROLLER).evaluate((e) => e.scrollTo(0, e.scrollHeight))
        await frames(page)
      }
      await stream('Followed.', { parent })
      assert.ok((await distance()) <= 1, `${which}: follows, ${await distance()}px away`)
    }
    await page.locator(SCROLLER).hover({ position: { x: 100, y: 100 } })
    await page.mouse.wheel(0, -400)
    await page.waitForFunction((s) => {
      const e = document.querySelector(s)
      return e.scrollHeight - e.scrollTop - e.clientHeight > 300
    }, SCROLLER)
    const read = await page.locator(SCROLLER).evaluate((e) => e.scrollTop)
    await stream('Not followed.', { parent })
    assert.equal(await page.locator(SCROLLER).evaluate((e) => e.scrollTop), read)
  }
})

/** Rows that show a picker number, per rail: [sessions, crew]. */
const numbers = (page) =>
  page.evaluate(() =>
    ['.session-rail', '.session-workspace > .rail'].map(
      (rail) => document.querySelectorAll(`${rail} .is-hotkey-row`).length,
    ),
  )

test('the pickers: positions with a 0, and the modifier pressed last wins', async (t) => {
  const { page, patch, pick, selected } = await openSession(t)
  const add = await page.evaluate(async () => {
    const { eventBuilders } = await import('/src/fixture-kit/events.ts')
    const { taskStarted } = eventBuilders('shell-test')
    return Array.from({ length: 10 }, (_, index) =>
      taskStarted({
        taskId: `extra${index}`, toolUseId: `extra-tool${index}`, prompt: 'p',
        description: `Extra agent ${index}`, subagentType: 'general-purpose',
      }),
    )
  })
  await patch({ add })
  const { keyboard } = page
  const crew = page.locator('.session-workspace > .rail .crew-card')
  assert.equal(await crew.count(), 13)
  const tenth = await crew.nth(9).locator('.crew-title').textContent()

  await keyboard.down('Alt')
  await frames(page)
  assert.deepEqual(await numbers(page), [0, 13])
  await keyboard.press('1')
  await keyboard.press('0')
  await keyboard.up('Alt')
  assert.equal(await selected(), tenth, 'position 10')

  // Closed: Alt shows the pane for the hold and leaves the preference alone.
  await page.locator('[aria-label="Hide crew pane"]').click()
  assert.equal(await crew.count(), 0)
  await keyboard.down('Alt')
  await page.waitForSelector('.session-workspace.is-crew-peek > .rail')
  await keyboard.press('1')
  await keyboard.up('Alt')
  assert.equal(await page.locator('.session-back').count(), 0, 'position 1 is the main session')
  assert.equal(await crew.count(), 0)
  assert.equal(await page.evaluate(() => localStorage.getItem('skein.layout.crewOpen')), 'false')
  await page.locator('[aria-label="Show crew pane"]').click()

  const rows = await page.locator('.session-row:not(.is-draft)').count()
  for (const [first, second, expected] of [
    ['Control', 'Alt', [0, 13]],
    ['Alt', 'Control', [rows, 0]],
    ['Shift', 'Alt', [0, 13]],
    ['Control', 'AltGraph', [0, 0]],
  ]) {
    await keyboard.down(first)
    await frames(page)
    await keyboard.down(second)
    await frames(page)
    assert.deepEqual(await numbers(page), expected, `${first}, then ${second}`)
    await keyboard.up(second)
    await keyboard.up(first)
    await frames(page)
    assert.deepEqual(await numbers(page), [0, 0], `${first} and ${second} released`)
  }

  // Choosing in the selector keeps the focus on the one trigger.
  await pick(1)
  await page.waitForFunction((s) => document.activeElement?.matches(s), TRIGGER)
})

test('shell shortcuts: panes, settings, and nothing behind a dialog', async (t) => {
  const { page } = await openSession(t)
  const { keyboard } = page
  const shown = async () => {
    await frames(page)
    return page.evaluate(() =>
      ['.session-rail', '.session-workspace > .rail', '.settings-modal', '.palette-backdrop'].map(
        (selector) => document.querySelector(selector) !== null,
      ),
    )
  }
  assert.deepEqual(await shown(), [true, true, false, false])
  await keyboard.press('Control+b')
  assert.deepEqual(await shown(), [false, true, false, false])
  await keyboard.press('Control+Alt+b')
  assert.deepEqual(await shown(), [false, false, false, false])

  await keyboard.down('Control')
  await page.waitForSelector('.is-rail-peek .session-rail')
  await keyboard.press('b')
  await keyboard.up('Control')
  assert.deepEqual(await shown(), [true, false, false, false], 'the chord pins a peek')

  // From a focused control that is not a text field (slash-focus presses it with
  // the focus on the page body), a bare / still goes to the prompt and types nothing.
  await page.locator('.session-title').click()
  await keyboard.press('/')
  await page.waitForFunction(() => document.activeElement?.matches('.composer-input'))
  assert.equal(await page.locator('.composer-input').inputValue(), '')

  // Behind Settings, holding Control shows no picker numbers.
  await keyboard.press('Control+,')
  await page.waitForSelector('.settings-modal')
  await keyboard.down('Control')
  await frames(page)
  assert.deepEqual(await shown(), [true, false, true, false])
  assert.deepEqual(await numbers(page), [0, 0])
  await keyboard.up('Control')
  await keyboard.press('Escape')
  await keyboard.press('Control+k')
  await page.waitForSelector('.palette-backdrop')
  await keyboard.press('Control+,')
  assert.deepEqual(await shown(), [true, false, false, true])
})
