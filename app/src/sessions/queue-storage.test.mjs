// What the store reads while it is imported, in which order, and how queues
// and composer drafts are written back.
import test from 'node:test'
import assert from 'node:assert/strict'
import { RESULT, SEND, onlySession, reply, row, settle, startStore, state } from './store-harness.mjs'

const queueKey = (id) => `skein.queues.v1.${id}`
const MAYBE_SENT = 'May have been sent before the reload · check the transcript before you retry'

test('import reads the queues, then the settings, then the last cwd', async (t) => {
  const page = await startStore(t, {
    stored: {
      'skein.draft.v1.s1': 'a draft',
      [queueKey('s1')]: JSON.stringify([row('a')]),
      'skein.settings': '{}',
      [queueKey('s2')]: JSON.stringify([row('b')]),
      'skein.lastCwd': 'D:\\last',
    },
  })
  assert.deepEqual(page.storageLog, [
    'key skein.draft.v1.s1',
    `key ${queueKey('s1')}`,
    'key skein.settings',
    `key ${queueKey('s2')}`,
    'key skein.lastCwd',
    `get ${queueKey('s1')}`,
    `get ${queueKey('s2')}`,
    'get skein.settings',
    'get skein.lastCwd',
  ])
  assert.deepEqual(page.listeners, ['pagehide'])
  assert.deepEqual(page.requests, [])
  assert.deepEqual(page.sources, [])
})

test('an empty store reads the two keys and starts with the defaults', async (t) => {
  const page = await startStore(t)
  assert.deepEqual(page.storageLog, ['get skein.settings', 'get skein.lastCwd'])
  const data = Object.fromEntries(
    Object.entries(page.state()).filter(([, value]) => typeof value !== 'function'),
  )
  assert.equal(data.settings.defaultPermissionMode, 'acceptEdits')
  delete data.settings
  assert.deepEqual(data, {
    connection: 'disconnected',
    error: null,
    sessions: [],
    states: {},
    loaded: {},
    queues: {},
    queueNotices: {},
    compactions: {},
    sessionSettings: {},
    startSettings: {},
    selectedId: null,
    draft: null,
    leftDraft: null,
    firstTurn: null,
    draftFocus: 0,
    mcpConsent: null,
    defaultCwd: '',
    lastCwd: '',
    filter: '',
  })
})

test('restore keeps what is usable, orders the groups and says so', async (t) => {
  const page = await startStore(t, {
    stored: {
      [queueKey('s1')]: JSON.stringify([
        row('p', { paused: true }),
        row('f', { state: 'failed', error: 'no', paused: true }),
        row('s', { state: 'sending', error: 'old' }),
        row('s', { text: 'same id' }),
        row('a', { attachments: ['x', '', 4] }),
        { id: 'no text' },
        null,
      ]),
      [queueKey('one')]: JSON.stringify([row('q')]),
      [queueKey('bad')]: '{oops',
      [queueKey('object')]: '{}',
      [queueKey('empty')]: '[]',
      [queueKey('')]: JSON.stringify([row('q')]),
    },
  })
  const { queues, queueNotices } = page.state()
  assert.deepEqual(Object.keys(queues), ['s1', 'one'])
  assert.deepEqual(queues.s1, [
    row('a', { attachments: ['x'] }),
    row('f', { state: 'failed', error: 'no' }),
    row('s', { state: 'failed', error: MAYBE_SENT }),
    row('p', { paused: true }),
  ])
  assert.deepEqual(queueNotices, {
    s1: '4 queued messages (2 failed, 1 paused) restored after reload',
    one: '1 queued message restored after reload',
  })
})

test('a prompt that was on its way at a reload is not sent again by itself', async (t) => {
  const accepted = { [SEND('s1')]: reply({ state: state('s1', 'working', { revision: 9 }) }) }
  const seed = onlySession('working')
  const before = await startStore(t, { routes: { [SEND('s1')]: () => new Promise(() => {}) } })
  before.store.setState({ ...seed, queues: { s1: [row('a', { attachments: ['x'] }), row('b')] } })
  before.push(RESULT)
  assert.equal(before.state().queues.s1[0].state, 'sending')

  const page = await startStore(t, { stored: before.stored(), routes: accepted })
  const failed = row('a', { state: 'failed', error: MAYBE_SENT, attachments: ['x'] })
  assert.deepEqual(page.state().queues.s1, [row('b'), failed])
  assert.equal(page.state().queueNotices.s1, '2 queued messages (1 failed) restored after reload')
  page.store.setState(seed)
  // The turn of the prompt that did arrive ends: the queue waits for the user.
  page.push(RESULT)
  await settle()
  assert.deepEqual(page.requests.filter(({ name }) => name === SEND('s1')), [])
  assert.deepEqual(page.state().queues.s1, [row('b'), failed])
  page.state().pauseQueued('s1', 'b')

  // A second reload still knows the reason; only the user sends it.
  const again = await startStore(t, { stored: page.stored(), routes: accepted })
  assert.deepEqual(again.state().queues.s1, [failed, row('b', { paused: true })])
  again.store.setState({ ...seed, states: { s1: state('s1', 'active') } })
  await again.state().retryQueued('s1', 'a')
  assert.deepEqual(again.requests.map(({ name, body }) => [name, body.text]), [[SEND('s1'), 'prompt a']])
})

test('only the changed queue is written; an empty one is removed', async (t) => {
  const page = await startStore(t, {
    stored: {
      [queueKey('s1')]: JSON.stringify([row('a'), row('b')]),
      [queueKey('s2')]: JSON.stringify([row('c')]),
    },
  })
  page.storageLog.length = 0
  assert.equal(page.state().reorderQueued('s1', 'b', 'a'), true)
  assert.deepEqual(page.storageLog, [`set ${queueKey('s1')}`])
  assert.deepEqual(JSON.parse(page.stored()[queueKey('s1')]), [row('b'), row('a')])

  page.storageLog.length = 0
  page.state().setFilter('x')
  page.store.setState({ states: { s1: state('s1', 'working') } })
  assert.deepEqual(page.storageLog, [])

  await page.state().send('s1', 'third', ['file-1', ''])
  const item = page.state().queues.s1.at(-1)
  assert.deepEqual(JSON.parse(page.stored()[queueKey('s1')]).at(-1), {
    id: item.id, text: 'third', createdAt: item.createdAt, state: 'queued', attachments: ['file-1'],
  })

  page.storageLog.length = 0
  page.state().cancelQueued('s2', 'c')
  await settle()
  assert.deepEqual(page.storageLog, [`remove ${queueKey('s2')}`])
})

test('a prompt that is only files comes back after a reload; an empty one does not', async (t) => {
  const files = row('f', { text: '', attachments: ['file-1'], paused: true })
  const { state: read, stored } = await startStore(t, {
    stored: { [queueKey('s1')]: JSON.stringify([files, row('e', { text: ' ' })]) },
  })
  assert.deepEqual(read().queues.s1, [files])
  assert.equal(read().queuePaused('s1', '', ['file-2']), true)
  const written = JSON.parse(stored()[queueKey('s1')]).at(-1)
  assert.deepEqual([written.text, written.attachments, written.paused], ['', ['file-2'], true])
})

test('a page without a window keeps its queues in memory', async (t) => {
  const page = await startStore(t, { page: false })
  assert.equal(page.state().queuePaused('s1', 'held'), true)
  assert.equal(page.state().queues.s1.length, 1)
  assert.deepEqual(page.storageLog, [])
})

test('composer text is stored per scope and removed when it is empty', async (t) => {
  const { sessions, stored } = await startStore(t, { stored: { 'skein.draft.v1.__new__': 'hello' } })
  assert.equal(sessions.readComposerDraft('__new__'), 'hello')
  assert.equal(sessions.readComposerDraft(''), '')
  sessions.writeComposerDraft('s1', ' ')
  sessions.writeComposerDraft('', 'nowhere')
  sessions.writeComposerDraft('__new__', '')
  assert.deepEqual(stored(), { 'skein.draft.v1.s1': ' ' })
})
