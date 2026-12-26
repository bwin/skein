// Which paths delete the files of a prompt on the server, and which keep them.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CONSENT, CWD, NO_SERVERS, SEND, meta, onlySession, reply, row, settle, startStore, state,
} from './store-harness.mjs'

const LOOKUP = 'POST /api/sessions/attachments/lookup'
const ids = ['f1', 'f2', 'f3', 'f4']
const DELETE = (id) => `DELETE /api/sessions/attachments/${id}`
const describe = (body) =>
  reply({ attachments: body.ids.map((id) => ({ id, name: id, mime: 'text/plain', size: 1, kind: 'file', sessionId: null })) })
const queueKey = (id) => `skein.queues.v1.${id}`

async function start(t, { queue = [], live = 'active', routes = {}, stored } = {}) {
  const page = await startStore(t, {
    stored: stored ?? { [queueKey('s1')]: JSON.stringify(queue) },
    files: ['attachment-tray.ts'],
    routes: {
      [CONSENT]: reply(NO_SERVERS),
      [LOOKUP]: describe,
      ...Object.fromEntries(ids.map((id) => [DELETE(id), reply({ ok: true })])),
      'POST /api/sessions/s1/interrupt': reply({}),
      'POST /api/sessions/s1/stop': reply({}),
      ...routes,
    },
  })
  page.store.setState({ states: {}, ...onlySession(live) })
  const [trays] = page.extra
  return Object.assign(page, {
    ...trays,
    put: (scope, files) =>
      trays.updateTray(scope, () => ({ items: files.map((id) => ({ ...trays.uploadedBefore(id) })) })),
    deleted: async () => {
      await settle()
      return page.sent().filter((name) => name.startsWith('DELETE')).map((name) => name.split('/').at(-1))
    },
  })
}

const held = (id, files, extra) => row(id, { attachments: files, paused: true, ...extra })
const failed = (id, files) => row(id, { attachments: files, state: 'failed', error: 'no' })

test('cancelling a paused or failed prompt and "stop all" delete; the rest does not', async (t) => {
  const page = await start(t, {
    live: 'working',
    queue: [row('q', { attachments: ['f1'] }), failed('f', ['f2']), held('p', ['f3'])],
  })
  page.state().pauseQueued('s1', 'q')
  page.state().updatePausedQueued('s1', 'p', 'new words')
  await page.state().selectSession('s1')
  page.state().clearSelection()
  assert.deepEqual(await page.deleted(), [])
  page.state().cancelQueued('s1', 'f')
  assert.deepEqual(await page.deleted(), ['f2'])
  page.state().cancelQueued('s1', 'q')
  assert.deepEqual(await page.deleted(), ['f1'])
  await page.state().stopAll('s1')
  assert.deepEqual(await page.deleted(), ['f3'])
})

test('editing a prompt and a stop keep the files, and the rows that wait', async (t) => {
  const page = await start(t, { live: 'working', queue: [row('q', { attachments: ['f1'] }), held('p', ['f2'])] })
  assert.equal(page.state().editQueued('s1', 'q'), 'prompt q')
  await page.state().stop('s1')
  assert.deepEqual(page.state().queues.s1.map((item) => item.id), ['p'])
  assert.deepEqual(page.state().queues.s1[0].attachments, ['f2'])
  assert.deepEqual(await page.deleted(), [])
})

test('a file that another tray or row names stays, also one of another tab', async (t) => {
  const page = await start(t, {
    stored: {
      [queueKey('s1')]: JSON.stringify([held('a', ['f1', 'f2', 'f3', 'f4']), held('b', ['f1'])]),
      'skein.unsent.v1.s9': JSON.stringify({ files: [{ id: 'f3', name: 'f3' }] }),
    },
  })
  page.put('s1', ['f2'])
  page.state().cancelQueued('s1', 'a')
  assert.deepEqual(await page.deleted(), ['f4'])
})

for (const [name, answer, kept] of [
  ['a clear refusal', reply({ error: 'no' }, 400), false],
  ['a server error', reply({ error: 'broken' }, 500), true],
  ['no answer', () => { throw new TypeError('network') }, true],
]) {
  test(`a prompt that failed with ${name} ${kept ? 'keeps' : 'loses'} its files when cancelled`, async (t) => {
    const page = await start(t, { queue: [held('p', ['f1'])], routes: { [SEND('s1')]: answer } })
    page.state().resumeQueued('s1', 'p')
    await settle()
    assert.equal(page.state().queues.s1[0].state, 'failed')
    const stored = page.stored()
    // Stored with the prompt, so a reload keeps it in mind.
    const [item] = JSON.parse(stored[queueKey('s1')])
    assert.equal(item.maybeSent, kept ? true : undefined)
    page.state().cancelQueued('s1', 'p')
    assert.deepEqual(await page.deleted(), kept ? [] : ['f1'])
    // A reload does not forget it.
    const again = await start(t, { stored })
    again.state().cancelQueued('s1', 'p')
    assert.deepEqual(await again.deleted(), kept ? [] : ['f1'])
  })
}

test('a prompt on its way when the page was reloaded or the queue dropped keeps its files', async (t) => {
  const sending = { queue: [row('q', { state: 'sending', attachments: ['f1'] })] }
  const reloaded = await start(t, sending)
  reloaded.state().cancelQueued('s1', 'q')
  assert.deepEqual(await reloaded.deleted(), [])

  let answer
  const page = await start(t, {
    queue: [held('p', ['f1']), held('o', ['f2'])],
    routes: { [SEND('s1')]: () => new Promise((resolve) => { answer = resolve }) },
  })
  page.state().resumeQueued('s1', 'p')
  await settle()
  await page.state().stopAll('s1')
  assert.deepEqual(await page.deleted(), ['f2'])
  answer(reply({ state: state('s1', 'working') }))
  assert.deepEqual(await page.deleted(), [])
})

test('discarding a draft deletes its files, unless its first prompt is on its way', async (t) => {
  let answer
  const page = await start(t, {
    live: null,
    routes: {
      'POST /api/sessions': reply({ session: meta('n1'), state: state('n1', 'starting') }),
      [SEND('n1')]: () => new Promise((resolve) => { answer = resolve }),
    },
  })
  page.state().openDraft()
  page.state().updateDraft({ cwd: CWD })
  page.put('__new__', ['f1'])
  page.state().closeDraft()
  assert.deepEqual(await page.deleted(), ['f1'])
  assert.equal(page.stored()['skein.unsent.v1.__new__'], undefined)

  page.state().openDraft()
  page.state().updateDraft({ cwd: CWD })
  page.put('__new__', ['f2'])
  const sent = page.state().submitDraft('go', ['f2'])
  await settle()
  page.state().closeDraft()
  // The next draft is another one: the late answer leaves it alone.
  page.state().openDraft()
  page.state().updateDraft({ effort: 'max' })
  answer(reply({ state: state('n1', 'working', { revision: 2 }) }))
  assert.equal(await sent, true)
  assert.deepEqual(await page.deleted(), [])
  assert.deepEqual([page.state().selectedId, page.state().draft.effort], [null, 'max'])
  assert.deepEqual(JSON.parse(page.stored()['skein.unsent.v1.__new__']), { start: { effort: 'max' } })
})
