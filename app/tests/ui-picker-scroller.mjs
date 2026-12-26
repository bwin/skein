// Opens the follow story and drives its scroller. Shared by the follow tests.
import { settle as settleValue } from './helpers/page-probes.mjs'
import { openStory } from './ui-overlays-page.mjs'

/** The rows of the story that the reader opens: on the hook, and three production rows. */
const HEADS = {
  'hook head': '[data-demo="hook head"]',
  'tool head': '[data-demo="rows"] .tool-row .tool-head',
  'turn head': '[data-demo="rows"] .assistant-turn-head',
  'seam head': '[data-demo="rows"] .compaction-seam-summary',
}

/** Runs in the page: where the scroller and the rows are. */
function layout() {
  const scroller = document.querySelector('[data-demo="scroller"]')
  if (!scroller) return null
  const rows = [...scroller.querySelectorAll('[data-block-head], [data-demo="hook head"]')]
  return [scroller.scrollTop, scroller.scrollHeight, scroller.clientHeight, ...rows.map((row) => row.getBoundingClientRect().top)]
}

export async function openFollow(t, harness) {
  const story = await openStory(t, harness, 'ui-follow-end')
  const { page } = story
  const trigger = (name) => page.locator(HEADS[name] ?? `[data-demo="${name}"]`)
  const scroller = trigger('scroller')
  /** Wait until the scroller and its rows hold still for three frames. */
  const settle = () => settleValue(page, layout)
  return {
    ...story,
    trigger,
    settle,
    /** Press a story button without moving the pointer or the focus. */
    act: async (name) => {
      await trigger(name).evaluate((element) => element.click())
      await settle()
    },
    /** Press several buttons in one frame, each as its own event. */
    actTogether: async (...names) => {
      await page.evaluate(async (list) => {
        for (const name of list) {
          document.querySelector(`[data-demo="${name}"]`).click()
          await null
        }
      }, names)
      await settle()
    },
    /** The reader's own click or key on a row. */
    press: async (name, input = 'mouse') => {
      if (input === 'mouse') await trigger(name).click()
      else {
        // The browser would scroll a focused row into view; that is not under test.
        await trigger(name).evaluate((element) => element.focus({ preventScroll: true }))
        await page.keyboard.press(input)
      }
      await settle()
    },
    /** Where a row is on the screen. */
    rowTop: (name) => trigger(name).evaluate((element) => element.getBoundingClientRect().top),
    top: () => scroller.evaluate((element) => element.scrollTop),
    distance: () =>
      scroller.evaluate((element) => element.scrollHeight - element.scrollTop - element.clientHeight),
    /** A wheel turn; waits until the scroll it starts has moved and come to rest. */
    wheel: async (delta) => {
      const start = await scroller.evaluate((element) => element.scrollTop)
      await scroller.hover()
      await page.mouse.wheel(0, delta)
      await page.waitForFunction(
        ([selector, from]) => document.querySelector(selector).scrollTop !== from,
        ['[data-demo="scroller"]', start],
      )
      await settle()
    },
    scrollTo: async (distance) => {
      await scroller.evaluate((element, value) => {
        element.scrollTop = element.scrollHeight - element.clientHeight - value
      }, distance)
      await settle()
    },
  }
}
