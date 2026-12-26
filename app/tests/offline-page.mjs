// The real app in front of a server that can go away, for offline*.test.mjs.
// The page talks to a small proxy: cutting it ends the running event stream and
// refuses the API, while the page's own modules keep loading. The server behind
// it stays, or is stopped and started again on its port.
import http from 'node:http'
import { watchPage } from './helpers/page-watch.mjs'
import { listen } from './helpers/ui-harness.mjs'

const isApi = (url) => url.startsWith('/api/')

export async function startProxy(target) {
  const { hostname, port } = new URL(target)
  const open = new Set()
  const proxy = { down: false, calls: [] }
  const waiting = new Set()
  const server = http.createServer((request, response) => {
    if (isApi(request.url)) {
      proxy.calls.push(`${request.method} ${request.url}${proxy.down ? ' refused' : ''}`)
      for (const check of waiting) check()
      if (proxy.down) return request.socket.destroy()
      open.add(request.socket)
      response.once('close', () => open.delete(request.socket))
    }
    const { method, headers, url: path } = request
    const upstream = http.request({ hostname, port, path, method, headers }, (answer) => {
      response.writeHead(answer.statusCode, answer.headers)
      answer.pipe(response)
      answer.once('error', () => response.destroy())
    })
    upstream.once('error', () => request.socket.destroy())
    response.once('close', () => upstream.destroy())
    request.pipe(upstream)
  })
  await listen(server)
  return Object.assign(proxy, {
    url: `http://127.0.0.1:${server.address().port}/`,
    cut() {
      proxy.down = true
      for (const socket of open) socket.destroy()
    },
    mend() {
      proxy.down = false
    },
    /** API calls since the last look. */
    taken: () => proxy.calls.splice(0),
    /**
     * Wait until `count` calls since the last look match `pattern`, and return
     * the calls since the last look (without taking them). Fails after 15 s.
     */
    until: (pattern, count = 1) =>
      new Promise((resolve, reject) => {
        const deadline = AbortSignal.timeout(15_000)
        const check = () => {
          if (proxy.calls.filter((call) => pattern.test(call)).length < count) return
          waiting.delete(check)
          resolve([...proxy.calls])
        }
        deadline.addEventListener('abort', () => {
          waiting.delete(check)
          reject(new Error(`until ${pattern}: ${count} calls wanted, got ${proxy.calls.join(', ')}`))
        })
        waiting.add(check)
        check()
      }),
    close: () =>
      new Promise((resolve) => {
        server.close(resolve)
        server.closeAllConnections()
      }),
  })
}

/**
 * Every status the titlebar and the pane showed, one entry per change. Read on
 * each change of the page by a MutationObserver, which the page clock does not
 * hold back.
 */
function recordStates() {
  window.shown = []
  const look = () => {
    const now = [
      document.querySelector('.connection-pill')?.textContent ?? '',
      document.querySelector('.shell-main .app-state .state-title')?.textContent ?? '',
    ].join(' | ')
    if (window.shown.at(-1) !== now) window.shown.push(now)
  }
  new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true })
  look()
}

/** Runs in the page: count the event streams it opens and its fetches on the way. */
function countRequests() {
  window.streams = 0
  window.fetching = 0
  const { EventSource: Stream, fetch: get } = window
  if (Stream) {
    window.EventSource = class extends Stream {
      constructor(...args) {
        super(...args)
        window.streams += 1
      }
    }
  }
  window.fetch = (...args) => {
    window.fetching += 1
    const answer = get(...args)
    answer.finally(() => {
      window.fetching -= 1
    }).catch(() => {})
    return answer
  }
}

/**
 * Made by hand, as `openPage` does, because the socket route and `init` come
 * before the first load. `allow`: console messages of requests this test
 * refuses itself. `clock`: install Playwright's clock before the load.
 */
export async function openApp(t, browser, url, { width = 1440, height = 900, init, reloads = false, allow = [], clock = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' })
  t.after(() => context.close())
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  page.watch = watchPage(t, page, { allow })
  if (clock) await page.clock.install()
  await page.addInitScript(countRequests)
  // Vite's client reloads the page when its server comes back; a built app has
  // no such client. Its socket opens and stays silent, unless a test is about it.
  if (!reloads) await page.routeWebSocket(/.*/, () => {})
  if (init) await page.addInitScript(init)
  await page.goto(url)
  // Set on this document only: a reload would lose it.
  await page.evaluate(() => {
    window.sameDocument = true
  })
  return page
}

export const record = (page) => page.evaluate(recordStates)

/**
 * Stop the page's clock (open it with `clock: true`). It still runs while this
 * call is on its way, so it stops a little ahead; a timer due before then fires.
 */
export async function stopClock(page) {
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 250))
}

/**
 * Run the page's clock `ms` forward (open it with `clock: true`), firing every
 * timer due by then, and wait until each fetch the page started has its answer.
 */
export async function quiet(page, ms) {
  await page.clock.runFor(ms)
  await page.waitForFunction(() => window.fetching === 0)
}
export const shown = (page) => page.evaluate(() => window.shown)
export const sameDocument = (page) => page.evaluate(() => window.sameDocument === true)
export const pill = (page, text) =>
  page.locator('.connection-pill', { hasText: text }).waitFor()

/** Keep the elements behind these selectors, to compare them later. */
export const remember = (page, selectors) =>
  page.evaluate((list) => {
    window.kept = list.map((selector) => [selector, [...document.querySelectorAll(selector)]])
  }, selectors)

/** Per selector: how many there are now, and whether the old ones still lead. */
export const kept = (page) =>
  page.evaluate(() =>
    window.kept.map(([selector, before]) => {
      const now = [...document.querySelectorAll(selector)]
      return [selector, now.length, before.length > 0 && before.every((node, index) => node === now[index])]
    }),
  )

export const box = async (page, selector) => {
  const { x, y, width, height } = await page.locator(selector).boundingBox()
  const round = (value) => Math.round(value * 10) / 10
  return { x: round(x), y: round(y), right: round(x + width), bottom: round(y + height) }
}
