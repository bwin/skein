// A fixture page installs a memory backend before the stores are imported, and
// what a user already has stored (today's keys and formats) still loads.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../tests/helpers/load-ts.mjs'

const seed = new URL('../tests/helpers/seed-storage.mjs', import.meta.url)

test('stores read the installed backend at import time', async () => {
  globalThis.__skeinSeed = {
    'skein.settings': JSON.stringify({
      defaultCwd: 'C:\\work',
      defaultEffort: 'high',
      defaultPermissionMode: 'bypassPermissions',
      minimapScale: 0.1,
    }),
    'skein.lastCwd': 'C:\\last',
    'skein.queues.v1.s1': JSON.stringify([
      { id: 'q1', text: 'first', createdAt: 1, state: 'queued' },
      { id: 'q2', text: 'second', createdAt: 2, state: 'queued', paused: true },
    ]),
  }
  try {
    const [, sessions, storage] = await loadTs([
      seed,
      new URL('./sessions.ts', import.meta.url),
      new URL('./storage.ts', import.meta.url),
    ])
    const state = sessions.useSessionsStore.getState()
    assert.equal(state.lastCwd, 'C:\\last')
    assert.equal(state.settings.defaultCwd, 'C:\\work')
    assert.equal(state.settings.defaultEffort, 'high')
    assert.equal(state.settings.defaultPermissionMode, 'bypassPermissions')
    assert.equal(state.settings.minimapScale, 0.1)
    assert.deepEqual(
      state.queues.s1.map((item) => [item.id, item.text, item.paused === true]),
      [
        ['q1', 'first', false],
        ['q2', 'second', true],
      ],
    )

    // Writes go to the same backend, in today's key and format.
    sessions.writeComposerDraft('s1', 'draft text')
    assert.equal(storage.readItem('skein.draft.v1.s1'), 'draft text')
    assert.equal(sessions.readComposerDraft('s1'), 'draft text')
    sessions.writeComposerDraft('s1', '')
    assert.equal(storage.readItem('skein.draft.v1.s1'), null)

    state.updateSettings({ ...state.settings, defaultCwd: 'D:\\next' })
    assert.equal(JSON.parse(storage.readItem('skein.settings')).defaultCwd, 'D:\\next')
  } finally {
    delete globalThis.__skeinSeed
  }
})
