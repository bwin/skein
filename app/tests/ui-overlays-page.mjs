// Opens a story page of the overlay primitives for tests/ui-overlays*.test.mjs,
// the picker and the follow tests: the shared story opener (watched, offline)
// at 1000 × 600, with the listener counter in place before the app's first script.
import { openStory as openWatchedStory } from './helpers/gallery.mjs'
import { countListeners, liveListeners } from './helpers/page-probes.mjs'

const VIEWPORT = { width: 1000, height: 600 }

export async function openStory(t, harness, id, options = {}) {
  const page = await openWatchedStory(t, harness.browser, harness.baseUrl, `controls/${id}`, {
    ...VIEWPORT,
    ...options,
  })
  // `openPage` has loaded the story already; count from the first script on.
  await page.addInitScript(countListeners)
  await page.reload()
  await page.waitForSelector('[data-demo]')
  return {
    page,
    trigger: (name) => page.locator(`[data-demo="${name}"]`),
    panel: (name) => page.locator(`[data-demo-panel="${name}"]`),
    listeners: () => liveListeners(page),
    /** Accessible-ish name of the focused element. */
    focused: () =>
      page.evaluate(() => {
        const active = document.activeElement
        if (!active || active === document.body) return 'body'
        return (
          active.getAttribute('data-demo') ??
          active.getAttribute('aria-label') ??
          active.textContent.trim()
        )
      }),
  }
}

export async function readout(page, index) {
  return page.locator('.sb-readout').nth(index).textContent()
}

/** Pin a trigger to a viewport position. */
export function moveTo(locator, left, top) {
  return locator.evaluate(
    (element, [x, y]) => {
      element.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:60px;height:24px;padding:0`
    },
    [left, top],
  )
}
