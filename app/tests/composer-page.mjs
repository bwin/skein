// Names and steps for a page with a composer on it, for tests/composer*.test.mjs.
// Pages are opened with `openPage` from helpers/page-watch.mjs.

export const SESSION = 'f0e1d2c3-0000-4000-8000-000000000001'
export const MB = 1024 * 1024

export const field = (page) => page.locator('.composer-input')
export const card = (page) => page.locator('.composer-card')
export const waitForState = (page, state) =>
  page.locator(`.composer-card[data-composer-state="${state}"]`).waitFor()

/**
 * Hold back animation frames or zero-delay timers until `release()`, so a test
 * can force the order in which the browser happens to run them. `__other(kind)`
 * lets two rounds of the kind that is not held run meanwhile.
 */
function holdable() {
  const held = { frames: null, timers: null }
  const frame = window.requestAnimationFrame.bind(window)
  const timeout = window.setTimeout.bind(window)
  window.requestAnimationFrame = (callback) =>
    held.frames ? held.frames.push(callback) : frame(callback)
  window.setTimeout = (callback, delay, ...args) =>
    held.timers && !delay
      ? held.timers.push(() => callback(...args))
      : timeout(callback, delay, ...args)
  window.__hold = (kind) => {
    held[kind] = []
  }
  window.__release = (kind) => {
    const list = held[kind] ?? []
    held[kind] = null
    for (const callback of list) callback(window.performance.now())
  }
  window.__other = (kind) =>
    new Promise((done) =>
      kind === 'frames' ? timeout(() => timeout(done, 0), 0) : frame(() => frame(done)),
    )
}

/** Load the page again with the hold of `holdable` in it before the app starts. */
export async function holdLate(page) {
  await page.addInitScript(holdable)
  await page.reload()
}

/** Paste files of these sizes into the prompt, as the clipboard does. */
export async function pasteFiles(page, files) {
  await field(page).evaluate((element, specs) => {
    const data = new DataTransfer()
    for (const { name, type, size } of specs) {
      const bytes = new Uint8Array(size)
      bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      data.items.add(new File([bytes], name, { type }))
    }
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    )
  }, files)
}

export const png = (name, size) => ({ name, size, type: 'image/png' })
export const chipNames = (page) => page.locator('.composer-card .attachment-name').allTextContents()

/** The production composer alone on the page; see composer-host.mjs. */
export async function mountHost(page, props = {}) {
  await page.evaluate(async (initial) => {
    const { mountComposer } = await import('/tests/composer-host.mjs')
    mountComposer(initial)
  }, props)
  await card(page).waitFor()
}
