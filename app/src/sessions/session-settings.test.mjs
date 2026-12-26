// Model, effort and permission mode of one session: what a start carries, what
// the control shows, and what a refused change leaves behind.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../tests/helpers/load-ts.mjs'
import {
  CONSENT, CWD, NO_SERVERS, SEND, meta, onlySession, reply, row, settle, startStore, state,
} from './store-harness.mjs'

const url = (name) => new URL(name, import.meta.url)
const [start, view, models] = await loadTs([
  url('./start-settings.ts'), url('./session-settings.ts'), url('../models.ts'),
])
const SETTINGS = 'POST /api/sessions/s1/settings'
const ALL = { model: 'haiku', effort: 'low', permissionMode: 'default' }

test('a start carries exactly the chosen values, in every combination', () => {
  const keys = Object.keys(ALL)
  for (let bits = 0; bits < 8; bits += 1) {
    const chosen = Object.fromEntries(keys.filter((_, i) => bits & (1 << i)).map((key) => [key, ALL[key]]))
    const blanks = Object.fromEntries(keys.map((key) => [key, '']))
    assert.deepEqual(start.startSettingsBody({ ...blanks, ...chosen }), chosen)
    const map = start.withStartSettings({}, 's1', chosen)
    assert.deepEqual(map, bits ? { s1: chosen } : {})
    // Taking every choice back leaves no record.
    assert.deepEqual(start.withStartSettings(map, 's1', blanks), {})
  }
  assert.deepEqual(start.startSettingsBody(undefined), {})
  assert.deepEqual(start.withStartSettings({ s1: ALL }, 's1', { effort: 'max' }), { s1: { ...ALL, effort: 'max' } })
})

test('the model of the next start: shown and sent', () => {
  assert.deepEqual(start.nextStartModel(undefined, undefined), { shown: '', sent: '' })
  assert.deepEqual(start.nextStartModel('', 'claude-x'), { shown: 'claude-x', sent: '' })
  assert.deepEqual(start.nextStartModel('haiku', 'claude-x'), { shown: 'haiku', sent: 'haiku' })
})

test('the effort of the next start: chosen, last applied, recorded, then blank', () => {
  assert.deepEqual(start.nextStartEffort(undefined, undefined, undefined), { shown: '', sent: '' })
  assert.deepEqual(start.nextStartEffort('', 'low', 'max'), { shown: 'low', sent: '' })
  assert.deepEqual(start.nextStartEffort('', null, 'max'), { shown: 'max', sent: '' })
  assert.deepEqual(start.nextStartEffort('high', 'low', 'max'), { shown: 'high', sent: 'high' })
  // A value that is not a level counts as not recorded, as on the server.
  assert.deepEqual(start.nextStartEffort('', 'huge', 'ultra'), { shown: '', sent: '' })
})

test('the model of the next start shows the recorded one last', () => {
  assert.deepEqual(start.nextStartModel('', null, 'claude-disk'), { shown: 'claude-disk', sent: '' })
  assert.deepEqual(start.nextStartModel('', 'claude-x[1m]', 'claude-disk'), { shown: 'claude-x[1m]', sent: '' })
  assert.deepEqual(start.nextStartModel('haiku', 'claude-x', 'claude-disk'), { shown: 'haiku', sent: 'haiku' })
})

test('the mode of the next start: last applied, then recorded, then the default', () => {
  assert.equal(start.inheritedStartMode('plan', 'default'), 'plan')
  assert.equal(start.inheritedStartMode(null, 'bypassPermissions'), 'bypassPermissions')
  assert.equal(start.inheritedStartMode(null, 'bogus'), 'default')
  assert.equal(start.inheritedStartMode(null, null), 'acceptEdits')
})

const entry = (alias, id, context = null, kind = 'model') => ({ alias, id, label: alias, context, kind })

test('an applied model matches an entry only when exactly one fits', () => {
  const list = [
    entry('', 'id-fable', null, 'default'), entry('best', 'id-opus', null, 'best'),
    entry('opus', 'id-opus'), entry('haiku', 'id-haiku'), entry('fable', 'id-fable'),
    entry('opus[1m]', 'id-opus', '1m'), entry('sonnet', 'id-sonnet'), entry('sonnet[1m]', 'id-sonnet[1m]', '1m'),
  ]
  const match = (value) => models.matchModel(list, value)
  assert.equal(match('id-haiku'), 'haiku')
  assert.equal(match('id-fable'), 'fable', 'the CLI default is no entry of its own')
  assert.equal(match('opus'), 'opus')
  assert.equal(match('id-opus'), 'id-opus', 'best, opus and opus[1m] share it')
  assert.equal(match('id-opus[1m]'), 'opus[1m]')
  assert.equal(match('id-sonnet'), 'sonnet')
  assert.equal(match('id-sonnet[1m]'), 'sonnet[1m]')
  assert.equal(match('id-haiku[1m]'), 'id-haiku[1m]')
  assert.equal(match('unknown'), 'unknown')
  assert.equal(match(''), '')
  assert.equal(models.matchModel([], 'id-haiku'), 'id-haiku')
})

const applied = (extra) => ({ model: 'id-x', effort: 'high', ...extra })
const record = (extra) => ({ applied: applied(), loading: false, saving: false, loaded: true, error: null, ...extra })
const show = (extra) =>
  view.settingsView({
    session: { model: null, effort: null, permissionMode: null }, state: undefined, status: 'idle',
    settings: undefined, chosen: {}, ...extra,
  })
const running = (extra = {}, settings = record()) => {
  const now = state('s1', 'active', { model: 'id-x', permissionMode: 'acceptEdits', ...extra })
  return show({ state: now, status: now.status, settings })
}

test('without a process the control shows the choice, else what the server will use', () => {
  const nothing = show()
  assert.deepEqual(nothing.value, { model: '', effort: '', permissionMode: 'acceptEdits' })
  assert.deepEqual(nothing.blocked, { defaultModel: null, defaultEffort: null, bypass: null })
  assert.equal(nothing.busy, null)
  assert.deepEqual(show({ chosen: ALL }).value, ALL)

  const ended = { state: state('s1', 'exited', { model: 'id-x', permissionMode: 'plan' }), status: 'exited', settings: record({ error: 'old' }) }
  assert.deepEqual(show(ended).value, { model: 'id-x', effort: '', permissionMode: 'plan' })
  assert.match(show(ended).blocked.defaultModel, /last ran with/)
  assert.equal(show(ended).error, null)
})

test('a saved session shows the model and effort it last used, until one is chosen', () => {
  const session = { model: 'id-disk', effort: 'xhigh', permissionMode: 'plan' }
  const saved = show({ session })
  assert.deepEqual(saved.value, { model: 'id-disk', effort: 'xhigh', permissionMode: 'plan' })
  assert.match(saved.blocked.defaultModel, /last ran with/)
  assert.match(saved.blocked.defaultEffort, /last ran with/)
  // A choice beats it, value by value.
  assert.deepEqual(show({ session, chosen: { effort: 'low' } }).value, { model: 'id-disk', effort: 'low', permissionMode: 'plan' })
  // The last applied values of this run beat the recorded ones, also after the process ended.
  const ended = { session, state: state('s1', 'exited', { model: 'id-x[1m]', effort: 'max', permissionMode: 'plan' }), status: 'exited' }
  assert.deepEqual(show(ended).value, { model: 'id-x[1m]', effort: 'max', permissionMode: 'plan' })
  // An effort that is not a level is not recorded.
  assert.equal(show({ session: { ...session, effort: 'ultra' } }).value.effort, '')
  assert.equal(show({ session: { ...session, effort: 'ultra' } }).blocked.defaultEffort, null)
})

test('with a process it shows what is applied, whatever waits for a start', () => {
  const now = running({ permissionMode: 'plan' })
  assert.deepEqual(now.value, { model: 'id-x', effort: 'high', permissionMode: 'plan' })
  assert.match(now.blocked.bypass, /before a session starts/)
  assert.ok(now.blocked.defaultModel)
  assert.equal(now.busy, null)
  assert.equal(view.warnsOfBypass(now), false)
  assert.equal(view.warnsOfBypass(running({ permissionMode: 'bypassPermissions' })), false)
  assert.equal(view.warnsOfBypass(show({ chosen: { permissionMode: 'bypassPermissions' } })), true)
})

test('while it reads, changes, stops or starts nothing can be chosen', () => {
  const reading = running({}, null)
  assert.deepEqual([reading.effortPending, Boolean(reading.busy)], [true, true])
  const saving = running({}, record({ saving: true, requested: { model: 'haiku', effort: '' } }))
  assert.deepEqual(saving.value, { model: 'haiku', effort: '', permissionMode: 'acceptEdits' })
  assert.ok(saving.busy)
  assert.ok(running({ stopping: true }).busy)
  assert.ok(show({ status: 'starting', chosen: ALL }).busy)
  assert.deepEqual(show({ status: 'starting', chosen: ALL }).value, ALL)
  const failed = running({}, record({ applied: null, error: 'no answer' }))
  assert.deepEqual([failed.effortUnknown, failed.busy, failed.error], [true, null, 'no answer'])
})

test('the effort of an earlier process is not shown for a new one', () => {
  const old = record({ process: 1, loading: true })
  assert.equal(running({ startedAt: 2 }, old).effortPending, true)
  assert.equal(running({ startedAt: 1 }, old).effortPending, false)
})

async function live(t, routes, seed = {}) {
  const page = await startStore(t, { routes })
  page.store.setState({
    ...onlySession('active', { revision: 3, model: 'id-x', permissionMode: 'acceptEdits' }),
    sessionSettings: { s1: record() }, ...seed,
  })
  return page
}

test('a refused change takes over what the answer says is applied', async (t) => {
  const refusal = {
    error: 'The model does not exist.', code: 'model_unknown', field: 'model',
    changed: [], applied: { model: 'id-y', effort: 'max', permissionMode: 'plan' },
  }
  const page = await live(t, { [SETTINGS]: [reply(refusal, 400), reply({ error: 'gone', applied: null }, 409)] })
  assert.equal(await page.state().changeSessionSettings('s1', { model: 'nope' }), null)
  const after = () => [
    page.state().sessionSettings.s1.applied.effort, page.state().sessionSettings.s1.error,
    page.state().states.s1.model, page.state().states.s1.permissionMode,
  ]
  assert.deepEqual(after(), ['max', 'The model does not exist.', 'id-y', 'plan'])
  await page.state().changeSessionSettings('s1', { permissionMode: 'default' })
  assert.deepEqual(after(), ['max', 'gone', 'id-y', 'plan'])
  assert.deepEqual(page.requests.map((request) => request.body), [{ model: 'nope' }, { permissionMode: 'default' }])
})

test('a second change waits for the first, and an older read does not undo it', async (t) => {
  let answerRead
  const page = await live(t, {
    [SETTINGS]: reply({ applied: applied({ effort: 'low' }), changed: ['effort'] }),
    'GET /api/sessions/s1/settings': () => new Promise((resolve) => { answerRead = resolve }),
  })
  const reading = page.state().getSessionSettings('s1')
  const first = page.state().changeSessionSettings('s1', { effort: 'low' })
  assert.deepEqual(page.state().sessionSettings.s1.requested, { effort: 'low' })
  assert.equal(await page.state().changeSessionSettings('s1', { effort: 'max' }), null)
  await first
  answerRead(reply({ applied: applied({ effort: 'high' }) }))
  await reading
  assert.equal(page.state().sessionSettings.s1.applied.effort, 'low')
  assert.equal(page.state().sessionSettings.s1.loading, false)
  assert.equal(page.requests.length, 2)
})

test('an answer does not overwrite a newer state of the stream', async (t) => {
  const page = await live(t, {
    [SETTINGS]: () => {
      page.store.setState({ states: { s1: state('s1', 'active', { revision: 4, model: 'id-x', permissionMode: 'plan' }) } })
      return reply({ applied: applied({ permissionMode: 'default' }), changed: ['permissionMode'] })
    },
  })
  await page.state().changeSessionSettings('s1', { permissionMode: 'default' })
  assert.equal(page.state().states.s1.permissionMode, 'plan')
})

test('the effort a process reports goes into the session state, for the next start', async (t) => {
  const page = await live(t, { 'GET /api/sessions/s1/settings': reply({ applied: applied({ effort: 'low' }) }) })
  await page.state().getSessionSettings('s1')
  assert.equal(page.state().states.s1.effort, 'low')
  page.store.setState({ states: { s1: state('s1', 'exited', { revision: 3, model: 'id-x', effort: 'low' }) } })
  assert.equal(show({ state: page.state().states.s1, status: 'exited' }).value.effort, 'low')
})

const stopped = { states: { s1: state('s1', 'exited', { revision: 3 }) }, startSettings: { s1: ALL } }
const starts = { [CONSENT]: reply(NO_SERVERS), [SEND('s1')]: reply({ state: state('s1', 'starting', { revision: 4 }) }) }
const STARTED = { ...ALL, mcpConsent: null }

for (const [name, queue, act, text] of [
  ['a send', [], (store) => store.send('s1', 'hello'), 'hello'],
  ['a retry', [row('f', { state: 'failed' })], (store) => store.retryQueued('s1', 'f'), 'prompt f'],
  ['a steered prompt', [row('a'), row('b')], (store) => store.steerQueued('s1', 'b'), 'prompt b'],
  ['a resumed prompt', [row('p', { paused: true })], (store) => store.resumeQueued('s1', 'p'), 'prompt p'],
]) {
  test(`${name} that starts the process carries all three choices`, async (t) => {
    const page = await live(t, starts, { ...stopped, queues: { s1: queue } })
    await act(page.state())
    await settle()
    const sent = page.requests.find((request) => request.name === SEND('s1'))
    assert.deepEqual(sent.body, { text, ...STARTED })
  })
}

test('a send to a saved session carries only what is chosen, not what it remembers', async (t) => {
  const remembered = { sessions: [meta('s1', { model: 'id-disk', effort: 'xhigh' })], states: { s1: state('s1', 'exited', { revision: 3, model: 'id-x', effort: 'low' }) }, startSettings: {} }
  const page = await live(t, starts, remembered)
  await page.state().send('s1', 'hello')
  await settle()
  const sent = page.requests.find((request) => request.name === SEND('s1'))
  assert.deepEqual(sent.body, { text: 'hello', mcpConsent: null })
})

test('a draft whose process has ended starts it again with its choices', async (t) => {
  const page = await live(t, {
    [CONSENT]: reply(NO_SERVERS),
    'POST /api/sessions': reply({ session: meta('s1'), state: state('s1', 'starting') }),
    [SEND('s1')]: [reply({ error: 'claude ended' }, 500), reply({ state: state('s1', 'working', { revision: 9 }) })],
  }, { sessions: [], states: {}, sessionSettings: {} })
  page.state().openDraft()
  page.state().updateDraft({ cwd: CWD, ...ALL })
  assert.equal(await page.state().submitDraft('hello'), false)
  page.store.setState({ states: { s1: state('s1', 'exited', { revision: 2 }) } })
  page.sent()
  assert.equal(await page.state().submitDraft('hello'), true)
  assert.deepEqual(page.requests, [{ name: CONSENT }, { name: SEND('s1'), body: { text: 'hello', ...STARTED } }])
})
