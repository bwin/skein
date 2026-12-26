// The two mode lists: what Skein offers and what the CLI knows (W2.21).
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CLI_PERMISSION_MODES,
  PERMISSION_MODES,
  STRICTEST_PERMISSION_MODE,
  isBypassMode,
  isCliPermissionMode,
  isPermissionMode,
  startModeFromRecord,
} from './permissions.mjs'

test('every mode Skein offers is a mode the CLI knows; the CLI knows more', () => {
  for (const mode of PERMISSION_MODES) assert.equal(isCliPermissionMode(mode), true)
  assert.deepEqual(
    CLI_PERMISSION_MODES.filter((mode) => !isPermissionMode(mode)),
    ['auto', 'dontAsk', 'plan'],
  )
  assert.equal(isCliPermissionMode('bogus'), false)
  assert.equal(isCliPermissionMode(undefined), false)
})

test('a recorded mode the CLI knows is kept, an unknown one becomes default', () => {
  for (const mode of CLI_PERMISSION_MODES) assert.equal(startModeFromRecord(mode), mode)
  assert.equal(STRICTEST_PERMISSION_MODE, 'default')
  for (const bad of ['bogus', '', null, undefined, 7, 'PLAN']) {
    assert.equal(startModeFromRecord(bad), 'default')
  }
})

test('only bypassPermissions is the bypass mode', () => {
  assert.equal(isBypassMode('bypassPermissions'), true)
  for (const mode of CLI_PERMISSION_MODES.filter((m) => m !== 'bypassPermissions')) {
    assert.equal(isBypassMode(mode), false)
  }
})
