// Turn footers on the real route, over the fixture server (stub CLI): what
// they show when a turn's data is missing, and that revealing one on hover or
// keyboard focus moves nothing (AGENTS.md, "Hover reveals never reflow").
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { frames } from './helpers/page-probes.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { openCard } from './unsent-page.mjs'

const MAIN_TURNS = 0
const EMPTY = 5
const ui = useFixtureBrowser()
const sessionUrl = (index) => new URL(`?session=${ui.fixture.sessions[index].id}`, ui.fixture.url).href

/** Each field of a footer by its class: its text, and whether it is a <time>. */
const fieldsOf = (footer) =>
  footer.evaluate((element) => {
    const fields = {}
    for (const name of ['provider', 'model', 'effort', 'duration', 'tps', 'cost', 'finish']) {
      const field = element.querySelector(`.turn-footer-${name}`)
      fields[name] = field.tagName === 'TIME' ? `<time ${field.getAttribute('datetime')}>` : field.textContent
    }
    return fields
  })

test('a turn read from disk shows an em dash for each figure it does not record', async (t) => {
  const page = await openPage(t, ui.browser, sessionUrl(MAIN_TURNS), { ready: '.turn-footer' })
  const footers = page.locator('.turn-footer')
  assert.equal(await footers.count(), 4)
  for (let index = 0; index < 4; index += 1) {
    assert.deepEqual(await fieldsOf(footers.nth(index)), {
      provider: 'claude',
      model: 'sonnet-5.5',
      effort: '—',
      duration: '—',
      tps: '—',
      cost: '—',
      finish: '—',
    })
  }
})

test('a turn the stub answered shows its duration, cost and finish time, and a dash only where it has none', async (t) => {
  const page = await openPage(t, ui.browser, sessionUrl(EMPTY), { ready: '.composer-card' })
  await openCard(page)
  await page.locator('.composer-input').fill('one short turn')
  await page.keyboard.press('Control+Enter')
  const footer = page.locator('.turn-footer')
  await page.locator('.turn-footer time.turn-footer-finish').waitFor({ state: 'attached' })
  assert.equal(await footer.count(), 1)
  const fields = await fieldsOf(footer)
  assert.match(fields.finish, /^<time \d{4}-\d\d-\d\dT[\d:.]+Z>$/)
  assert.deepEqual({ ...fields, finish: 'time' }, {
    provider: 'claude',
    model: 'sonnet-5.5',
    effort: '—',
    duration: '5ms',
    tps: '—',
    cost: '$0.00',
    finish: 'time',
  })
})

test('a turn whose assistant message names no real model shows an em dash for the model', async (t) => {
  const id = ui.fixture.sessions[EMPTY].id
  const at = (second) => `2026-11-26T09:00:0${second}.000Z`
  const turn = [
    { type: 'user', uuid: 'tc119-f1', timestamp: at(1), parent_tool_use_id: null, message: { role: 'user', content: 'Are you there?' } },
    {
      type: 'assistant',
      uuid: 'tc119-f2',
      timestamp: at(2),
      parent_tool_use_id: null,
      message: { id: 'msg_tc119_f2', role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: 'No response requested.' }], stop_reason: 'end_turn' },
    },
  ].map((event, index) => ({ t: index * 1000, event }))
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: '.session-row' })
  // The empty session's history, answered with one turn the CLI wrote itself.
  await page.route((url) => url.pathname === `/api/sessions/${id}`, async (route) =>
    route.fulfill({ json: { ...(await (await route.fetch()).json()), events: turn } }),
  )
  await page.goto(sessionUrl(EMPTY))
  await page.locator('.turn-footer').waitFor({ state: 'attached' })
  const fields = await fieldsOf(page.locator('.turn-footer'))
  assert.equal(fields.model, '—')
  assert.equal(fields.provider, 'claude')
  assert.equal(fields.effort, '—')
})

/** Boxes of the footer of turn 1, the list that holds it, the block after it, and the scroller's height. */
const geometry = (page) =>
  page.evaluate(() => {
    const footer = document.querySelector('.session-view-pane.is-main .turn-footer[data-turn="1"]')
    const round = (box) => [box.x, box.y, box.width, box.height].map((value) => Math.round(value * 100) / 100)
    // The footer sits in its half-turn's body (display: contents); the next block follows that body.
    const next = footer.parentElement.nextElementSibling
    const scroller = footer.closest('.transcript-scroll')
    return {
      revealed: footer.getAttribute('data-revealed'),
      footer: round(footer.getBoundingClientRect()),
      list: round(footer.closest('.entry-list').getBoundingClientRect()),
      next: `${next.className} ${round(next.getBoundingClientRect())}`,
      scroll: [scroller.scrollHeight, scroller.scrollTop, scroller.clientWidth],
    }
  })

for (const width of [1440, 800, 480]) {
  test(`at ${width} revealing a turn footer on hover or on keyboard focus moves no box`, async (t) => {
    const page = await openPage(t, ui.browser, sessionUrl(MAIN_TURNS), { width, ready: '.turn-footer' })
    const main = page.locator('.session-view-pane.is-main')
    // Bring turn 1 and the prompt after it into view; park the pointer outside the transcript.
    await main.locator('.text-user').nth(2).scrollIntoViewIfNeeded()
    await page.mouse.move(1, 1)
    await frames(page)
    const before = await geometry(page)
    assert.equal(before.revealed, 'false')
    assert.match(before.next, /^text-entry text-user /)

    const answer = main.locator('.assistant-turn-body .text-entry[data-turn="1"]').first()
    await answer.hover()
    await main.locator('.turn-footer[data-turn="1"][data-revealed="true"]').waitFor({ state: 'attached' })
    await frames(page)
    const hovered = await geometry(page)
    assert.deepEqual({ ...hovered, revealed: 'false' }, before, 'hover moved a box')
    assert.equal(await main.locator('.turn-footer[data-revealed="true"]').count(), 1, 'only the hovered turn')

    await page.mouse.move(1, 1)
    await main.locator('.turn-footer[data-turn="1"][data-revealed="false"]').waitFor({ state: 'attached' })
    // Keyboard: from the head of turn 0, Tab moves to the head of turn 1.
    // Focusing turn 0 may scroll it into view, so measure again from there.
    await main.locator('.assistant-turn-head[data-turn="0"]').focus()
    await frames(page)
    const resting = await geometry(page)
    assert.equal(resting.revealed, 'false')
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement.dataset.turn), '1')
    await main.locator('.turn-footer[data-turn="1"][data-revealed="true"]').waitFor({ state: 'attached' })
    await frames(page)
    const focused = await geometry(page)
    assert.deepEqual({ ...focused, revealed: 'false' }, resting, 'focus moved a box')

    await page.keyboard.press('Tab')
    await main.locator('.turn-footer[data-turn="1"][data-revealed="false"]').waitFor({ state: 'attached' })
  })
}
