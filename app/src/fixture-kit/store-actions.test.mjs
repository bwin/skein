// Every action of the session store is either stubbed on a fixture page or on
// the local list, and both claims hold: the real version of a stubbed action
// sends a request, a local one never does.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../tests/helpers/load-ts.mjs'
import { endPageTimers } from '../../tests/helpers/page-timers.mjs'
import { ACTION_CALLS, stateFor } from '../../tests/fixture-actions.mjs'

/** Answers a seeded sheet; the real one waits for a resolver and sends nothing. */
const STUBBED_WITHOUT_REQUEST = ['resolveMcpConsent']

const file = (name) => new URL(name, import.meta.url)
const actionNames = (state) =>
  Object.keys(state).filter((name) => typeof state[name] === 'function')

/** Count every request a module could send; none leaves the process. */
function spyOnNetwork(t) {
  const requests = []
  const previous = { fetch: globalThis.fetch, EventSource: globalThis.EventSource }
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    throw new Error('spy: no network')
  }
  globalThis.EventSource = class {
    constructor(url) {
      requests.push(String(url))
    }
    close() {}
  }
  t.after(() => {
    endPageTimers()
    Object.assign(globalThis, previous)
  })
  return requests
}

async function loadStores() {
  const [storage, sessions, models, install] = await loadTs([
    file('../storage.ts'),
    file('../sessions.ts'),
    file('../models.ts'),
    file('./store/install.ts'),
  ])
  storage.installMemoryStorage()
  return { store: sessions.useSessionsStore, models: models.useModelsStore, install }
}

/** Call one action as a component would and return the requests it sent. */
async function requestsOf(store, requests, name) {
  store.setState(stateFor(name))
  requests.length = 0
  // The spy fails every request at once, so each action settles after it sent them.
  await Promise.resolve(store.getState()[name](...ACTION_CALLS[name])).catch(() => {})
  // One more turn of the event loop: a request chained behind the action is out by then.
  await new Promise((resolve) => setImmediate(resolve))
  return [...requests]
}

test('every session action is stubbed or on the local list, not both', async () => {
  const { store, install } = await loadStores()
  const stubbed = Object.keys(install.SESSION_STUBS)
  const all = actionNames(store.getInitialState())
  assert.deepEqual([...stubbed, ...install.LOCAL_SESSION_ACTIONS].sort(), all.sort())
  assert.deepEqual(install.unclassifiedActions(), [])
  assert.deepEqual(Object.keys(ACTION_CALLS).sort(), all.sort())
})

test('a new action is reported, and a fixture page refuses to run it', async () => {
  const { store, install } = await loadStores()
  store.getInitialState().launchEverything = () => 'launched'
  assert.deepEqual(install.unclassifiedActions(), ['launchEverything'])
  install.installStoreStubs()
  assert.throws(() => store.getState().launchEverything(), /has no stub/)
})

test('the real version of every stubbed action reaches the server', async (t) => {
  const requests = spyOnNetwork(t)
  const { store, install } = await loadStores()
  const silent = []
  for (const name of Object.keys(install.SESSION_STUBS)) {
    if ((await requestsOf(store, requests, name)).length === 0) silent.push(name)
  }
  assert.deepEqual(silent, STUBBED_WITHOUT_REQUEST)
})

test('a real local action sends nothing', async (t) => {
  const requests = spyOnNetwork(t)
  const { store, install } = await loadStores()
  for (const name of install.LOCAL_SESSION_ACTIONS) {
    assert.deepEqual(await requestsOf(store, requests, name), [], name)
  }
})

test('with the stubs installed no action of either store sends a request', async (t) => {
  const requests = spyOnNetwork(t)
  const { store, models, install } = await loadStores()
  install.installStoreStubs()
  for (const name of Object.keys(ACTION_CALLS)) {
    assert.deepEqual(await requestsOf(store, requests, name), [], name)
  }
  const modelActions = actionNames(models.getState())
  assert.deepEqual(modelActions.sort(), Object.keys(install.MODEL_STUBS).sort())
  for (const name of modelActions) {
    assert.notEqual(models.getState()[name], models.getInitialState()[name], name)
    await models.getState()[name]()
  }
  assert.deepEqual(requests, [])
})

test('a stub shows the local effect and stops before the drain', async () => {
  const { store, install } = await loadStores()
  install.installStoreStubs()
  const id = 'probe-session'
  const queue = () => store.getState().queues[id].map((item) => `${item.id}:${item.state}`)
  const run = (name) => {
    store.setState(stateFor(name))
    return store.getState()[name](...ACTION_CALLS[name])
  }

  assert.equal(run('resumeQueued'), true)
  assert.deepEqual(queue(), ['a:queued', 'b:queued', 'p:queued', 'f:failed'])
  assert.equal(run('steerQueued'), true)
  assert.deepEqual(queue().slice(0, 2), ['b:queued', 'a:queued'])
  await run('retryQueued')
  assert.deepEqual(queue(), ['f:queued', 'a:queued'])
  assert.equal(run('editQueued'), 'prompt f')
  assert.deepEqual(queue(), ['a:queued'])
  assert.equal(await run('stopAll'), true)
  assert.deepEqual(queue(), [])
  assert.equal(store.getState().queueNotices[id], '4 queued messages dropped')
})

test('the stub send takes files with no text, like the store, and nothing at all is refused', async () => {
  const { store, install } = await loadStores()
  install.installStoreStubs()
  const id = 'probe-session'
  store.setState({ states: { [id]: { status: 'active', requesting: false } }, loaded: { [id]: { events: [], loaded: true, loading: false, error: null, truncated: false, dropped: 0, version: 1 } },
    queues: {},
  })
  const send = (...args) => store.getState().send(id, ...args)
  assert.equal(await send('', []), false)
  assert.equal(await send('  \n', undefined), false)
  assert.deepEqual(store.getState().loaded[id].events, [])
  assert.equal(await send('  ', ['f1']), true)
  const [first] = store.getState().loaded[id].events
  assert.deepEqual(first.event.message.content, [], 'no text block')
  assert.equal(first.event.skein_attachments.length, 1)
  // A turn is running now: the next one queues, with the same text.
  assert.equal(await send(' ', ['f2']), true)
  assert.deepEqual(store.getState().queues[id].map((item) => [item.text, item.attachments]), [['', ['f2']]])
})
