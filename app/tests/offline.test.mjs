// The server goes away and comes back while the app is open: the offline
// screen, a draft and a conversation. Real route, fixture server.
import test, { after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { startFixtureServer } from '../scripts/serve-fixture.mjs'
import { chipNames, field, pasteFiles, png, SESSION } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { frames, sessionStarts, settle } from './helpers/page-probes.mjs'
import {
  box, kept, openApp, pill, quiet, record, remember, sameDocument, shown, startProxy, stopClock,
} from './offline-page.mjs'

const SIZES = [[1440, 900], [800, 1000], [480, 900]]
const LABEL = 'session api unavailable'
const NOTE = 'skein cannot reach its local server. No session can be read or started until it runs again. skein tries to reconnect every few seconds.'
const RETRY = '.shell-main .app-state .btn'
const state = (page) => page.locator('.shell-main .app-state')

const ui = useFixtureBrowser()
let proxy

// A root `before` here would run before the fixture is there; a test runs after.
beforeEach(async () => {
  proxy ??= await startProxy(ui.fixture.url)
  proxy.mend()
})
after(() => proxy?.close())

const REFUSED = /refused$/
/** What the browser logs for a request the proxy cut, refused or found no server for. */
const CUT = /^Failed to load resource: net::ERR_(EMPTY_RESPONSE|INCOMPLETE_CHUNKED_ENCODING|CONNECTION_REFUSED) /
/** The app behind the proxy; most of these tests cut it. */
const open = (t, url, options) => openApp(t, ui.browser, url, { allow: [CUT], ...options })
const streams = (page) => page.evaluate(() => window.streams)

const post = async (path, body) => {
  const response = await fetch(new URL(`api/sessions/${path}`, ui.fixture.url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  assert.equal(response.status, 200, await response.text())
}
/**
 * Wait until the server itself has `text` in the session, read from Node through
 * the fixture's own address (the proxy may be cut). A poll with a deadline.
 */
async function answered(text) {
  const deadline = Date.now() + 15_000
  for (;;) {
    const response = await fetch(new URL(`api/sessions/${SESSION}`, ui.fixture.url))
    if ((await response.text()).includes(text)) return
    assert.ok(Date.now() < deadline, `the server has "${text}" within 15 s`)
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}
const replies = (page, text) =>
  page.waitForFunction((needle) => document.querySelector('.transcript')?.textContent.includes(needle), text)
const inside = (pane, part) =>
  part.x >= pane.x && part.right <= pane.right && part.y >= pane.y && part.bottom <= pane.bottom

test('gone at page load: the offline screen, and the app comes back by itself', async (t) => {
  proxy.cut()
  const page = await open(t, `${proxy.url}?session=${SESSION}`, { clock: true })
  await state(page).waitFor()
  // Nothing could be read: no count, not "0".
  assert.equal(await page.locator('.topbar-count').textContent(), '— sessions')
  assert.equal(await page.locator('.session-rail-sub').innerText(), 'all projects · — on disk')
  assert.equal(await page.locator('.state-title').innerText(), LABEL.toUpperCase())
  assert.equal(await page.locator('.state-note').innerText(), NOTE)
  assert.equal(
    await page.locator('.session-list .ui-empty-state-title').innerText(),
    'The sessions cannot be read right now.',
  )
  await remember(page, ['.shell-main .app-state', RETRY])
  for (const [width, height] of SIZES.toReversed()) {
    await page.setViewportSize({ width, height })
    const pane = await box(page, '.shell-main')
    for (const part of ['.state-title', '.state-note', RETRY]) {
      const at = await box(page, part)
      t.diagnostic(`${width} ${part} ${JSON.stringify(at)} in ${JSON.stringify(pane)}`)
      assert.ok(inside(pane, at), `${part} is in the pane at ${width}`)
    }
  }
  await record(page)
  // The clock stands still: each attempt comes from time run on here, or from the button.
  await stopClock(page)
  await page.waitForFunction(() => window.fetching === 0)
  proxy.taken()
  const attempts = async (ms) => {
    await quiet(page, ms)
    return proxy.taken()
  }
  const ONE = ['GET /api/sessions refused']
  // One attempt by the button, then two of its own, each three seconds after the
  // last (the button sets the time of the next): the screen stays as it is.
  await page.locator(RETRY).click()
  assert.deepEqual(await attempts(0), ONE, 'one by the button')
  for (const which of ['first', 'second']) {
    assert.deepEqual(await attempts(2999), [], `${which}: none before three seconds`)
    assert.deepEqual(await attempts(1), ONE, `${which}: one after three seconds`)
  }
  assert.deepEqual(await shown(page), [`${LABEL} | ${LABEL}`])
  assert.deepEqual(await kept(page), [['.shell-main .app-state', 1, true], [RETRY, 1, true]])

  proxy.mend()
  await page.clock.resume()
  await replies(page, 'orchard')
  await pill(page, 'local · connected')
  assert.equal(await sameDocument(page), true)
  // Past the time of the next attempt, and everything it would have asked is answered.
  const running = await streams(page)
  await quiet(page, 3500)
  assert.equal(await streams(page), running, 'no second stream')
  assert.equal(proxy.taken().filter((call) => call.endsWith('/events')).length, 1, 'one stream')
})

test('a draft opened without a server can be sent once it is there', async (t) => {
  proxy.cut()
  const page = await open(t, proxy.url)
  await state(page).waitFor()
  const cwd = page.locator('.draft-cwd-field input')
  assert.equal(await cwd.inputValue(), '')
  await remember(page, ['.draft-cwd-field input', '.composer-input'])
  const { sessions } = await (await fetch(new URL('api/sessions', ui.fixture.url))).json()
  const orchard = sessions.find((session) => session.cwd.endsWith('orchard')).cwd
  await cwd.fill(orchard)
  proxy.mend()
  await state(page).waitFor({ state: 'detached' })
  assert.equal(await cwd.inputValue(), orchard)
  assert.deepEqual((await kept(page)).map(([, , same]) => same), [true, true])
  await page.locator('.composer-card').click()
  await field(page).fill('first words')
  await page.keyboard.press('Control+Enter')
  await replies(page, 'You said: first words')
})

for (const [width, height] of SIZES) {
  test(`gone with a draft open at ${width}: the message, and nothing of the draft is lost`, async (t) => {
    const page = await open(t, proxy.url, { width, height })
    await pill(page, 'local · connected')
    const cwd = page.locator('.draft-cwd-field input')
    await field(page).click()
    await page.keyboard.type('a prompt that must stay')
    await pasteFiles(page, [png('shot.png', 2000)])
    await page.locator('.attachment-chip.is-ready').waitFor()
    await field(page).focus()
    const parts = ['.composer-card', '.composer-input', '.draft-cwd-field input', '.shell-main .ui-empty-state', '.attachment-chip', '.session-head']
    await remember(page, parts)
    const before = await Promise.all(['.composer-card', '.draft-cwd-bar', '.draft-transcript-scroll'].map((part) => box(page, part)))
    const listed = await page.locator('.topbar-count').innerText()
    assert.match(listed, /^[1-9]\d* sessions?$/i)

    proxy.cut()
    await state(page).waitFor()
    // What was read before the break is still counted.
    assert.equal(await page.locator('.topbar-count').innerText(), listed)
    await page.keyboard.type(' and grows')
    // Through at least one attempt that fails, nothing changes.
    await record(page)
    proxy.taken()
    await proxy.until(REFUSED)
    // The proxy logs the call before it refuses it: wait until the page has its answer.
    await page.waitForFunction(() => window.fetching === 0)
    await frames(page)
    t.diagnostic(`${width} while down: ${proxy.taken()}`)
    assert.deepEqual(await shown(page), [`${LABEL} | ${LABEL}`])
    assert.deepEqual(await kept(page), parts.map((part) => [part, 1, true]))
    assert.equal(await page.locator('.shell-main .ui-empty-state').isVisible(), false)
    assert.equal(await page.locator('.composer-inline-error').count(), 0)
    const [card, bar, area] = await Promise.all(['.composer-card', '.draft-cwd-bar', '.draft-transcript-scroll'].map((part) => box(page, part)))
    assert.deepEqual([card, bar, area], before, 'the message moves nothing')
    const free = { ...area, bottom: card.y }
    for (const part of ['.state-title', '.state-note', RETRY]) {
      const at = await box(page, part)
      t.diagnostic(`${width} ${part} ${JSON.stringify(at)} in ${JSON.stringify(free)}`)
      assert.ok(inside(free, at), `${part} is in the empty area above the composer`)
    }

    // The working directory stays usable, and a send keeps the prompt.
    // Leaving the prompt folds the composer, as always; a click opens it.
    await cwd.fill('C:\\somewhere')
    await page.locator('.composer-card').click()
    await field(page).click()
    await page.keyboard.press('Control+Enter')
    const refused = page.locator('.composer-inline-error')
    await refused.waitFor()
    assert.equal(await refused.innerText(), 'skein cannot reach its local server.')
    assert.equal(await field(page).inputValue(), 'a prompt that must stay and grows')
    assert.deepEqual(await chipNames(page), ['shot.png'])
    await page.waitForFunction(() => document.activeElement?.matches('.composer-input'))

    proxy.mend()
    await state(page).waitFor({ state: 'detached' })
    assert.equal(await page.locator('.shell-main .ui-empty-state').isVisible(), true)
    assert.equal(await refused.count(), 0)
    assert.deepEqual(await kept(page), parts.map((part) => [part, 1, true]))
    assert.equal(await field(page).inputValue(), 'a prompt that must stay and grows')
    assert.equal(await cwd.inputValue(), 'C:\\somewhere')
    assert.deepEqual(await chipNames(page), ['shot.png'])
    assert.equal(await page.evaluate(() => document.activeElement?.matches('.composer-input')), true)
    assert.equal(await sameDocument(page), true)
  })
}

for (const [width, height] of SIZES) {
  test(`gone with a conversation open at ${width}: it stays, and gets what it missed`, async (t) => {
    const page = await open(t, `${proxy.url}?session=${SESSION}`, { width, height })
    await replies(page, 'orchard')
    await pill(page, 'local · connected')
    // The process runs on; only the page loses it.
    await post(`${SESSION}/send`, { text: `before ${width}` })
    await replies(page, `You said: before ${width}`)
    const scroller = page.locator('.transcript-scroll')
    const read = await scroller.evaluate((element) => {
      element.scrollTop = Math.round((element.scrollHeight - element.clientHeight) / 3)
      return [element.scrollTop, element.scrollHeight]
    })
    assert.ok(read[0] > 100, `there is something to scroll: ${read}`)
    await settle(page, (selector) => document.querySelector(selector).scrollTop, '.transcript-scroll')
    const parts = ['.transcript-scroll', '.transcript > *', '.transcript p', '.composer-input', '.session-head']
    await remember(page, parts)
    await record(page)

    proxy.cut()
    await pill(page, LABEL)
    assert.equal(await page.locator('.shell-main .app-state, .composer-inline-error').count(), 0)
    assert.ok((await kept(page)).every(([, , same]) => same))
    await post(`${SESSION}/send`, { text: `missed ${width}` })
    // The first turn is over before the second prompt: otherwise the session
    // rightly records both prompts before both replies.
    await answered(`You said: missed ${width}`)
    await post(`${SESSION}/send`, { text: `missed too ${width}` })
    proxy.taken()

    proxy.mend()
    await replies(page, `You said: missed too ${width}`)
    const after = await kept(page)
    t.diagnostic(`${width} rows ${JSON.stringify(after)}`)
    assert.ok(after.every(([, , same]) => same), 'the rows that were there are the same elements')
    assert.equal(await scroller.evaluate((element) => element.scrollTop), read[0])
    const text = await page.locator('.transcript').innerText()
    const said = text.match(new RegExp(`(You said: )?(before|missed|missed too) ${width}`, 'g'))
    const turns = ['before', 'missed', 'missed too'].map((part) => `${part} ${width}`)
    assert.deepEqual(said, turns.flatMap((part) => [part, `You said: ${part}`]), 'each once, in order')
    assert.deepEqual(await shown(page), ['local · connected | ', `${LABEL} | `, 'local · connected | '])
    const calls = proxy.taken()
    t.diagnostic(`${width} calls around the return: ${calls.join(', ')}`)
    assert.deepEqual(calls.filter((call) => call.startsWith('POST')), [])
  })
}

test('the button reconnects at once', async (t) => {
  const page = await open(t, proxy.url, { clock: true })
  await pill(page, 'local · connected')
  await page.locator('.draft-discard').click()
  await page.waitForSelector('.session-home')
  proxy.cut()
  await state(page).waitFor()
  // The clock stands still: no attempt of its own can come, only the button's.
  await stopClock(page)
  proxy.mend()
  proxy.taken()
  const before = await streams(page)
  await page.locator(RETRY).click()
  await page.waitForSelector('.session-home')
  await quiet(page, 3500)
  assert.equal(await streams(page), before + 1, 'one stream, no second attempt')
  const opened = proxy.taken().filter((call) => call.endsWith('/events'))
  assert.deepEqual(opened, ['GET /api/sessions/events'], 'one stream, no second attempt')
})

test('the button in a draft gives the focus back to the prompt, unless it has moved on', async (t) => {
  const page = await open(t, proxy.url)
  await pill(page, 'local · connected')
  await field(page).click()
  await page.keyboard.type('kept')
  await pasteFiles(page, [png('shot.png', 2000)])
  await page.locator('.attachment-chip.is-ready').waitFor()
  const parts = ['.composer-card', '.composer-input', '.attachment-chip']
  await remember(page, parts)
  const cwd = page.locator('.draft-cwd-field input')
  const now = () =>
    page.evaluate(() => [document.activeElement?.className, document.querySelector('.composer-card').dataset.composerState])
  const pressWhileDown = async () => {
    proxy.cut()
    await state(page).waitFor()
    await page.locator(RETRY).click()
    await page.waitForFunction(() => document.activeElement?.textContent === 'Try again')
  }

  await pressWhileDown()
  proxy.mend()
  await page.keyboard.press('Enter')
  await state(page).waitFor({ state: 'detached' })
  await page.locator('.composer-card[data-composer-state="expanded"]').waitFor()
  await page.waitForFunction(() => document.activeElement !== document.body)
  assert.deepEqual(await now(), ['composer-input', 'expanded'])
  assert.deepEqual(await kept(page), parts.map((part) => [part, 1, true]))
  assert.deepEqual(await chipNames(page), ['shot.png'])
  await page.keyboard.type(' on')
  assert.equal(await field(page).inputValue(), 'kept on')

  await pressWhileDown()
  await cwd.focus()
  proxy.mend()
  await state(page).waitFor({ state: 'detached' })
  // The prompt would get the focus in the commit that removes the message.
  await frames(page)
  assert.equal(await cwd.evaluate((element) => element === document.activeElement), true)
})

test('a browser without an event stream: its own reason, and nothing to try', async (t) => {
  const init = () => delete window.EventSource
  // The proxy stays up: nothing is refused here.
  const page = await open(t, proxy.url, { init, clock: true, allow: [] })
  await state(page).waitFor()
  assert.equal(await page.locator('.state-note').innerText(), 'This browser does not support EventSource.')
  await page.locator('.draft-discard').click()
  await state(page).waitFor()
  // The list was read without a stream; the reason does not turn into the other one.
  assert.ok((await page.locator('.session-list .session-row').count()) > 0)
  assert.equal(await page.locator('.state-note').innerText(), 'This browser does not support EventSource.')
  assert.equal(await page.locator(RETRY).count(), 0)
  proxy.taken()
  await quiet(page, 3500)
  assert.deepEqual(proxy.taken(), [])
})

test('a server that starts again: no session works on, and nothing is started', async (t) => {
  const page = await open(t, `${proxy.url}?session=${SESSION}`)
  await replies(page, 'orchard')
  await post(`${SESSION}/send`, { text: 'last words' })
  await replies(page, 'You said: last words')
  const row = page.locator('.session-list .is-selected').first()
  await page.evaluate(async (id) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    const store = useSessionsStore.getState()
    useSessionsStore.setState({
      states: { ...store.states, [id]: { ...store.states[id], status: 'working', requesting: true } },
    })
    store.send(id, 'waits in the queue')
  }, SESSION)
  const queued = () =>
    page.evaluate(async (id) => {
      const { useSessionsStore } = await import('/src/sessions.ts')
      const { states, sessions, queues, mcpConsent } = useSessionsStore.getState()
      return {
        state: states[id]?.status ?? null,
        status: sessions.find((item) => item.id === id)?.status,
        queue: queues[id].map((item) => [item.text, item.state]),
        consent: mcpConsent,
      }
    }, SESSION)
  assert.equal((await queued()).state, 'working')
  assert.match(await row.innerText(), /working/i)

  const { port } = new URL(ui.fixture.url)
  await ui.fixture.stop()
  await pill(page, LABEL)
  proxy.taken()
  ui.fixture = await startFixtureServer({ port: Number(port) })
  await pill(page, 'local · connected')
  // The stream is back and its index is applied: the row says what the new
  // server knows. Anything a return would send or start comes no later.
  await page.waitForFunction(
    () => /on disk/i.test(document.querySelector('.session-list .is-selected')?.textContent ?? ''),
  )
  await frames(page)
  assert.equal(await sameDocument(page), true)
  assert.deepEqual(await queued(), {
    state: null,
    status: 'idle',
    queue: [['waits in the queue', 'queued']],
    consent: null,
  })
  assert.match(await row.innerText(), /on disk/i)
  assert.match(await page.locator('.transcript').innerText(), /You said: last words/)
  assert.deepEqual(proxy.taken().filter((call) => call.startsWith('POST')), [])
  assert.deepEqual(sessionStarts(ui.fixture), [], 'no Claude process')
})

test('a dev server that starts again reloads the page: the prompt is still there', async (t) => {
  // The server itself goes away, and Vite's client loses its socket.
  const vite = /^WebSocket connection to .* failed: .*net::ERR_(CONNECTION_REFUSED|SOCKET_NOT_CONNECTED) /
  const page = await open(t, ui.fixture.url, { reloads: true, allow: [CUT, vite] })
  await pill(page, 'local · connected')
  await page.locator('.composer-card').click()
  await page.keyboard.type('typed before')
  const { port } = new URL(ui.fixture.url)
  await ui.fixture.stop()
  await state(page).waitFor()
  await page.keyboard.type(' and while it was gone')
  ui.fixture = await startFixtureServer({ port: Number(port) })
  await page.waitForFunction(() => window.sameDocument !== true)
  await pill(page, 'local · connected')
  assert.equal(await field(page).inputValue(), 'typed before and while it was gone')
})
