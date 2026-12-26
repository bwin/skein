// The first send to a session without a process (decisions 39 and 40): it is
// consent-gated, carries the start settings and starts the process. Viewing a
// session and editing a queued prompt start nothing.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CONSENT,
  CWD,
  NO_SERVERS,
  SEND,
  inspection,
  meta,
  onlySession,
  reply,
  row,
  settle,
  startStore,
  state,
} from './store-harness.mjs'

const SELECTION = { hash: 'h1', servers: ['files'] }

/** A session `s1` on disk, with no process. */
async function onDisk(t, routes, seed = {}) {
  const page = await startStore(t, { routes })
  page.store.setState({ ...onlySession(), ...seed })
  return page
}

const answer = async (page, decision) => {
  await settle()
  page.state().resolveMcpConsent(decision)
}

test('without project servers the send inspects, then posts the start effort once', async (t) => {
  const page = await onDisk(t, {
    [CONSENT]: reply(NO_SERVERS),
    [SEND('s1')]: reply({ state: state('s1', 'starting') }),
  })
  page.state().setStartSettings('s1', { effort: 'high' })
  assert.equal(await page.state().send('s1', 'hello'), true)
  assert.deepEqual(page.requests, [
    { name: CONSENT },
    { name: SEND('s1'), body: { text: 'hello', effort: 'high', mcpConsent: null } },
  ])
  assert.equal(page.state().states.s1.status, 'starting')
  assert.equal(page.state().mcpConsent, null)
  // The choice stays until the process reports its applied settings.
  assert.deepEqual(page.state().startSettings, { s1: { effort: 'high' } })
})

// An untouched effort sends no effort key: session-settings.test.mjs, "a send to a saved
// session carries only what is chosen, not what it remembers".

/** A project with servers; the send of `hello` waits for the sheet. */
async function atSheet(t) {
  const page = await onDisk(t, {
    [CONSENT]: reply(inspection()),
    [SEND('s1')]: reply({ state: state('s1', 'starting') }),
  })
  return { page, sending: page.state().send('s1', 'hello') }
}

test('a project with servers opens the sheet before anything is posted', async (t) => {
  const { page, sending } = await atSheet(t)
  await settle()
  assert.deepEqual(page.sent(), [CONSENT])
  const request = page.state().mcpConsent
  assert.deepEqual([request.mode, request.cwd, request.projectName], ['attach', CWD, 'repo'])
  await answer(page, { servers: ['files', 'unknown', 'files'] })
  assert.equal(await sending, true)
  assert.deepEqual(page.requests[0].body, { text: 'hello', mcpConsent: SELECTION })
  assert.equal(page.state().mcpConsent, null)
  // A non-empty approval is stored for this file version.
  assert.deepEqual(JSON.parse(page.stored()['skein.mcpConsent.v1']), { key: SELECTION })

  page.store.setState({ states: {} })
  page.sent()
  assert.equal(await page.state().send('s1', 'again'), true)
  assert.deepEqual(page.sent(), [CONSENT, SEND('s1')])
})

test('"start without" posts an empty selection and is not stored', async (t) => {
  const { page, sending } = await atSheet(t)
  await answer(page, { servers: [] })
  assert.equal(await sending, true)
  assert.deepEqual(page.requests[1].body.mcpConsent, { hash: 'h1', servers: [] })
  assert.equal(page.stored()['skein.mcpConsent.v1'], undefined)
})

test('cancelling the sheet posts nothing and keeps the prompt with the caller', async (t) => {
  const { page, sending } = await atSheet(t)
  await answer(page, { cancel: true })
  assert.equal(await sending, false)
  assert.deepEqual(page.sent(), [CONSENT])
  assert.equal(page.state().error, null)
  assert.equal(page.state().loaded.s1.events.length, 0)
})

for (const status of [428, 409]) {
  test(`a stale answer (${status}) opens the sheet once more and retries`, async (t) => {
    const page = await onDisk(t, {
      [CONSENT]: reply(NO_SERVERS),
      [SEND('s1')]: [
        reply({ error: 'stale', code: 'consent', consent: inspection('h2') }, status),
        reply({ state: state('s1', 'starting') }),
      ],
    })
    page.state().setStartSettings('s1', { effort: 'max' })
    const sending = page.state().send('s1', 'hello')
    await answer(page, { servers: ['files'] })
    assert.equal(await sending, true)
    assert.deepEqual(
      page.requests.map((request) => request.body?.mcpConsent),
      [undefined, null, { hash: 'h2', servers: ['files'] }],
    )
    assert.equal(page.requests[2].body.effort, 'max')
  })
}

test('a second stale answer is an error, not a third try', async (t) => {
  const page = await onDisk(t, {
    [CONSENT]: reply(NO_SERVERS),
    [SEND('s1')]: reply({ error: 'still stale', consent: inspection('h2') }, 428),
  })
  const sending = page.state().send('s1', 'hello')
  await answer(page, { servers: ['files'] })
  assert.equal(await sending, false)
  assert.deepEqual(page.sent(), [CONSENT, SEND('s1'), SEND('s1')])
  assert.equal(page.state().error, 'still stale')
})

test('cancelling the second sheet makes no further post', async (t) => {
  const page = await onDisk(t, {
    [CONSENT]: reply(NO_SERVERS),
    [SEND('s1')]: reply({ error: 'stale', consent: inspection('h2') }, 428),
  })
  const sending = page.state().send('s1', 'hello')
  await answer(page, { cancel: true })
  assert.equal(await sending, false)
  assert.deepEqual(page.sent(), [CONSENT, SEND('s1')])
  assert.equal(page.state().error, null)
})

test('a failed inspection does not gate the send', async (t) => {
  const page = await onDisk(t, {
    [CONSENT]: reply({ error: 'cannot read' }, 500),
    [SEND('s1')]: reply({ state: state('s1', 'starting') }),
  })
  assert.equal(await page.state().send('s1', 'hello'), true)
  assert.deepEqual(page.sent(), [CONSENT, SEND('s1')])
})

test('a second request supersedes the open sheet and cancels the first', async (t) => {
  const page = await onDisk(
    t,
    {
      [CONSENT]: [reply(inspection('h1')), reply(inspection('h2'))],
      [SEND('s2')]: reply({ state: state('s2', 'starting') }),
    },
    { sessions: [meta('s1'), meta('s2')] },
  )
  const first = page.state().send('s1', 'one')
  await settle()
  const second = page.state().send('s2', 'two')
  await settle()
  assert.equal(await first, false)
  assert.equal(page.state().mcpConsent.info.hash, 'h2')
  await answer(page, { servers: ['files'] })
  assert.equal(await second, true)
  assert.deepEqual(page.sent(), [CONSENT, CONSENT, SEND('s2')])
})

test('a live process takes the prompt with no gate and no start settings', async (t) => {
  for (const status of ['starting', 'active']) {
    const page = await onDisk(
      t,
      { [SEND('s1')]: reply({ state: state('s1', status, { revision: 2 }) }) },
      { states: { s1: state('s1', status) }, startSettings: { s1: { effort: 'high' } } },
    )
    assert.equal(await page.state().send('s1', 'hello'), true)
    assert.deepEqual(page.requests, [{ name: SEND('s1'), body: { text: 'hello' } }])
  }
})

test('a refused send reports the error; a blank prompt is ignored', async (t) => {
  const page = await onDisk(t, {
    [CONSENT]: reply(NO_SERVERS),
    [SEND('s1')]: reply({ error: 'claude not found' }, 500),
  })
  assert.equal(await page.state().send('s1', '   '), false)
  assert.deepEqual(page.sent(), [])
  assert.equal(await page.state().send('s1', 'hello'), false)
  assert.equal(page.state().error, 'claude not found')
})

test('the start effort is dropped once the applied settings are read', async (t) => {
  const page = await onDisk(t, {
    'GET /api/sessions/s1/settings': reply({ applied: { model: 'haiku', effort: 'high' } }),
  })
  page.state().setStartSettings('s1', { effort: 'high' })
  page.state().setStartSettings('s2', { effort: 'low' })
  const applied = await page.state().getSessionSettings('s1')
  assert.equal(applied.effort, 'high')
  assert.deepEqual(page.state().startSettings, { s2: { effort: 'low' } })
  assert.deepEqual(page.state().sessionSettings.s1, {
    applied, loading: false, saving: false, loaded: true, error: null, process: null,
  })
  page.state().setStartSettings('s2', { effort: '' })
  assert.deepEqual(page.state().startSettings, {})
})

test('a refused effort change keeps the applied value', async (t) => {
  const page = await onDisk(t, {
    'POST /api/sessions/s1/settings': [
      reply({ applied: { effort: 'low' } }),
      reply({ error: 'not now' }, 409),
      reply({}),
    ],
  })
  assert.equal((await page.state().changeSessionSettings('s1', { effort: 'low' })).effort, 'low')
  for (const error of ['not now', 'Settings response is missing applied state.']) {
    assert.equal(await page.state().changeSessionSettings('s1', { effort: '' }), null)
    assert.equal(page.state().sessionSettings.s1.applied.effort, 'low')
    assert.equal(page.state().sessionSettings.s1.error, error)
    assert.equal(page.state().sessionSettings.s1.saving, false)
  }
  assert.deepEqual(page.requests.map((request) => request.body), [
    { effort: 'low' }, { effort: null }, { effort: null },
  ])
})

test('selecting a session only reads it, and reads it once', async (t) => {
  const page = await startStore(t, {
    routes: { 'GET /api/sessions/s1': reply({ session: meta('s1'), events: [] }) },
  })
  page.store.setState({ states: { s1: state('s1', 'exited') } })
  await page.state().selectSession('s1')
  await page.state().selectSession('s1')
  assert.deepEqual(page.sent(), ['GET /api/sessions/s1'])
  assert.equal(page.state().mcpConsent, null)
  assert.equal(page.state().states.s1.status, 'exited')
})

test('selecting a session with a restored queue sends nothing', async (t) => {
  const page = await startStore(t, {
    stored: { 'skein.queues.v1.s1': JSON.stringify([row('q1')]) },
    routes: { 'GET /api/sessions/s1': reply({ session: meta('s1'), events: [] }) },
  })
  await page.state().selectSession('s1')
  await settle()
  assert.deepEqual(page.sent(), ['GET /api/sessions/s1'])
  assert.deepEqual(
    page.state().loaded.s1.events.map((entry) => entry.event.uuid),
    ['queued-q1'],
  )
})

test('editing or cancelling a queued prompt without a process starts nothing', async (t) => {
  for (const status of [undefined, 'idle', 'exited', 'error']) {
    const page = await onDisk(t, {}, {
      states: status ? { s1: state('s1', status) } : {},
      queues: { s1: [row('a'), row('b'), row('c')] },
    })
    assert.equal(page.state().editQueued('s1', 'a'), 'prompt a')
    assert.equal(page.state().cancelQueued('s1', 'b'), true)
    await settle()
    assert.deepEqual(page.sent(), [], String(status))
    assert.deepEqual(page.state().queues.s1.map((item) => item.id), ['c'])
  }
})

test('retrying a queued prompt without a process goes through the gate', async (t) => {
  const page = await onDisk(
    t,
    {
      [CONSENT]: reply(inspection()),
      [SEND('s1')]: reply({ state: state('s1', 'starting') }),
    },
    { states: { s1: state('s1', 'exited') }, queues: { s1: [row('f', { state: 'failed', error: 'x' })] } },
  )
  const cancelled = page.state().retryQueued('s1', 'f')
  await answer(page, { cancel: true })
  await cancelled
  assert.deepEqual(page.sent(), [CONSENT])
  assert.deepEqual(page.state().queues.s1.map((item) => [item.id, item.state]), [['f', 'queued']])

  page.store.setState({ queues: { s1: [row('f', { state: 'failed', error: 'x' })] } })
  const retried = page.state().retryQueued('s1', 'f')
  await answer(page, { servers: ['files'] })
  await retried
  assert.deepEqual(page.requests.at(-1).body, { text: 'prompt f', mcpConsent: SELECTION })
  assert.deepEqual(page.state().queues.s1, [])
})
