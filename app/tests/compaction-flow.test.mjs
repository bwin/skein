// Compaction started by the user's click on the real `?session=` route: the
// context popover writes `/compact` into the prompt, the user sends it, and the
// strip above the composer and the seam at the end of the transcript follow the
// turn through requested, working, done or failed. The stub CLI cannot produce
// a compact boundary, so `/send` is answered here (no process starts) and the
// turn's frames are pushed into the page's event handler, as the server would
// send them. The fixture session `compaction` and its done seam are covered by
// transcript-blocks.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { card, field } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { openCard, send } from './unsent-page.mjs'

const ui = useFixtureBrowser()

const ID = 'f0e1d2c3-0000-4000-8000-000000000001'
const PUT = 'Put /compact in the composer to compact the session'

let revision = 100
const stateOf = (status, requesting) => ({
  sessionId: ID,
  status,
  requesting,
  revision: (revision += 1),
  updatedAt: Date.now(),
  stderr: [],
})

/** One frame of the event stream, handled as the page handles the server's. */
const push = (page, frame) =>
  page.evaluate(async (raw) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    const { handleMessage } = await import('/src/sessions/messages.ts')
    handleMessage(useSessionsStore, raw)
  }, JSON.stringify(frame))

const pushState = (page, status, requesting) =>
  push(page, { kind: 'state', state: stateOf(status, requesting) })

let serial = 0
const pushEvent = (page, event) =>
  push(page, {
    kind: 'event',
    sessionId: ID,
    t: Date.now(),
    event: {
      parent_tool_use_id: null,
      session_id: ID,
      uuid: `00000000-0000-4000-8000-9${String((serial += 1)).padStart(11, '0')}`,
      ...event,
    },
  })

const BOUNDARY = {
  type: 'system',
  subtype: 'compact_boundary',
  content: 'Conversation compacted',
  compactMetadata: { trigger: 'manual', preTokens: 52000, postTokens: 4000, durationMs: 9000 },
}
const RESULT = { type: 'result', subtype: 'success', is_error: false, result: 'done', num_turns: 1 }

/**
 * The session, its composer and a `/send` that the test answers. The real
 * server answers with the turn under way (`busy`); an idle answer keeps the
 * request in its requested phase until the test pushes the turn's state.
 */
async function openSession(t, { busy = false } = {}) {
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${ID}`, { calls: true })
  await card(page).waitFor()
  await page.route(`**/api/sessions/${ID}/send`, (route) =>
    route.fulfill({ json: { state: busy ? stateOf('working', true) : stateOf('active', false) } }),
  )
  // The page reads the applied settings of the process it is told is running.
  await page.route(`**/api/sessions/${ID}/settings`, (route) =>
    route.fulfill({ json: { applied: { model: null, effort: null } } }),
  )
  return page
}

/** Open the context popover with a click and press its compact button. */
async function compactFromPopover(page) {
  await page.locator('.composer-context .context-status').click()
  await page.getByRole('button', { name: PUT }).click()
  await page.locator('.context-pop').waitFor({ state: 'detached' })
}

/** What the strip says and every seam in the transcript: [phase, trigger, title, meta]. */
const look = (page) =>
  page.evaluate(() => ({
    strip: document.querySelector('[data-compaction-strip]')?.getAttribute('aria-label') ?? null,
    seams: [...document.querySelectorAll('.transcript-scroll .compaction-seam')].map((seam) => [
      seam.dataset.compactionSeam,
      seam.dataset.compactionTrigger,
      seam.querySelector('.compaction-seam-title').textContent,
      seam.querySelector('.compaction-seam-meta')?.textContent.replace(/\s+/g, ' ').trim() ?? '',
    ]),
  }))

const stripIn = (page, phase) =>
  page.locator(`[data-compaction-strip="${phase}"]`).waitFor()

const sentTexts = (page) => page.calls.bodies('/send').map(({ text }) => text)
/** Resolves when the page posts `text` to `/send`; call it before the action. */
const sendOf = (page, text) =>
  page.waitForRequest((request) => request.url().endsWith('/send') && request.postDataJSON()?.text === text)

/** The prompt tokens of the session's last request, read from its fixture. */
const LAST = '~14k last context'
const QUIET = 'the next turn compacts older context'
const DONE_NOTE = 'older turns summarised · transcript kept'
/** The numbers of BOUNDARY as the seam prints them. */
const DONE_META = '52k in · 4k out · 48k dropped · 92.3% · 9.0s'
const TITLE = {
  requested: 'Compaction requested',
  working: 'Compacting conversation',
  done: 'Context compacted',
  failed: 'Compaction did not complete',
}

/** Wait for the strip of `phase`, then the strip says `note` and the one seam is of that phase. */
async function expectPhase(page, phase, note, meta) {
  await stripIn(page, phase)
  assert.deepEqual(await look(page), {
    strip: `${TITLE[phase]}. ${note}`,
    seams: [[phase, phase === 'done' ? BOUNDARY.compactMetadata.trigger : 'manual', TITLE[phase], meta]],
  })
}

test('the popover compact button writes /compact under the text already typed and sends nothing', async (t) => {
  const page = await openSession(t)
  await openCard(page)
  await field(page).fill('keep this line')
  await compactFromPopover(page)
  assert.equal(await field(page).inputValue(), 'keep this line\n/compact')
  assert.deepEqual(await look(page), { strip: null, seams: [] })
  assert.deepEqual(page.calls.named(/./), [], 'the click only writes the command')
})

test('a /compact sent from the popover: requested, working, then the boundary makes it done', async (t) => {
  const page = await openSession(t)
  await compactFromPopover(page)
  assert.equal(await field(page).inputValue(), '/compact')
  await openCard(page)
  await send(page)

  await expectPhase(page, 'requested', QUIET, LAST)
  assert.deepEqual(sentTexts(page), ['/compact'])

  await pushState(page, 'working', true)
  await expectPhase(page, 'working', 'summarising older turns', LAST)

  await pushEvent(page, BOUNDARY)
  await stripIn(page, 'done')
  await pushEvent(page, RESULT)
  await pushState(page, 'active', false)
  await expectPhase(page, 'done', DONE_NOTE, DONE_META)
  assert.deepEqual(sentTexts(page), ['/compact'], 'nothing else was sent')
})

test('a /compact turn that ends without a boundary fails; the next prompt clears the strip', async (t) => {
  const page = await openSession(t)
  await compactFromPopover(page)
  await openCard(page)
  await send(page)
  await stripIn(page, 'requested')
  await pushState(page, 'working', true)
  await stripIn(page, 'working')

  await pushEvent(page, RESULT)
  await expectPhase(page, 'failed', 'the turn ended without a compact boundary', `${LAST} · context unchanged`)

  await pushState(page, 'active', false)
  await field(page).fill('go on')
  const posted = sendOf(page, 'go on')
  await send(page)
  await posted
  await page.locator('[data-compaction-strip]').waitFor({ state: 'detached' })
  assert.deepEqual(await look(page), { strip: null, seams: [] })
  assert.deepEqual(sentTexts(page), ['/compact', 'go on'])
})

test('a /compact sent during a turn waits in the queue and goes out when the turn ends', async (t) => {
  const page = await openSession(t)
  await pushState(page, 'working', true)
  await compactFromPopover(page)
  await openCard(page)
  await send(page)

  await expectPhase(page, 'requested', '1 queued · waits for the turn to finish', `${LAST} · 1 queued`)
  assert.deepEqual(sentTexts(page), [], 'held while the turn runs')

  // The turn ends as the server says it: idle, then its result.
  const posted = sendOf(page, '/compact')
  await pushState(page, 'active', false)
  await pushEvent(page, RESULT)
  await posted
  await page.waitForFunction(() => !document.querySelector('.composer-queue-row'))
  assert.deepEqual(sentTexts(page), ['/compact'])
  await expectPhase(page, 'requested', QUIET, LAST)

  await pushState(page, 'working', true)
  await expectPhase(page, 'working', 'summarising older turns', LAST)
  await pushEvent(page, BOUNDARY)
  await expectPhase(page, 'done', DONE_NOTE, DONE_META)
})

/** Queue `/compact` behind a running turn by the popover's click and a send. */
async function queueCompact(page) {
  await pushState(page, 'working', true)
  await compactFromPopover(page)
  await openCard(page)
  await send(page)
  await stripIn(page, 'requested')
}

test('cancelling the queued /compact row takes the strip and the seam away', async (t) => {
  const page = await openSession(t)
  await queueCompact(page)
  await page.locator('.composer-queue-text').hover()
  await page.getByRole('button', { name: /^Cancel queued/ }).click()
  await page.locator('[data-compaction-strip]').waitFor({ state: 'detached' })
  assert.deepEqual(await look(page), { strip: null, seams: [] })
  assert.deepEqual(sentTexts(page), [])
})

// The server answers a send with the turn under way. The page clock stands
// still from just before the send, so what moves the phase is known.
async function sendBusy(t) {
  const page = await openSession(t, { busy: true })
  await compactFromPopover(page)
  await openCard(page)
  const now = Date.now()
  await page.clock.install({ time: now })
  await page.clock.pauseAt(now + 1_000)
  await send(page)
  await expectPhase(page, 'requested', QUIET, LAST)
  return page
}

test('a busy /compact turn is working as soon as its first assistant event arrives', async (t) => {
  const page = await sendBusy(t)
  await pushEvent(page, {
    type: 'assistant',
    message: { id: 'msg_compact', type: 'message', role: 'assistant', content: [{ type: 'text', text: 'summarising' }] },
  })
  await expectPhase(page, 'working', 'summarising older turns', LAST)
})

test('a busy /compact turn without any event is working after 900 ms', async (t) => {
  const page = await sendBusy(t)
  await page.clock.runFor(899)
  assert.equal((await look(page)).strip, `${TITLE.requested}. ${QUIET}`, 'still requested at 899 ms')
  await page.clock.runFor(1)
  await expectPhase(page, 'working', 'summarising older turns', LAST)
})
