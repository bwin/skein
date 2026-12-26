// The object URLs of image previews: one per file, held by every place that
// shows it, revoked when the last one lets go, and loaded once a place is on
// screen.
//
// No DOM renderer is installed, so `usePreview` runs under a minimal React
// dispatcher: each call is one render, and its layout effects run at once.
import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { loadTs } from '../tests/helpers/load-ts.mjs'
import { settle } from './sessions/store-harness.mjs'

const url = (name) => new URL(name, import.meta.url)
const { ReactCurrentDispatcher: dispatcher } = React.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED

async function start(t) {
  const [previews, known] = await loadTs([url('./file-previews.ts'), url('./known-files.ts')])
  const made = []
  const revoked = []
  const observers = []
  const asked = []
  const { createObjectURL, revokeObjectURL } = URL
  URL.createObjectURL = (blob) => made.push(blob) && `blob:made-${made.length}`
  URL.revokeObjectURL = (value) => void revoked.push(value)
  globalThis.IntersectionObserver = class {
    constructor(callback) {
      Object.assign(this, { callback, watched: [], disconnected: false })
      observers.push(this)
    }
    observe(element) { this.watched.push(element) }
    disconnect() { this.disconnected = true }
    /** The element comes on screen, or not. */
    show(isIntersecting = true) { this.callback([{ isIntersecting }]) }
  }
  t.after(() => {
    Object.assign(URL, { createObjectURL, revokeObjectURL })
    delete globalThis.IntersectionObserver
  })
  /** `loadImage` waits until the test answers the bytes of the asked id. */
  known.useKnownFiles.setState({ loadImage: (id) => new Promise((resolve) => asked.push({ id, resolve })) })
  t.mock.timers.enable({ apis: ['setTimeout'] })

  /** One render of `usePreview(id)`: its URL, and an unmount that runs the cleanups. */
  function mount(id, shownBy = { current: {} }) {
    const effects = []
    const previous = dispatcher.current
    dispatcher.current = {
      useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
      useCallback: (callback) => callback,
      useDebugValue: () => {},
      useLayoutEffect: (effect) => void effects.push(effect),
    }
    let shown
    try {
      shown = previews.usePreview(id, shownBy)
    } finally {
      dispatcher.current = previous
    }
    const cleanups = effects.map((effect) => effect())
    return { url: shown, unmount: () => cleanups.forEach((cleanup) => cleanup?.()) }
  }
  /** Let the deferred revoke run. */
  const later = () => t.mock.timers.runAll()
  return { ...previews, mount, later, made, revoked, observers, asked }
}

test('a preview stays while any place holds it and is revoked when the last lets go', async (t) => {
  const page = await start(t)
  const first = page.mount('f1')
  const second = page.mount('f1')
  page.adoptPreview('f1', 'blob:upload')
  page.later()
  const third = page.mount('f1')
  assert.equal(third.url, 'blob:upload')
  first.unmount()
  second.unmount()
  page.later()
  assert.deepEqual(page.revoked, [])
  third.unmount()
  page.later()
  assert.deepEqual(page.revoked, ['blob:upload'])
  assert.equal(page.mount('f2').url, undefined)
})

test('let go and taken again in one go keeps the preview', async (t) => {
  const page = await start(t)
  const tray = page.mount('f1')
  page.adoptPreview('f1', 'blob:upload')
  tray.unmount()
  const queue = page.mount('f1')
  page.later()
  assert.deepEqual([page.revoked, queue.url], [[], 'blob:upload'])
})

test('an adopted preview nobody holds is revoked after the commit; a second URL at once', async (t) => {
  const page = await start(t)
  page.adoptPreview('f1', 'blob:one')
  page.adoptPreview('f1', 'blob:two')
  assert.deepEqual(page.revoked, ['blob:two'])
  page.later()
  assert.deepEqual(page.revoked, ['blob:two', 'blob:one'])
})

test('the bytes are asked for once the place is on screen, and once only', async (t) => {
  const page = await start(t)
  assert.equal(page.mount('f1', { current: null }).url, undefined)
  assert.deepEqual(page.observers, [], 'nothing to watch')
  const shown = page.mount('f1')
  const [observer] = page.observers
  observer.show(false)
  assert.deepEqual(page.asked, [])
  observer.show()
  page.mount('f1')
  page.observers[1].show()
  assert.deepEqual([page.asked.map(({ id }) => id), observer.disconnected], [['f1'], true])
  const bytes = new Blob(['png'])
  page.asked[0].resolve(bytes)
  await settle()
  assert.deepEqual([page.made, page.mount('f1').url], [[bytes], 'blob:made-1'])
  shown.unmount()
})

test('unanswered bytes are asked for again on reconnect, only while a place holds them', async (t) => {
  const page = await start(t)
  const shown = page.mount('f1')
  page.observers[0].show()
  page.asked[0].resolve(null)
  await settle()
  page.retryPreviews()
  assert.deepEqual(page.asked.map(({ id }) => id), ['f1', 'f1'])
  page.asked[1].resolve(null)
  await settle()
  shown.unmount()
  page.retryPreviews()
  assert.equal(page.asked.length, 2, 'not held any more')
  page.later()
  page.retryPreviews()
  assert.equal(page.asked.length, 2)
  assert.deepEqual([page.made, page.revoked], [[], []])
})
