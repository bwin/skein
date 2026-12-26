// Small reads of a page or of the fixture that several tests need.
import fs from 'node:fs'

/**
 * Let two animation frames pass, so that what one render scheduled is painted.
 * This is a wait for the browser, not for the app: use it only after waiting
 * for the state itself, before measuring boxes that a layout effect settles.
 */
export const frames = (page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))

const nextFrame = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(done)))

/**
 * Wait until `read` (run in the page with `arg`, as `page.evaluate` does) gives
 * the same JSON on `count` frames in a row, and return that value. For a value
 * that moves for a while after an action (a followed scroll, a box being
 * measured). Not for animated values: open the page with reduced motion
 * instead. Throws after `limit` frames.
 */
export async function settle(page, read, arg, { count = 3, limit = 600 } = {}) {
  let last
  let same = 0
  for (let frame = 0; frame < limit; frame += 1) {
    const value = await page.evaluate(read, arg)
    const text = JSON.stringify(value)
    same = text === last ? same + 1 : 1
    last = text
    if (same >= count) return value
    await nextFrame(page)
  }
  throw new Error(`settle: the value still changed after ${limit} frames; last ${last}`)
}

/** Ids that more than one element of the page carries. */
export const duplicateIds = (page) =>
  page.evaluate(() => {
    const seen = new Map()
    for (const { id } of document.querySelectorAll('[id]')) seen.set(id, (seen.get(id) ?? 0) + 1)
    return [...seen].filter(([, n]) => n > 1).map(([id]) => id)
  })

/**
 * Count the listeners on window and document. Add it before the app loads:
 *   await page.addInitScript(countListeners)
 *   await liveListeners(page)  // { 'document keydown false': 1, … }
 */
export function countListeners() {
  const held = new Map()
  const key = (target, type, options) => {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture)
    return [target === window ? 'window' : 'document', type, String(capture)].join(' ')
  }
  const wrap = (target) => {
    const { addEventListener: add, removeEventListener: remove } = target
    target.addEventListener = function (type, listener, options) {
      if (listener) {
        const name = key(target, type, options)
        if (!held.has(name)) held.set(name, new Set())
        held.get(name).add(listener)
      }
      return add.call(target, type, listener, options)
    }
    target.removeEventListener = function (type, listener, options) {
      held.get(key(target, type, options))?.delete(listener)
      return remove.call(target, type, listener, options)
    }
  }
  wrap(window)
  wrap(document)
  window.__liveListeners = () => {
    const live = {}
    for (const name of [...held.keys()].sort()) if (held.get(name).size) live[name] = held.get(name).size
    return live
  }
}

export const liveListeners = (page) => page.evaluate(() => window.__liveListeners())

/**
 * Claude processes the fixture server started so far: the parsed args of every
 * stub call with `--input-format`. The server passes that flag on every
 * session start (new: `--session-id`, resumed: `--resume`); the version and
 * model-catalogue probes do not. `id` keeps the starts that name that session.
 */
export function sessionStarts(fixture, id) {
  return fs
    .readFileSync(fixture.stubLogPath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line).args ?? [])
    .filter((args) => args.includes('--input-format') && (id === undefined || args.includes(id)))
}
