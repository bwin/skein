// A prompt of files and no text (decision 83): sent, queued and held like any
// other; nothing at all is still not sent; whitespace is no text.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CONSENT, CWD, NO_SERVERS, SEND, meta, onlySession, reply, settle, startStore, state,
} from './store-harness.mjs'

const OK = { [SEND('s1')]: reply({ state: state('s1', 'working', { revision: 5 }) }) }

async function withSession(t, status, routes = OK) {
  const page = await startStore(t, { routes })
  page.store.setState(onlySession(status))
  return page
}

/** The turn ended again, so the next send goes out at once. */
const idle = (page) =>
  page.store.setState({ states: { s1: state('s1', 'active') } })

const echo = (count) => ({
  kind: 'event',
  sessionId: 's1',
  t: 0,
  event: {
    type: 'user',
    uuid: `local-${count}`,
    skein_local: true,
    skein_attachment_count: 1,
    message: { role: 'user', content: [] },
  },
})
const users = (page, id = 's1') =>
  page.state().loaded[id].events.map(({ event }) => [event.uuid, event.skein_attachments?.length ?? 0])

test('files with no text are sent with an empty text; whitespace is no text', async (t) => {
  const page = await withSession(t, 'active')
  assert.equal(await page.state().send('s1', '', ['f1']), true)
  idle(page)
  assert.equal(await page.state().send('s1', ' \n ', ['f2']), true)
  assert.deepEqual(
    page.requests.map((request) => request.body),
    [{ text: '', attachments: ['f1'] }, { text: '', attachments: ['f2'] }],
  )
})

test('nothing to send is not sent', async (t) => {
  const page = await withSession(t, 'active')
  assert.equal(await page.state().send('s1', '', []), false)
  assert.equal(await page.state().send('s1', '  ', undefined), false)
  assert.equal(await page.state().send('s1', '', ['']), false)
  assert.deepEqual(page.requests, [])
})

test('during a turn a prompt of files queues, with one row and no text block', async (t) => {
  const page = await withSession(t, 'working')
  assert.equal(await page.state().send('s1', '  ', ['f1']), true)
  assert.deepEqual(page.requests, [])
  const [item] = page.state().queues.s1
  assert.deepEqual([item.text, item.attachments, item.state], ['', ['f1'], 'queued'])
  const rows = page.state().loaded.s1.events.map(({ event }) => event.message.content)
  assert.deepEqual(rows, [[]])
})

test('a held prompt of files has no text block, and its text can stay empty', async (t) => {
  const page = await withSession(t, 'working')
  assert.equal(page.state().queuePaused('s1', '', ['f1']), true)
  const { id } = page.state().queues.s1[0]
  assert.deepEqual(page.state().loaded.s1.events[0].event.message.content, [])
  // Saving an edit that leaves no text keeps a prompt that still has files.
  assert.equal(page.state().updatePausedQueued('s1', id, 'words'), true)
  assert.equal(page.state().updatePausedQueued('s1', id, ''), true)
  assert.deepEqual(page.state().loaded.s1.events[0].event.message.content, [])
  // A prompt without files keeps the text it had.
  assert.equal(page.state().queuePaused('s1', 'only text'), true)
  const text = page.state().queues.s1[1].id
  assert.equal(page.state().updatePausedQueued('s1', text, ''), false)
})

test('the echo of two file-only messages takes each optimistic row once', async (t) => {
  const page = await withSession(t, 'active')
  assert.equal(await page.state().send('s1', '', ['f1']), true)
  idle(page)
  assert.equal(await page.state().send('s1', '', ['f1']), true)
  const before = users(page)
  assert.equal(before.length, 2)
  assert.ok(before.every(([uuid, files]) => uuid.startsWith('optimistic-') && files === 1))
  page.push(echo(1))
  assert.deepEqual(users(page).map(([, files]) => files), [1, 1])
  assert.equal(users(page).length, 2)
  page.push(echo(2))
  assert.deepEqual(users(page), [['local-1', 1], ['local-2', 1]])
})

test('the first prompt of a draft may be files only', async (t) => {
  const created = reply({ session: meta('n1', { title: 'New session' }), state: state('n1', 'starting') })
  const page = await startStore(t, {
    routes: {
      [CONSENT]: reply(NO_SERVERS),
      'POST /api/sessions': created,
      [SEND('n1')]: reply({ state: state('n1', 'working', { revision: 2 }), title: 'a.png + 1 more' }),
    },
  })
  page.state().openDraft()
  page.state().updateDraft({ cwd: CWD })
  // Neither text nor files: draft.test.mjs, "nothing is created without a draft, a cwd or a prompt".
  assert.equal(await page.state().submitDraft('  ', ['f1', 'f2']), true)
  assert.deepEqual(page.requests.at(-1), { name: SEND('n1'), body: { text: '', attachments: ['f1', 'f2'] } })
  assert.equal(page.state().selectedId, 'n1')
  // The first turn shows its message with the files at once, as one row.
  const [row, ...rest] = users(page, 'n1')
  assert.deepEqual([row[0].startsWith('optimistic-'), row[1], rest.length], [true, 2, 0])
  assert.equal(page.state().sessions.find((item) => item.id === 'n1').title, 'a.png + 1 more')
  await settle()
})

test('a queued prompt of files is written when the turn ends, with an empty text', async (t) => {
  const page = await withSession(t, 'working')
  assert.equal(await page.state().send('s1', '', ['f1']), true)
  page.push({ kind: 'event', sessionId: 's1', t: 0, event: { type: 'result', uuid: 'r1', is_error: false } })
  await settle()
  assert.deepEqual(page.requests.map((request) => request.body), [{ text: '', attachments: ['f1'] }])
})

// Resuming a held prompt of files: queue-actions.test.mjs, "files without text can be held, resumed and sent".
