// The two rails on the real route, over the fixture server (stub CLI): the
// draft row of the session list is the row of the session it becomes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'

const ui = useFixtureBrowser()

const ROWS = '.session-list .session-row'

test('the draft row stays the same element when the first prompt makes it a session', async (t) => {
  // The watcher fails the test on any console error, React's duplicate-key warning included.
  const page = await openPage(t, ui.browser, ui.fixture.url)
  await page.waitForSelector('.session-row.is-draft')
  assert.equal(await page.locator('.session-row.is-draft').count(), 1)
  const before = await page.locator(ROWS).count()

  // Mark the draft row's element, and watch the list while the send is in flight.
  await page.evaluate((base) => {
    const list = document.querySelector('.session-list')
    const draft = list.querySelector('.session-row.is-draft')
    draft.dataset.probe = 'draft-row'
    const log = (window.__rows = { max: 0, extraSince: 0, extraMs: 0, removedProbe: false, base })
    const sample = () => {
      const count = list.querySelectorAll('.session-row').length
      log.max = Math.max(log.max, count)
      if (count > log.base && !log.extraSince) log.extraSince = performance.now()
      if (count <= log.base && log.extraSince && !log.extraMs) log.extraMs = performance.now() - log.extraSince
      if (!draft.isConnected) log.removedProbe = true
    }
    new MutationObserver(sample).observe(list, { childList: true, subtree: true })
    
  }, before)

  await page.evaluate(async () => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    const store = useSessionsStore.getState()
    store.updateDraft({ cwd: store.sessions.find((s) => s.project === 'orchard').cwd })
  })
  await page.locator('.composer-input').fill('first prompt')
  await page.keyboard.press('Control+Enter')
  await page.waitForFunction(() => !document.querySelector('.session-row.is-draft'))
  await page.waitForFunction(() => new URLSearchParams(location.search).has('session'))

  const probe = page.locator('[data-probe="draft-row"]')
  assert.equal(await probe.count(), 1, 'the marked element is still in the list')
  assert.equal(await probe.evaluate((element) => element.isConnected), true)
  assert.equal(await probe.evaluate((element) => element.classList.contains('is-draft')), false)
  assert.notEqual(await probe.locator('.session-status-word').textContent(), 'not started')
  assert.equal(await page.locator(ROWS).count(), before, 'one row for the new session, none left over')
  const log = await page.evaluate(() => window.__rows)
  assert.equal(log.removedProbe, false, 'the draft row was never removed from the page')
  t.diagnostic(`most rows at once while sending: ${log.max} (before: ${before}); the extra row lived ${Math.round(log.extraMs)} ms`)
})

test('the active count goes by status: a working session that is stopping still counts', async (t) => {
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: ROWS })
  const foot = () => page.locator('.session-rail-foot span').first().textContent()
  const active = Number.parseInt(await foot(), 10)
  await page.evaluate(async () => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    const { sessions, states } = useSessionsStore.getState()
    const id = sessions.find((s) => (states[s.id]?.status ?? s.status) === 'idle').id
    useSessionsStore.setState({
      states: { ...states, [id]: { ...states[id], sessionId: id, status: 'working', stopping: true, requesting: false } },
    })
  })
  assert.equal(await foot(), `${active + 1} active`)
  assert.equal(await page.locator('.session-row .session-status-word', { hasText: 'stopping' }).count(), 1)
})

for (const width of [1440, 800, 480]) {
  test(`the open session list has its hide toggle at ${width}`, async (t) => {
    const page = await openPage(t, ui.browser, ui.fixture.url, { width, ready: '.session-rail, [aria-label="Show session list"]' })
    // Up to 1100px the list is a drawer; open it the way a user does.
    const show = page.locator('[aria-label="Show session list"]')
    if (await show.count()) await show.first().click()
    const toggle = page.locator('.session-rail-head [aria-label="Hide session list"]')
    await toggle.waitFor({ state: 'visible' })
    const box = await toggle.boundingBox()
    t.diagnostic(`${width}: toggle box ${JSON.stringify(box)}`)
    assert.deepEqual([Math.round(box.width), Math.round(box.height)], [24, 24])
    const head = await page.locator('.session-rail-head').boundingBox()
    assert.ok(box.x >= head.x && box.x + box.width <= head.x + head.width, 'inside the head')
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true')
    await toggle.click()
    await page.waitForFunction(() => {
      const rail = document.querySelector('.session-rail')
      return !rail || rail.getBoundingClientRect().right <= 0
    })
  })
}

// The palette row and the rail row of one session show the same dot: same
// classes, same computed colours, same pulse, in every status the store holds.
// No animated value is read: the look is read with motion reduced (the pulse's
// halo is then still), and the pulse itself by its animation's declaration.
const DOT_STATES = [
  { label: 'on disk', state: { status: 'idle' } },
  { label: 'starting', state: { status: 'starting' } },
  { label: 'active', state: { status: 'active' } },
  { label: 'working', state: { status: 'working', requesting: true } },
  { label: 'stopping', state: { status: 'working', stopping: true } },
  { label: 'stopped', state: { status: 'exited' } },
  { label: 'error', state: { status: 'error' } },
]

test('the palette and the session list show the same dot for the same session, in every state', async (t) => {
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: ROWS })
  const title = await page.evaluate(async () => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    const { sessions } = useSessionsStore.getState()
    const found = sessions.find((s) => sessions.filter((o) => o.title === s.title).length === 1)
    window.__dotId = found.id
    return found.title
  })
  await page.keyboard.press('Control+k')
  await page.keyboard.type('@')
  await page.waitForSelector('.palette-row.is-session')

  const dot = (selector) => page.locator(selector).filter({ hasText: title }).locator('.ui-status-dot')
  /** The still look (motion reduced), then the declared pulse (motion allowed). */
  const look = async (selector) => {
    const still = await dot(selector).evaluate((element) => {
      const css = getComputedStyle(element)
      return {
        className: element.className,
        width: css.width,
        height: css.height,
        background: css.backgroundColor,
        border: css.borderTopColor,
        shadow: css.boxShadow,
        opacity: css.opacity,
      }
    })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    const pulse = await dot(selector).evaluate((element) => {
      const css = getComputedStyle(element)
      return [css.animationName, css.animationDuration, css.animationTimingFunction, css.animationIterationCount]
    })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    return { ...still, pulse }
  }

  for (const { label, state } of DOT_STATES) {
    await page.evaluate(async (next) => {
      const { useSessionsStore } = await import('/src/sessions.ts')
      const id = window.__dotId
      const { states } = useSessionsStore.getState()
      useSessionsStore.setState({
        states: { ...states, [id]: { sessionId: id, revision: 1, updatedAt: 1, stderr: [], ...next } },
      })
    }, state)
    const rail = await look(`.session-list .session-row`)
    const palette = await look('.palette-row.is-session')
    assert.deepEqual(palette, rail, `${label}: the palette dot is the rail dot`)
    assert.equal(
      await page.locator('.palette-row.is-session').filter({ hasText: title }).locator('.session-dot').count(),
      0,
      `${label}: no private dot class in the palette`,
    )
  }
  const working = await look('.palette-row.is-session')
  assert.equal(working.className.includes('ui-status-dot--error'), true, 'the last state drawn was error')
})

test('the palette dot sits where the old dot sat: 7px, first line of the row', async (t) => {
  for (const width of [1440, 800, 480]) {
    const page = await openPage(t, ui.browser, ui.fixture.url, { width, ready: '.composer-input' })
    await page.keyboard.press('Control+k')
    await page.keyboard.type('@')
    await page.waitForSelector('.palette-row.is-session')
    const row = page.locator('.palette-row.is-session').first()
    const dot = row.locator('.ui-status-dot')
    const [rowBox, dotBox, titleBox] = await Promise.all([
      row.boundingBox(),
      dot.boundingBox(),
      row.locator('.palette-session-title').boundingBox(),
    ])
    t.diagnostic(`${width}: dot ${JSON.stringify(dotBox)} row ${JSON.stringify(rowBox)}`)
    assert.deepEqual([Math.round(dotBox.width), Math.round(dotBox.height)], [7, 7])
    assert.ok(dotBox.y - rowBox.y <= 16, 'the dot is on the title line')
    assert.ok(dotBox.x + dotBox.width <= titleBox.x, 'the dot is left of the title')
  }
})
