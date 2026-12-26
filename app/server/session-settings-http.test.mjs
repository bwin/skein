// Model, mode and effort per session over the registry and the HTTP routes
// (W2.21), with the fixture CLI stub in place of the CLI. Decision 39 holds:
// only a send starts a process; viewing and settings requests start nothing.
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { SessionRegistry } from './session-registry.mjs'
import { createSessionsHttp } from './sessions-http.mjs'
import { once, useStubCli } from './stub-cli.mjs'
import {
  argOf,
  call,
  helloTranscript,
  serverEnv,
  stopped,
  tempProject,
  writeTranscript,
} from './test-http.mjs'

const ID = 'a0b1c2d3-0000-4000-8000-0000000000bb'
const ENV_ROOT = serverEnv('skein-settings-env-')
process.env.SKEIN_ATTACHMENTS_DIR = path.join(ENV_ROOT, 'attachments')

/** A registry and transport over a temp project; one on-disk session when `mode` is given. */
function setup(t, mode) {
  const dir = tempProject(ENV_ROOT)
  if (mode !== undefined) writeTranscript(dir, ID, helloTranscript(mode))
  const registry = new SessionRegistry(dir.registryOptions)
  const transport = createSessionsHttp(registry)
  t.after(() => transport.close())
  return { registry, transport, cwd: dir.cwd }
}

const settingsUrl = `/api/sessions/${ID}/settings`
const sendUrl = `/api/sessions/${ID}/send`
const ended = (registry) => stopped(registry.records.get(ID).live)

test('a send starts with model, mode and effort; the state carries what the process applied', async (t) => {
  const spawns = useStubCli(t)
  const { registry, transport } = setup(t, 'plan')
  const sent = await call(transport, 'POST', sendUrl, { text: 'go', model: 'haiku', permissionMode: 'default', effort: 'low' })
  assert.equal(sent.status, 200)
  assert.equal(spawns.length, 1)
  assert.equal(argOf(spawns[0], '--model'), 'haiku')
  assert.equal(argOf(spawns[0], '--permission-mode'), 'default')
  assert.equal(argOf(spawns[0], '--effort'), 'low')
  assert.ok(spawns[0].includes('--resume'))
  // The page gets the applied (full) model on the stream, not only the alias.
  const streamed = await once(registry, 'state', (state) => state.model === 'claude-haiku-5-5')
  assert.equal(streamed.permissionMode, 'default')
  const last = registry.stateFor(registry.records.get(ID))
  assert.equal(last.model, 'claude-haiku-5-5')
  assert.equal(last.permissionMode, 'default')
  // The list reports the same.
  const listed = (await registry.list()).sessions.find((s) => s.id === ID)
  assert.equal(listed.model, 'claude-haiku-5-5')
  assert.equal(listed.permissionMode, 'default')
})

test('bad model, mode or effort in a send is a 400 before anything starts', async (t) => {
  const spawns = useStubCli(t)
  const { transport } = setup(t, 'default')
  for (const [body, code] of [
    [{ text: 'go', model: 7 }, 'invalid_model'],
    [{ text: 'go', permissionMode: 'plan' }, 'invalid_permission_mode'],
    [{ text: 'go', permissionMode: 'bogus' }, 'invalid_permission_mode'],
    [{ text: 'go', effort: 'huge' }, 'invalid_effort'],
  ]) {
    const answer = await call(transport, 'POST', sendUrl, body)
    assert.equal(answer.status, 400, JSON.stringify(body))
    assert.equal(answer.body.code, code)
  }
  assert.equal(spawns.length, 0)
})

test('bypass is allowed at a start; a send to a running process ignores the new values', async (t) => {
  const spawns = useStubCli(t)
  const { registry, transport } = setup(t, 'default')
  await call(transport, 'POST', sendUrl, { text: 'one', permissionMode: 'bypassPermissions' })
  assert.equal(argOf(spawns[0], '--permission-mode'), 'bypassPermissions')
  const first = (await call(transport, 'GET', settingsUrl)).body.applied
  assert.deepEqual([first.model, first.effort, first.permissionMode], ['claude-opus-disk', null, 'bypassPermissions'])
  const again = await call(transport, 'POST', sendUrl, { text: 'two', model: 'opus', permissionMode: 'default', effort: 'max' })
  assert.equal(again.status, 200)
  assert.equal(spawns.length, 1)
  const settings = await call(transport, 'GET', settingsUrl)
  assert.deepEqual(settings.body.applied, first)
  // But a bad value is still refused, not ignored.
  assert.equal((await call(transport, 'POST', sendUrl, { text: 'three', effort: 'huge' })).status, 400)
  await ended(registry)
})

test('settings: GET and POST answer what the process reports', async (t) => {
  useStubCli(t)
  const { registry, transport } = setup(t, 'default')
  await call(transport, 'POST', sendUrl, { text: 'go', model: 'haiku', permissionMode: 'acceptEdits', effort: 'low' })
  const got = await call(transport, 'GET', settingsUrl)
  assert.equal(got.status, 200)
  assert.deepEqual(
    [got.body.applied.model, got.body.applied.effort, got.body.applied.permissionMode],
    ['claude-haiku-5-5', 'low', 'acceptEdits'],
  )

  // The existing { effort } request and its answer keep working.
  const effortOnly = await call(transport, 'POST', settingsUrl, { effort: 'max' })
  assert.equal(effortOnly.status, 200)
  assert.equal(effortOnly.body.applied.effort, 'max')
  assert.deepEqual(effortOnly.body.changed, ['effort'])
  assert.equal(effortOnly.body.applied.model, 'claude-haiku-5-5')

  const all = await call(transport, 'POST', settingsUrl, { model: 'sonnet', permissionMode: 'default', effort: null })
  assert.equal(all.status, 200)
  assert.deepEqual(all.body.changed, ['model', 'permissionMode', 'effort'])
  assert.deepEqual(
    [all.body.applied.model, all.body.applied.permissionMode, all.body.applied.effort],
    ['claude-sonnet-5-5', 'default', null],
  )
  const state = registry.stateFor(registry.records.get(ID))
  assert.equal(state.model, 'claude-sonnet-5-5')
  assert.equal(state.permissionMode, 'default')
  await ended(registry)
})

test('settings: refusals are 400 or 409 with a code, and apply nothing', async (t) => {
  useStubCli(t)
  const { registry, transport } = setup(t, 'default')
  await call(transport, 'POST', sendUrl, { text: 'go', model: 'haiku', permissionMode: 'acceptEdits' })
  const refused = async (body, status, code) => {
    const answer = await call(transport, 'POST', settingsUrl, body)
    assert.equal(answer.status, status, JSON.stringify(body))
    assert.equal(answer.body.code, code)
    assert.equal(typeof answer.body.error, 'string')
    return answer.body
  }
  await refused({}, 400, 'empty_change')
  await refused({ permissionMode: 'plan' }, 400, 'invalid_permission_mode')
  await refused({ model: '' }, 400, 'invalid_model')
  await refused({ effort: 'huge', model: 'sonnet' }, 400, 'invalid_effort')
  const bypass = await refused({ model: 'sonnet', permissionMode: 'bypassPermissions' }, 409, 'bypass_only_at_start')
  assert.match(bypass.error, /only be chosen when a session starts/)
  const after = await call(transport, 'GET', settingsUrl)
  // Not even the model from the same refused request was applied.
  assert.equal(after.body.applied.model, 'claude-haiku-5-5')
  assert.equal(after.body.applied.permissionMode, 'acceptEdits')
  await ended(registry)
})

test('settings: a bypass process may go to a safer mode, but not back', async (t) => {
  useStubCli(t)
  const { registry, transport } = setup(t, 'default')
  await call(transport, 'POST', sendUrl, { text: 'go', permissionMode: 'bypassPermissions' })
  const safer = await call(transport, 'POST', settingsUrl, { permissionMode: 'default' })
  assert.equal(safer.status, 200)
  assert.equal(safer.body.applied.permissionMode, 'default')
  // The stub (like the CLI) would allow it for this process; Skein refuses.
  const back = await call(transport, 'POST', settingsUrl, { permissionMode: 'bypassPermissions' })
  assert.equal(back.status, 409)
  assert.equal(back.body.code, 'bypass_only_at_start')
  await ended(registry)
})

test('settings: a model the CLI does not know is a 400 that says what was applied', async (t) => {
  useStubCli(t)
  const { registry, transport } = setup(t, 'default')
  await call(transport, 'POST', sendUrl, { text: 'go', model: 'haiku', permissionMode: 'acceptEdits' })
  const answer = await call(transport, 'POST', settingsUrl, { permissionMode: 'default', model: 'nope-model' })
  assert.equal(answer.status, 400)
  assert.equal(answer.body.code, 'model_unknown')
  assert.equal(answer.body.field, 'model')
  assert.deepEqual(answer.body.changed, [])
  assert.equal(answer.body.applied.model, 'claude-haiku-5-5')
  assert.equal(answer.body.applied.permissionMode, 'acceptEdits')
  await ended(registry)
})

test('without a process: viewing starts nothing and settings are refused with the same 409', async (t) => {
  const spawns = useStubCli(t)
  const { transport } = setup(t, 'default')
  assert.equal((await call(transport, 'GET', `/api/sessions/${ID}`)).status, 200)
  for (const [method, body] of [['GET'], ['POST', { model: 'haiku' }], ['POST', { effort: 'low' }]]) {
    const answer = await call(transport, method, settingsUrl, body)
    assert.equal(answer.status, 409)
    assert.match(answer.body.error, /not live/)
  }
  assert.equal(spawns.length, 0)
})

test('after the process ended the last applied values stay and are used at the next start', async (t) => {
  const spawns = useStubCli(t)
  const { registry, transport } = setup(t, 'plan')
  await call(transport, 'POST', sendUrl, { text: 'one', model: 'haiku', permissionMode: 'acceptEdits' })
  await call(transport, 'POST', settingsUrl, { model: 'sonnet', permissionMode: 'default' })
  await ended(registry)

  const stopped = registry.stateFor(registry.records.get(ID))
  assert.equal(stopped.processStatus, 'exited')
  assert.equal(stopped.model, 'claude-sonnet-5-5')
  assert.equal(stopped.permissionMode, 'default')
  const listed = (await registry.list()).sessions.find((s) => s.id === ID)
  assert.equal(listed.permissionMode, 'default')

  await call(transport, 'POST', sendUrl, { text: 'two' })
  assert.equal(spawns.length, 2)
  assert.equal(argOf(spawns[1], '--permission-mode'), 'default')
  assert.equal(argOf(spawns[1], '--model'), 'claude-sonnet-5-5')
  await ended(registry)

  // A send that names values beats the kept ones.
  await call(transport, 'POST', sendUrl, { text: 'three', model: 'opus', permissionMode: 'acceptEdits' })
  assert.equal(argOf(spawns[2], '--permission-mode'), 'acceptEdits')
  assert.equal(argOf(spawns[2], '--model'), 'opus')
  await ended(registry)
})

test('a session started elsewhere in plan, auto or dontAsk resumes and keeps its mode', async (t) => {
  const spawns = useStubCli(t)
  for (const mode of ['plan', 'auto', 'dontAsk']) {
    const { registry, transport } = setup(t, mode)
    const sent = await call(transport, 'POST', sendUrl, { text: 'go' })
    assert.equal(sent.status, 200, mode)
    assert.equal(argOf(spawns.at(-1), '--permission-mode'), mode)
    assert.equal(registry.stateFor(registry.records.get(ID)).permissionMode, mode)
    await ended(registry)
  }
})

test('a recorded mode the CLI does not know resumes in the strictest mode', async (t) => {
  const spawns = useStubCli(t)
  const { registry, transport } = setup(t, 'someFutureMode')
  const sent = await call(transport, 'POST', sendUrl, { text: 'go' })
  assert.equal(sent.status, 200)
  assert.equal(argOf(spawns[0], '--permission-mode'), 'default')
  await ended(registry)
})

test('a mode the CLI changes by itself reaches the stream and the list', async (t) => {
  useStubCli(t)
  const { registry, transport } = setup(t, 'default')
  await call(transport, 'POST', sendUrl, { text: 'first', permissionMode: 'default' })
  const seen = once(registry, 'state', (state) => state.permissionMode === 'plan')
  await call(transport, 'POST', sendUrl, { text: '[stub:mode plan] go' })
  assert.equal((await seen).permissionMode, 'plan')
  const listed = (await registry.list()).sessions.find((s) => s.id === ID)
  assert.equal(listed.permissionMode, 'plan')
  await ended(registry)
})
