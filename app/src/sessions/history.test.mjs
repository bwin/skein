// Disk history merged with the live buffer, and what loading a session does.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../tests/helpers/load-ts.mjs'
import { loaded, meta, reply, row, startStore, state } from './store-harness.mjs'

const [{ mergeEvents }, { restoreRows }] = await loadTs(['../sessions.ts', './queue-rows.ts'].map((path) => new URL(path, import.meta.url)))

const entry = (event) => ({ t: 0, event })
const prompt = (uuid, text, extra = {}) =>
  entry({ type: 'user', uuid, message: { role: 'user', content: [{ type: 'text', text }] }, ...extra })
const local = (uuid, text, extra = {}) => prompt(uuid, text, { skein_local: true, ...extra })
const said = (uuid) => entry({ type: 'assistant', uuid, message: { content: [] } })
const ids = (entries) => entries.map((item) => item.event.uuid)

test('events are deduped by uuid, the disk copy wins', () => {
  const disk = [prompt('u1', 'a'), said('a1'), said('a1')]
  const merged = mergeEvents(disk, [said('a1'), said('a2'), said('a2')])
  assert.deepEqual(ids(merged), ['u1', 'a1', 'a2'])
  assert.equal(merged[0], disk[0])
  assert.equal(merged[1], disk[1])
})

test('events without a uuid are all kept', () => {
  assert.equal(mergeEvents([said()], [said(), said('')]).length, 3)
})

test('a local prompt on disk under its real uuid is dropped, once per copy', () => {
  const disk = [prompt('u1', 'go   on\n')]
  assert.deepEqual(ids(mergeEvents(disk, [local('local-1', 'go on'), local('local-2', 'go on')])), [
    'u1', 'local-2',
  ])
  // The same text twice on disk takes two echoes.
  const twice = [prompt('u1', 'ok'), prompt('u2', 'ok')]
  assert.deepEqual(ids(mergeEvents(twice, [local('local-1', 'ok'), local('local-2', 'ok')])), ['u1', 'u2'])
  // Only a local echo is matched by text.
  assert.deepEqual(ids(mergeEvents(disk, [prompt('u9', 'go on')])), ['u1', 'u9'])
})

test('attachment notes and attachment counts match the disk copy', () => {
  const note = '[Attached file: a.pdf at /tmp/a.pdf]'
  const withNote = entry({
    type: 'user',
    uuid: 'u1',
    message: { content: [{ type: 'text', text: 'read it' }, { type: 'text', text: note }] },
  })
  const onlyNote = entry({ type: 'user', uuid: 'u2', message: { content: [{ type: 'text', text: note }] } })
  const bare = entry({
    type: 'user', uuid: 'local-2', skein_local: true,
    message: { content: [] }, skein_attachments: [{ id: 'x' }],
  })
  assert.deepEqual(ids(mergeEvents([withNote, onlyNote], [local('local-1', 'read it'), bare])), ['u1', 'u2'])
})

test('loading a session merges, restores its queue rows and keeps both in order', async (t) => {
  const page = await startStore(t, {
    stored: { 'skein.queues.v1.s1': JSON.stringify([row('q1'), row('q2', { paused: true })]) },
    routes: {
      'GET /api/sessions/s1': reply({
        session: meta('s1', { title: 'From disk' }),
        events: [prompt('u1', 'hi'), { t: 5, event: { type: 'assistant', uuid: 'a1' } }, { event: 1 }, 'x'],
        truncated: true,
        dropped: 12,
      }),
    },
  })
  page.store.setState({
    sessions: [meta('s1')],
    loaded: { s1: { ...loaded([local('local-1', 'hi'), said('a2')]), loaded: false } },
  })
  let updates = 0
  page.store.subscribe(() => {
    updates += 1
  })
  await page.state().selectSession('s1')
  const { events, ...rest } = page.state().loaded.s1
  assert.deepEqual(ids(events), ['u1', 'a1', 'a2', 'queued-q1', 'queued-q2'])
  assert.equal(events[1].t, 5)
  assert.equal(events[4].event.skein_queue_paused, true)
  assert.deepEqual(rest, {
    loaded: true, loading: false, error: null, truncated: true, dropped: 12, version: 3,
  })
  assert.equal(page.state().sessions[0].title, 'From disk')
  // selected, loading, loaded, queue rows.
  assert.equal(updates, 4)

  // Restoring again adds nothing: the very same record stays.
  const restored = page.state().loaded
  restoreRows(page.store, 's1')
  assert.equal(page.state().loaded.s1, restored.s1)
  // A session without a queue or a transcript is left alone.
  restoreRows(page.store, 'unknown')
  assert.equal(page.state().loaded, restored)
})

test('a session that cannot be read shows the error and can be tried again', async (t) => {
  const page = await startStore(t, {
    routes: {
      'GET /api/sessions/s1': [reply({ error: 'gone' }, 404), reply({ session: meta('s1'), events: [] })],
    },
  })
  await page.state().selectSession('s1')
  assert.deepEqual(
    [page.state().error, page.state().loaded.s1.error, page.state().loaded.s1.loaded],
    ['gone', 'gone', false],
  )
  await page.state().selectSession('s1')
  assert.deepEqual([page.state().error, page.state().loaded.s1.loaded], [null, true])
})

test('selecting puts a draft aside and does not touch the last cwd', async (t) => {
  const page = await startStore(t, {
    stored: { 'skein.lastCwd': 'D:\\last' },
    routes: { 'GET /api/sessions/s1': reply({ session: meta('s1'), events: [] }) },
  })
  page.state().openDraft()
  const draft = page.state().draft
  assert.equal(draft.cwd, 'D:\\last')
  await page.state().selectSession('s1')
  assert.deepEqual([page.state().selectedId, page.state().draft], ['s1', null])
  assert.equal(page.state().leftDraft, draft, 'the draft waits until "New" brings it back')
  assert.equal(page.state().lastCwd, 'D:\\last')
})

const boundary = entry({ type: 'system', subtype: 'compact_boundary', uuid: 'b1' })
const strip = (phase, queued = false) => ({ phase, queued, at: 1, metadata: null })
const RECONCILE = [
  ['a boundary after the prompt clears the strip', strip('working'), [prompt('u', '/compact'), boundary], {}, null],
  ['an idle request without a boundary failed', strip('requested'), [prompt('u', '/compact')], {}, 'failed'],
  ['an older boundary does not count', strip('requested'), [boundary, prompt('u', '/compact')], {}, 'failed'],
  ['a running turn keeps it', strip('requested'), [prompt('u', '/compact')],
    { states: { s1: state('s1', 'working') } }, 'requested'],
  ['a queued command without its row is gone', strip('requested', true), [], {}, null],
  ['a queued command with its row stays', strip('requested', true), [],
    { queues: { s1: [row('q', { text: '/compact' })] } }, 'requested'],
  ['a finished one stays for its hold', strip('done'), [], {}, 'done'],
]
for (const [name, compaction, events, seed, phase] of RECONCILE) {
  test(`loading reconciles the compaction strip: ${name}`, async (t) => {
    const page = await startStore(t, {
      routes: { 'GET /api/sessions/s1': reply({ session: meta('s1'), events }) },
    })
    page.store.setState({ compactions: { s1: compaction }, ...seed })
    await page.state().selectSession('s1')
    assert.equal(page.state().compactions.s1?.phase ?? null, phase)
  })
}

test('the list count is unknown while the server cannot be reached and nothing was read', async (t) => {
  const page = await startStore(t, { files: ['sessions/history.ts'] })
  const [{ listedCount }] = page.extra
  const at = (connection, sessions) => listedCount({ connection, sessions })
  assert.equal(at('unsupported', []), null)
  assert.equal(at('open', []), 0)
  assert.equal(at('connecting', []), 0)
  // What was read before the break is still there to count.
  assert.equal(at('unsupported', [meta('a'), meta('b')]), 2)
  assert.equal(at('open', [meta('a')]), 1)
})
