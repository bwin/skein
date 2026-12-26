// What the queue-head tests share: reading the head and the rows, waiting for
// the session's state, sending, stopping a turn and holding a send. The page is
// on the real route with the stub CLI, opened with `liveIdle`.
import { card, field } from '../composer-page.mjs'
import { openCard } from '../unsent-page.mjs'
import { settle } from './page-probes.mjs'
import { openPage } from './page-watch.mjs'

export const RUNS = '1 queued · runs after the current turn'

export const head = (page) => page.locator('.composer-queue-summary')
/** The head's text once it has stayed the same for a few frames. */
export const settledHead = (page) =>
  settle(page, () => document.querySelector('.composer-queue-summary')?.textContent ?? null)
export const rows = (page) =>
  page.locator('.composer-queue-row').evaluateAll((all) =>
    all.map((row) => [row.dataset.group, row.querySelector('.composer-queue-text').textContent]),
  )

/** The session's state in the store, for waiting on it. */
export const waitForState = (page, id, wanted) =>
  page.waitForFunction(
    async ([key, want]) => {
      const { useSessionsStore } = await import('/src/sessions.ts')
      const { states, queues } = useSessionsStore.getState()
      const state = states[key] ?? {}
      const queue = queues[key] ?? []
      return (
        state.status === want.status &&
        Boolean(state.requesting) === want.requesting &&
        queue.length === want.queued &&
        !queue.some((item) => item.state === 'sending')
      )
    },
    [id, wanted],
  )

export async function submit(page, text) {
  await field(page).fill(text)
  await field(page).press('Control+Enter')
  await page.waitForFunction(() => document.querySelector('.composer-input').value === '')
}

/** Every text the head shows from now on, in order; '(none)' while there is no head. */
export const recordHead = (page) =>
  page.evaluate(() => {
    window.heads = []
    const note = () => {
      const text = document.querySelector('.composer-queue-summary')?.textContent ?? '(none)'
      if (window.heads.at(-1) !== text) window.heads.push(text)
    }
    new MutationObserver(note).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    })
    note()
  })
export const heads = (page) => page.evaluate(() => window.heads)

export async function stopTurn(page) {
  await page.getByRole('button', { name: /^Prompt options/ }).click()
  await page.getByRole('menuitem', { name: /stop turn/ }).click()
}

/** Hold `text` from the send menu: a paused row. */
export async function queuePaused(page, text) {
  await field(page).fill(text)
  await page.getByRole('button', { name: /^Prompt options/ }).click()
  await page.getByRole('menuitem', { name: /queue paused/ }).click()
  await page.locator('[data-group="paused"]').waitFor()
}

/**
 * The session with a live process whose first turn has ended, the card open.
 * `ui` is the object of `useFixtureBrowser()`; `index` picks a fixture session,
 * `null` a new one, born from the draft by its first send.
 * `refused`: the page expects the refused send of `refusedSendScene`.
 */
export async function liveIdle(ui, t, index, { width = 1440, refused = false } = {}) {
  const fixed = index === null ? null : ui.fixture.sessions[index].id
  const page = await openPage(t, ui.browser, fixed ? `${ui.fixture.url}?session=${fixed}` : ui.fixture.url, {
    width,
    calls: true,
    allow: refused ? [/status of 500/] : [],
  })
  await card(page).waitFor()
  await openCard(page)
  await submit(page, 'start the process')
  await page.getByText('You said: start the process').first().waitFor()
  const id = fixed ?? (await page.evaluate(() => new URLSearchParams(location.search).get('session')))
  await waitForState(page, id, { status: 'active', requesting: false, queued: 0 })
  return { page, id }
}

export const refuse = (route) => route.fulfill({ status: 500, json: { error: 'refused by the test' } })

/** Hold the next POST of a send in the page until `release()`; `reply` answers it then. */
export async function holdNextSend(page, id, reply) {
  let release
  const released = new Promise((done) => (release = done))
  await page.route(
    `**/api/sessions/${id}/send`,
    async (route) => {
      await released
      await reply(route)
    },
    { times: 1 },
  )
  const posted = page.waitForRequest((request) => request.url().endsWith(`/${id}/send`))
  return { posted, release }
}
