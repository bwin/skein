// A draft: its create-time values, the create-then-send of its first prompt,
// and the retry that never creates a second session.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CONSENT, CWD, NO_SERVERS, SEND, inspection, meta, reply, settle, startStore, state,
} from './store-harness.mjs'

const CREATE = 'POST /api/sessions'
const created = reply({ session: meta('n1'), state: state('n1', 'starting') })
const sent = reply({ state: state('n1', 'working', { revision: 2 }) })

async function withDraft(t, routes, patch = {}) {
  const page = await startStore(t, { routes: { [CONSENT]: reply(NO_SERVERS), ...routes } })
  page.state().openDraft()
  page.state().updateDraft({ cwd: CWD, effort: 'high', model: ' haiku ', ...patch })
  return page
}

test('opening a draft takes the settings, then the last cwd, then the default', async (t) => {
  const page = await startStore(t, {
    stored: { 'skein.settings': JSON.stringify({ defaultEffort: 'low', defaultModel: 'haiku' }) },
  })
  page.store.setState({ defaultCwd: 'D:\\default' })
  page.state().openDraft()
  const draft = page.state().draft
  const { key, ...values } = draft
  assert.equal(typeof key, 'string')
  assert.deepEqual(values, {
    cwd: 'D:\\default', permissionMode: 'acceptEdits', model: 'haiku', effort: 'low',
  })
  // Opening again keeps the draft and asks for focus.
  page.state().openDraft()
  assert.equal(page.state().draft, draft)
  assert.equal(page.state().draftFocus, 2)
  page.state().closeDraft()
  page.store.setState({ lastCwd: 'D:\\last' })
  page.state().openDraft()
  assert.equal(page.state().draft.cwd, 'D:\\last')
  page.state().closeDraft()
  page.state().updateSettings({ ...page.state().settings, defaultCwd: ' D:\\set ' })
  page.state().openDraft()
  assert.equal(page.state().draft.cwd, 'D:\\set')
})

test('the first prompt creates the session, sends and promotes it', async (t) => {
  const page = await withDraft(t, { [CREATE]: created, [SEND('n1')]: sent })
  assert.equal(await page.state().submitDraft(' hello ', ['f1', '']), true)
  assert.deepEqual(page.requests, [
    { name: CONSENT },
    {
      name: CREATE,
      body: { cwd: CWD, permissionMode: 'acceptEdits', model: 'haiku', effort: 'high', mcpConsent: null },
    },
    { name: SEND('n1'), body: { text: 'hello', attachments: ['f1'] } },
  ])
  const after = page.state()
  assert.deepEqual(
    [after.selectedId, after.draft, after.firstTurn, after.lastCwd, after.states.n1.status],
    ['n1', null, { sessionId: 'n1', cwd: CWD }, CWD, 'working'],
  )
  assert.deepEqual(after.sessions.map((session) => session.id), ['n1'])
  assert.equal(after.loaded.n1.loaded, true)
  assert.equal(page.stored()['skein.lastCwd'], CWD)
  after.dismissFirstTurn()
  assert.equal(page.state().firstTurn, null)
})

test('a session goes on under the key of the draft it grew out of', async (t) => {
  const page = await withDraft(t, {
    [CREATE]: [created, reply({ session: meta('n2'), state: state('n2', 'starting') })],
    [SEND('n1')]: [reply({ error: 'busy' }, 500), sent],
    [SEND('n2')]: reply({ state: state('n2', 'working', { revision: 2 }) }),
  })
  const { instanceKey } = page.sessions
  const first = page.state().draft.key
  page.state().updateDraft({ effort: 'low' })
  page.state().openDraft()
  assert.equal(page.state().draft.key, first)

  // The created session is listed next to the draft until its prompt is accepted.
  await page.state().submitDraft('hello')
  assert.equal(page.state().draft.key, first)
  assert.equal(instanceKey(page.state(), 'n1'), 'n1')

  await page.state().submitDraft('hello')
  assert.equal(instanceKey(page.state(), 'n1'), first)
  page.state().dismissFirstTurn()
  assert.equal(instanceKey(page.state(), 'n1'), first)

  // The next draft is another instance, and so is a session read from disk.
  page.state().openDraft()
  const second = page.state().draft.key
  assert.notEqual(second, first)
  page.state().updateDraft({ cwd: CWD })
  await page.state().submitDraft('again')
  assert.deepEqual(
    ['n1', 'n2', 'disk'].map((id) => instanceKey(page.state(), id)),
    [first, second, 'disk'],
  )
  assert.equal(JSON.stringify(page.stored()).includes(first), false)
})

test('a cancelled sheet and a refused create leave the draft alone', async (t) => {
  const page = await withDraft(t, {
    [CONSENT]: [reply(inspection()), reply(NO_SERVERS)],
    [CREATE]: reply({ error: 'no such folder' }, 400),
  })
  const draft = page.state().draft
  const submitting = page.state().submitDraft('hello')
  await settle()
  assert.equal(page.state().mcpConsent.mode, 'create')
  page.state().resolveMcpConsent({ cancel: true })
  assert.equal(await submitting, false)
  assert.equal(page.state().error, null)
  assert.equal(await page.state().submitDraft('hello'), false)
  assert.equal(page.state().error, 'no such folder')
  assert.equal(page.state().draft, draft)
  assert.deepEqual(page.state().sessions, [])
  assert.equal(page.stored()['skein.lastCwd'], undefined)
})

test('a create without a session in the answer is an error', async (t) => {
  const page = await withDraft(t, { [CREATE]: reply({}) })
  assert.equal(await page.state().submitDraft('hello'), false)
  assert.equal(page.state().error, 'Create returned no session.')
})

test('a retry after a refused send reuses the created session', async (t) => {
  const page = await withDraft(t, {
    [CREATE]: created,
    [SEND('n1')]: [reply({ error: 'busy' }, 500), sent],
  })
  assert.equal(await page.state().submitDraft('hello'), false)
  assert.equal(page.state().draft.pendingSessionId, 'n1')
  assert.deepEqual([page.state().selectedId, page.state().firstTurn, page.state().error], [null, null, 'busy'])
  page.sent()
  assert.equal(await page.state().submitDraft('hello'), true)
  assert.deepEqual(page.sent(), [SEND('n1')])
  assert.deepEqual(page.state().firstTurn, { sessionId: 'n1', cwd: CWD })
})

test('a draft that was left while its send failed opens nothing: the session is listed and the error shown', async (t) => {
  const page = await withDraft(t, {
    [CREATE]: created,
    [SEND('n1')]: () => {
      page.state().closeDraft()
      return reply({ error: 'busy' }, 500)
    },
  })
  assert.equal(await page.state().submitDraft('hello'), false)
  assert.deepEqual([page.state().selectedId, page.state().draft, page.state().error], [null, null, 'busy'])
  assert.deepEqual(page.state().sessions.map((session) => session.id), ['n1'])
  assert.equal(page.state().firstTurn, null)
})

/** A draft whose first prompt is answered with `answer` after the user opened the session `disk`. */
async function leftForDisk(t, answer) {
  const page = await withDraft(t, {
    [CREATE]: created,
    'GET /api/sessions/disk': reply({ session: meta('disk'), events: [] }),
    [SEND('n1')]: () => {
      void page.state().selectSession('disk')
      return answer
    },
  })
  return page
}

test('a refused send does not move a user who has opened another session', async (t) => {
  const page = await leftForDisk(t, reply({ error: 'busy' }, 500))
  assert.equal(await page.state().submitDraft('hello'), false)
  await settle()
  assert.deepEqual([page.state().selectedId, page.state().draft], ['disk', null])
  assert.deepEqual(page.state().sessions.map((session) => session.id).sort(), ['disk', 'n1'])
})

test('a refused send does not change a newer draft', async (t) => {
  const page = await withDraft(t, {
    [CREATE]: created,
    [SEND('n1')]: () => {
      page.state().closeDraft()
      page.state().openDraft()
      page.state().updateDraft({ cwd: CWD })
      return reply({ error: 'busy' }, 500)
    },
  })
  assert.equal(await page.state().submitDraft('hello'), false)
  assert.equal(page.state().draft.pendingSessionId, undefined)
  assert.equal(page.state().selectedId, null)
})

test('a draft that was left while its first prompt was on its way is not promoted', async (t) => {
  const page = await leftForDisk(t, sent)
  assert.equal(await page.state().submitDraft('hello'), true)
  await settle()
  const after = page.state()
  assert.deepEqual([after.selectedId, after.draft, after.firstTurn], ['disk', null, null])
  assert.deepEqual(after.sessions.map((session) => session.id).sort(), ['disk', 'n1'])
  assert.equal(after.states.n1.status, 'working')
  assert.equal(page.sessions.instanceKey(after, 'n1'), 'n1')
})

test('the same draft opened again meanwhile is still the one that is promoted', async (t) => {
  const page = await withDraft(t, {
    [CREATE]: created,
    [SEND('n1')]: () => {
      page.state().openDraft()
      return sent
    },
  })
  const key = page.state().draft.key
  assert.equal(await page.state().submitDraft('hello'), true)
  assert.deepEqual([page.state().selectedId, page.state().draft], ['n1', null])
  assert.equal(page.sessions.instanceKey(page.state(), 'n1'), key)
})

test('reading the history of a promoted session keeps its instance key', async (t) => {
  const page = await withDraft(t, {
    [CREATE]: created,
    [SEND('n1')]: sent,
    'GET /api/sessions/n1': reply({ session: meta('n1'), events: [] }),
  })
  const key = page.state().draft.key
  await page.state().submitDraft('hello')
  page.store.setState((store) => ({ loaded: { ...store.loaded, n1: { ...store.loaded.n1, loaded: false } } }))
  await page.state().selectSession('n1')
  assert.equal(page.sessions.instanceKey(page.state(), 'n1'), key)
})

test('a changed create-time value forgets the created session', async (t) => {
  const page = await startStore(t)
  const draft = { cwd: CWD, permissionMode: 'plan', model: '', effort: '', pendingSessionId: 'n1' }
  const pending = (patch) => {
    page.store.setState({ draft })
    page.state().updateDraft(patch)
    return page.state().draft.pendingSessionId
  }
  assert.equal(pending({ ...draft }), 'n1')
  for (const patch of [{ cwd: 'D:\\x' }, { model: 'x' }, { effort: 'low' }, { permissionMode: 'default' }]) {
    assert.equal(pending(patch), undefined, JSON.stringify(patch))
  }
  page.store.setState({ draft: null })
  page.state().updateDraft({ cwd: 'D:\\x' })
  assert.equal(page.state().draft, null)
})

test('nothing is created without a draft, a cwd or a prompt', async (t) => {
  const page = await withDraft(t, {}, { cwd: ' ' })
  assert.equal(await page.state().submitDraft('hello'), false)
  page.state().updateDraft({ cwd: CWD })
  assert.equal(await page.state().submitDraft('  '), false)
  page.state().closeDraft()
  assert.equal(await page.state().submitDraft('hello'), false)
  assert.deepEqual(page.sent(), [])
})
