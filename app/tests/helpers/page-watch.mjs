// The one way a Playwright test opens a page: a fresh browser context, watched
// for console errors and page errors, and failing the test on any of them.
//
//   const page = await openPage(t, browser, fixture.url, { width: 800 })
//   const page = await openPage(t, browser, url, { allow: [/status of 503/] })
//
// The check runs when the test ends (`t.after`). `page.watch.problems()` reads
// what was seen so far and `page.watch.check()` asserts it at any moment.
import assert from 'node:assert/strict'
import { recordApiCalls } from './api-calls.mjs'

/**
 * Console errors that never fail a test. Each entry says why it is not a fault
 * of the app. Keep this list short: a message for one test goes in its `allow`.
 * (Empty: none of the pages measured so far logs anything that is not the app's.)
 * @type {{ pattern: RegExp, reason: string }[]}
 */
export const IGNORED = []

const ignored = (text) => IGNORED.some(({ pattern }) => pattern.test(text))

/**
 * Watch `page` from now on; fail `t` when it ends with a problem.
 * - `allow`: patterns of single messages this test expects (say why at the call).
 * - `offline`: also fail on a request to `/api/` or to another origin than
 *   `origin` (data: and blob: URLs are local). For mock and story pages.
 */
export function watchPage(t, page, { allow = [], offline = false, origin = '' } = {}) {
  const seen = []
  const note = (kind, text) => {
    if (kind !== 'request' && (ignored(text) || allow.some((pattern) => pattern.test(text)))) return
    seen.push(`${kind}: ${text}`)
  }
  page.on('pageerror', (error) => note('pageerror', error.stack ?? error.message))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    // "Failed to load resource" names no URL in its text; its location does.
    const where = message.location()?.url
    note('console', where ? `${message.text()} (${where})` : message.text())
  })
  if (offline) {
    page.on('request', (request) => {
      const url = new URL(request.url())
      if (['data:', 'blob:'].includes(url.protocol)) return
      if (url.pathname.startsWith('/api/') || (origin && url.origin !== origin)) note('request', url.href)
    })
  }
  const watch = {
    problems: () => [...seen],
    check: () => assert.deepEqual(seen, [], 'no console error, page error or forbidden request'),
  }
  t.after(() => watch.check())
  return watch
}

/**
 * Open `url` in a new context of `browser` and watch it (see `watchPage`).
 * Options: `width`, `height` (default 1440 × 900), `reducedMotion` (default
 * 'reduce'), `stored` (localStorage items written once, before the first app
 * script; a reload keeps what the app wrote), `ready` (a selector to wait for
 * after loading), `calls` (true: record the session API calls from the first
 * request on, as `page.calls`; see api-calls.mjs), `allow`, `offline`.
 * Returns the page, with `page.watch`.
 */
export async function openPage(t, browser, url, options = {}) {
  const { width = 1440, height = 900, reducedMotion = 'reduce', stored, ready, calls, ...watching } = options
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion })
  // `t.after` hooks run in the order they were added, and a failing one stops
  // the rest: close the context first, then check what the watcher saw.
  t.after(() => context.close())
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  page.watch = watchPage(t, page, { origin: new URL(url).origin, ...watching })
  if (calls) page.calls = recordApiCalls(page)
  if (stored) await page.addInitScript(seedOnce, stored)
  await page.goto(url)
  if (ready) await page.waitForSelector(ready, { state: 'attached' })
  return page
}

/** Runs in the page: write `items` into localStorage on the first load only. */
function seedOnce(items) {
  const mark = 'skein-test-seeded'
  if (sessionStorage.getItem(mark) !== null) return
  sessionStorage.setItem(mark, 'yes')
  Object.entries(items).forEach(([key, value]) => localStorage.setItem(key, value))
}
