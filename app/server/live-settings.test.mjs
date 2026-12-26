// Model, mode and effort of a running process (W2.21), against the fixture CLI
// stub, which answers the control requests the way CLI 2.1.327 does.
import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import { LiveError } from './live-error.mjs'
import { LiveSession } from './live-session.mjs'
import { once, useStubCli } from './stub-cli.mjs'

process.env.CLAUDE_BIN = 'no-such-claude'
process.env.SKEIN_CONTEXT_WINDOWS_FILE = `${os.tmpdir()}/skein-live-settings-${process.pid}.json`

/** A started stub process; ends with the test. */
async function running(t, start = {}) {
  useStubCli(t)
  const live = new LiveSession({ claudeBin: 'unused' })
  t.after(() => live.dispose())
  live.start(/** @type {any} */ ({ cwd: os.tmpdir(), ...start }))
  await live.getSettings() // the process answers: it is up
  return live
}

async function refusal(promise) {
  try {
    await promise
  } catch (error) {
    assert.ok(error instanceof LiveError, String(error))
    return error
  }
  assert.fail('expected a refusal')
}

test('start with a model alias: the state carries the model the process applied', async (t) => {
  const live = await running(t, { model: 'haiku', permissionMode: 'acceptEdits' })
  assert.equal(live.state.model, 'claude-haiku-5-5')
  assert.equal(live.state.permissionMode, 'acceptEdits')
})

test('set model: answers what the process reports, updates and emits the state', async (t) => {
  const live = await running(t, { model: 'haiku' })
  const states = []
  live.on('state', (state) => states.push(state.model))
  const answer = await live.applySettings({ model: 'sonnet' })
  assert.deepEqual(answer.changed, ['model'])
  assert.equal(answer.applied.model, 'claude-sonnet-5-5')
  assert.equal(live.state.model, 'claude-sonnet-5-5')
  assert.ok(states.includes('claude-sonnet-5-5'))
})

test('an unknown model is a 400 model_unknown; nothing is applied', async (t) => {
  const live = await running(t, { model: 'haiku' })
  const error = await refusal(live.applySettings({ model: 'nope-model' }))
  assert.equal(error.statusCode, 400)
  assert.equal(/** @type {any} */ (error).code, 'model_unknown')
  assert.match(error.message, /not found/)
  assert.deepEqual(/** @type {any} */ (error).extra.changed, [])
  assert.equal(/** @type {any} */ (error).extra.field, 'model')
  assert.equal(/** @type {any} */ (error).extra.applied.model, 'claude-haiku-5-5')
  assert.equal(live.state.model, 'claude-haiku-5-5')
})

test('set mode: the answer and the state carry it; the status event does not end a turn', async (t) => {
  const live = await running(t, { permissionMode: 'acceptEdits' })
  live.state.requesting = true
  const statusEvent = once(live, 'event', (entry) => entry.event.type === 'system' && entry.event.permissionMode === 'default')
  const answer = await live.applySettings({ permissionMode: 'default' })
  assert.deepEqual(answer.changed, ['permissionMode'])
  assert.equal(answer.applied.permissionMode, 'default')
  assert.equal(live.state.permissionMode, 'default')
  // The CLI's status event (status: null, permissionMode) follows its answer.
  await statusEvent
  assert.equal(live.state.requesting, true)
})

test('bypass: the CLI refuses it unless the process started with it', async (t) => {
  const plain = await running(t, { permissionMode: 'acceptEdits' })
  const error = await refusal(plain.applySettings({ permissionMode: 'bypassPermissions' }))
  assert.equal(error.statusCode, 409)
  assert.equal(/** @type {any} */ (error).code, 'bypass_only_at_start')
  assert.equal(plain.state.permissionMode, 'acceptEdits')
})

test('a later field that the CLI refuses leaves the earlier ones applied and says so', async (t) => {
  const live = await running(t, { model: 'haiku', permissionMode: 'acceptEdits' })
  const error = await refusal(live.applySettings({ model: 'sonnet', permissionMode: 'bogus' }))
  assert.equal(error.statusCode, 400)
  assert.equal(/** @type {any} */ (error).code, 'invalid_permission_mode')
  const { field, changed, applied } = /** @type {any} */ (error).extra
  assert.equal(field, 'permissionMode')
  assert.deepEqual(changed, ['model'])
  assert.equal(applied.model, 'claude-sonnet-5-5')
  assert.equal(applied.permissionMode, 'acceptEdits')
  assert.equal(live.state.model, 'claude-sonnet-5-5')
})

test('effort: set, left out stays, null clears', async (t) => {
  const live = await running(t, { model: 'haiku', effort: 'low' })
  assert.equal((await live.getSettings()).effort, 'low')
  assert.equal((await live.applySettings({ model: 'sonnet' })).applied.effort, 'low')
  assert.equal((await live.applySettings({ effort: 'max' })).applied.effort, 'max')
  const cleared = await live.applySettings({ effort: null })
  assert.equal(cleared.applied.effort, null)
  assert.deepEqual(cleared.changed, ['effort'])
})

test('all three at once are applied in a fixed order and read back together', async (t) => {
  const live = await running(t, { model: 'haiku', permissionMode: 'acceptEdits' })
  const answer = await live.applySettings({ effort: 'high', permissionMode: 'default', model: 'opus' })
  assert.deepEqual(answer.changed, ['model', 'permissionMode', 'effort'])
  assert.deepEqual(
    [answer.applied.model, answer.applied.permissionMode, answer.applied.effort],
    ['claude-opus-5-5', 'default', 'high'],
  )
})

test('a mode the CLI changes by itself reaches the state', async (t) => {
  const live = await running(t, { permissionMode: 'default' })
  const changed = once(live, 'state', (state) => state.permissionMode === 'plan')
  live.send('[stub:mode plan] go')
  await changed
  assert.equal(live.state.permissionMode, 'plan')
  assert.equal((await live.getSettings()).permissionMode, 'plan')
})

test('a resumed session in a mode Skein does not offer starts with that mode', async (t) => {
  const spawns = useStubCli(t)
  const live = new LiveSession({ claudeBin: 'unused' })
  t.after(() => live.dispose())
  // This is the reproduction of W2.21 item 5: it used to throw
  // `Unsupported permission mode "plan"`.
  live.start(/** @type {any} */ ({ cwd: os.tmpdir(), permissionMode: 'plan', resumeSessionId: 'abc' }))
  assert.equal(live.state.permissionMode, 'plan')
  assert.ok(spawns[0].includes('plan'))
  assert.equal((await live.getSettings()).permissionMode, 'plan')
  const error = await refusal(Promise.resolve().then(() => new LiveSession().start(/** @type {any} */ ({ cwd: os.tmpdir(), permissionMode: 'bogus' }))))
  assert.equal(error.statusCode, 400)
})
