// What a client may ask for as model, effort and permission mode (W2.21).
// Pure checks: no process, no registry.
import test from 'node:test'
import assert from 'node:assert/strict'
import { LiveError } from './live-error.mjs'
import {
  appliedValues,
  checkStartSettings,
  parseSettingsChange,
  recordedEffort,
  recordedModel,
  refuseBypassWhileRunning,
  resolveStartSettings,
} from './session-settings.mjs'

/** The refusal a call throws: status and code. */
function refusal(fn) {
  try {
    fn()
  } catch (error) {
    assert.ok(error instanceof LiveError, String(error))
    return { status: error.statusCode, code: /** @type {any} */ (error).code, message: error.message }
  }
  assert.fail('expected a refusal')
}

test('start settings: blank and missing mean "not chosen"', () => {
  assert.deepEqual(checkStartSettings(), {})
  assert.deepEqual(checkStartSettings({ model: null, effort: '', permissionMode: '  ' }), {})
  assert.deepEqual(
    checkStartSettings({ model: ' haiku ', effort: 'low', permissionMode: 'default' }),
    { model: 'haiku', effort: 'low', permissionMode: 'default' },
  )
})

test('start settings: every bad value is a 400 with its own code', () => {
  assert.deepEqual(refusal(() => checkStartSettings({ model: 5 })), {
    status: 400, code: 'invalid_model', message: 'The model must be a string.',
  })
  assert.equal(refusal(() => checkStartSettings({ model: 'x'.repeat(201) })).code, 'invalid_model')
  assert.equal(refusal(() => checkStartSettings({ effort: 'huge' })).code, 'invalid_effort')
  assert.equal(refusal(() => checkStartSettings({ effort: 3 })).code, 'invalid_effort')
  assert.equal(refusal(() => checkStartSettings({ permissionMode: 'bogus' })).code, 'invalid_permission_mode')
  assert.equal(refusal(() => checkStartSettings({ permissionMode: {} })).status, 400)
})

test('start settings: only the three modes Skein offers; bypass is allowed at a start', () => {
  assert.equal(checkStartSettings({ permissionMode: 'bypassPermissions' }).permissionMode, 'bypassPermissions')
  // The CLI knows these, the page cannot choose them.
  for (const mode of ['plan', 'auto', 'dontAsk']) {
    assert.equal(refusal(() => checkStartSettings({ permissionMode: mode })).code, 'invalid_permission_mode')
  }
})

test('a settings change: left out stays out, effort null clears', () => {
  assert.deepEqual(parseSettingsChange({ effort: null }), { effort: null })
  assert.deepEqual(parseSettingsChange({ effort: 'max' }), { effort: 'max' })
  assert.deepEqual(parseSettingsChange({ model: 'haiku' }), { model: 'haiku' })
  assert.deepEqual(
    parseSettingsChange({ model: 'haiku', permissionMode: 'default', effort: null }),
    { model: 'haiku', permissionMode: 'default', effort: null },
  )
})

test('a settings change: empty and bad bodies are 400s', () => {
  assert.equal(refusal(() => parseSettingsChange({})).code, 'empty_change')
  assert.equal(refusal(() => parseSettingsChange({ other: 1 })).code, 'empty_change')
  assert.equal(refusal(() => parseSettingsChange({ effort: '' })).code, 'invalid_effort')
  assert.equal(refusal(() => parseSettingsChange({ model: null })).code, 'invalid_model')
  assert.equal(refusal(() => parseSettingsChange({ model: ' ' })).code, 'invalid_model')
  assert.equal(refusal(() => parseSettingsChange({ permissionMode: 'plan' })).code, 'invalid_permission_mode')
  // One bad field refuses the whole change.
  assert.equal(refusal(() => parseSettingsChange({ model: 'haiku', effort: 'huge' })).code, 'invalid_effort')
})

test('bypass is refused on a running process with its own code', () => {
  const refused = refusal(() => refuseBypassWhileRunning({ permissionMode: 'bypassPermissions' }))
  assert.equal(refused.status, 409)
  assert.equal(refused.code, 'bypass_only_at_start')
  assert.match(refused.message, /only be chosen when a session starts/)
  refuseBypassWhileRunning({ permissionMode: 'default' })
  refuseBypassWhileRunning({})
})

test('start values: send, then last applied, then disk, then the default', () => {
  const none = {}
  assert.deepEqual(resolveStartSettings(none, none, {}), {
    model: undefined, effort: undefined, permissionMode: 'acceptEdits',
  })
  // What is recorded elsewhere is kept, also when Skein does not offer it.
  assert.equal(resolveStartSettings(none, none, { permissionMode: 'plan' }).permissionMode, 'plan')
  // An unknown recorded mode becomes the strictest, not Skein's default.
  assert.equal(resolveStartSettings(none, none, { permissionMode: 'bogus' }).permissionMode, 'default')
  // The last values the process applied beat disk and stay after it ended.
  assert.deepEqual(
    resolveStartSettings(
      none,
      { model: 'claude-haiku-5-5', effort: 'low', permissionMode: 'default' },
      { model: 'claude-opus-disk', effort: 'max', permissionMode: 'plan' },
    ),
    { model: 'claude-haiku-5-5', effort: 'low', permissionMode: 'default' },
  )
  // A send that names a value beats them all.
  assert.deepEqual(
    resolveStartSettings(
      { model: 'opus', effort: 'high', permissionMode: 'bypassPermissions' },
      { model: 'claude-haiku-5-5', effort: 'low', permissionMode: 'default' },
      { permissionMode: 'plan' },
    ),
    { model: 'opus', effort: 'high', permissionMode: 'bypassPermissions' },
  )
  const unknown = { model: null, effort: null, permissionMode: null }
  assert.equal(resolveStartSettings(none, unknown, { permissionMode: 'plan' }).permissionMode, 'plan')
})

test('start values: the model and effort of the last answer, when nothing is chosen or applied', () => {
  const none = {}
  const recorded = { model: 'claude-opus-disk', effort: 'xhigh' }
  assert.deepEqual(resolveStartSettings(none, none, recorded), {
    model: 'claude-opus-disk', effort: 'xhigh', permissionMode: 'acceptEdits',
  })
  // The last applied values of this run win over the transcript, also one by one.
  assert.deepEqual(
    resolveStartSettings(none, { model: 'claude-haiku-5-5[1m]', effort: null }, recorded),
    { model: 'claude-haiku-5-5[1m]', effort: 'xhigh', permissionMode: 'acceptEdits' },
  )
  assert.equal(resolveStartSettings({ effort: 'low' }, none, recorded).effort, 'low')
  assert.equal(resolveStartSettings({ model: 'haiku' }, none, recorded).model, 'haiku')
})

test('start values: a recorded value Skein does not know counts as not recorded', () => {
  const none = {}
  for (const effort of ['huge', 7, null, '', 'HIGH']) {
    assert.equal(resolveStartSettings(none, none, { effort }).effort, undefined, String(effort))
  }
  for (const model of [5, null, '', '   ', '<synthetic>', 'x'.repeat(201)]) {
    assert.equal(resolveStartSettings(none, none, { model }).model, undefined, String(model))
  }
  assert.equal(recordedEffort('max'), 'max')
  assert.equal(recordedModel(' claude-x '), 'claude-x')
})

test('applied values for the list leave out what is not known', () => {
  assert.deepEqual(appliedValues({ model: null, permissionMode: null }), {})
  assert.deepEqual(appliedValues({ model: 'm', permissionMode: 'plan' }), { model: 'm', permissionMode: 'plan' })
  assert.deepEqual(appliedValues({ model: 'm', effort: 'low', permissionMode: null }), { model: 'm', effort: 'low' })
})
