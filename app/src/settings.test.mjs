// What stored settings become when they are read back: corrupt text, unknown
// choices and numbers out of range end as written-out defaults or limits.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../tests/helpers/load-ts.mjs'

const url = (name) => new URL(name, import.meta.url)

/** A fresh settings module over a memory store seeded with `stored` as the settings. */
async function withStored(t, stored) {
  const [settings, storage] = await loadTs([url('./settings.ts'), url('./storage.ts')])
  const backend = storage.createMemoryBackend(stored === undefined ? {} : { 'skein.settings': stored })
  storage.setStorageBackend(backend)
  t.after(() => storage.setStorageBackend(null))
  return { ...settings, backend, storage }
}

const DEFAULTS = {
  defaultCwd: '',
  defaultModel: '',
  defaultPermissionMode: 'acceptEdits',
  defaultEffort: '',
  wideMinimap: false,
  minimapScale: 0.045,
  minimapMap: 'density',
  minimapTurns: 'hover',
  transcriptWidthRem: 58.75,
  composerWidthRem: 47.5,
  queueVisibleRows: 5,
  sendShortcut: 'ctrl-enter',
}

test('nothing stored, corrupt JSON or a stored non-object reads as the defaults', async (t) => {
  const { loadSettings, storage } = await withStored(t)
  assert.deepEqual(loadSettings(), DEFAULTS)
  for (const stored of ['', '{"defaultCwd":', 'null', '"text"', '42', '[1,2]']) {
    storage.setStorageBackend(storage.createMemoryBackend({ 'skein.settings': stored }))
    assert.deepEqual(loadSettings(), DEFAULTS, stored)
  }
})

test('an unknown choice falls back to its default; a known one is kept', async (t) => {
  const bad = {
    defaultCwd: 42, defaultModel: null, defaultPermissionMode: 'plan', defaultEffort: 'ultra',
    wideMinimap: 'true', minimapMap: 'bands', minimapTurns: 'always', sendShortcut: 'shift-enter',
  }
  const { loadSettings, normalizeSettings } = await withStored(t, JSON.stringify(bad))
  assert.deepEqual(loadSettings(), DEFAULTS)
  const good = {
    defaultCwd: 'D:\\work', defaultModel: 'haiku', defaultPermissionMode: 'bypassPermissions',
    defaultEffort: 'xhigh', wideMinimap: true, minimapMap: 'turns', minimapTurns: 'hidden',
    sendShortcut: 'enter',
  }
  assert.deepEqual(normalizeSettings(good), { ...DEFAULTS, ...good })
  assert.equal(normalizeSettings({ defaultPermissionMode: 'default' }).defaultPermissionMode, 'default')
  assert.equal(normalizeSettings({ minimapMap: 'density-hover' }).minimapMap, 'density-hover')
  assert.equal(normalizeSettings({ minimapTurns: 'visible' }).minimapTurns, 'visible')
})

test('numbers out of range are held at their limits; a number that is not one is the default', async (t) => {
  const { loadSettings, normalizeSettings } = await withStored(t, JSON.stringify({
    minimapScale: 1, transcriptWidthRem: 200, composerWidthRem: 100, queueVisibleRows: 20,
  }))
  const sizes = ({ minimapScale, transcriptWidthRem, composerWidthRem, queueVisibleRows }) =>
    [minimapScale, transcriptWidthRem, composerWidthRem, queueVisibleRows]
  assert.deepEqual(sizes(loadSettings()), [0.4, 90, 70, 8])
  assert.deepEqual(sizes(normalizeSettings({
    minimapScale: 0.001, transcriptWidthRem: 10, composerWidthRem: 0, queueVisibleRows: 1,
  })), [0.02, 40, 30, 2])
  assert.deepEqual(sizes(normalizeSettings({
    minimapScale: '0.1', transcriptWidthRem: '60', composerWidthRem: null, queueVisibleRows: Infinity,
  })), [0.045, 58.75, 47.5, 5])
  assert.deepEqual(sizes(normalizeSettings({
    minimapScale: 0.1, transcriptWidthRem: 62.5, composerWidthRem: 33.3, queueVisibleRows: 4.6,
  })), [0.1, 62.5, 33.3, 5])
  assert.equal(normalizeSettings({ queueVisibleRows: 3.4 }).queueVisibleRows, 3)
})

test('the clamps and readouts: limits, rounding and the default for a non-number', async (t) => {
  const s = await withStored(t)
  assert.deepEqual([s.clampMinimapScale(NaN), s.clampMinimapScale(Infinity), s.clampMinimapScale(-1)], [0.045, 0.045, 0.02])
  assert.deepEqual([s.clampTranscriptWidthRem(-Infinity), s.clampTranscriptWidthRem(40), s.clampTranscriptWidthRem(90.5)], [58.75, 40, 90])
  assert.deepEqual([s.clampComposerWidthRem('50'), s.clampComposerWidthRem(70), s.clampComposerWidthRem(29.9)], [47.5, 70, 30])
  assert.deepEqual([s.clampQueueVisibleRows(NaN), s.clampQueueVisibleRows(7.5), s.clampQueueVisibleRows(-3)], [5, 8, 2])
  assert.equal(s.formatMinimapScale(0.045), '0.045× · 1 : 22.2')
  assert.equal(s.formatMinimapScale(5), '0.400× · 1 : 2.5')
  assert.equal(s.formatMinimapScale(NaN), '0.045× · 1 : 22.2')
  assert.equal(s.formatWidthRem(58.75), '58.75rem · 940px')
  assert.equal(s.formatWidthRem(40.123), '40.12rem · 642px')
})

test('saving stores the cleaned settings and returns them, also when the write fails', async (t) => {
  const s = await withStored(t)
  const saved = s.saveSettings({ ...DEFAULTS, defaultEffort: 'nope', queueVisibleRows: 99, sendShortcut: 'enter' })
  const expected = { ...DEFAULTS, queueVisibleRows: 8, sendShortcut: 'enter' }
  assert.deepEqual(saved, expected)
  assert.deepEqual(JSON.parse(s.backend.getItem('skein.settings')), expected)
  assert.deepEqual(s.loadSettings(), expected)
  s.storage.setStorageBackend({ ...s.backend, setItem: () => { throw new Error('quota') } })
  assert.deepEqual(s.saveSettings({ ...DEFAULTS, wideMinimap: true }), { ...DEFAULTS, wideMinimap: true })
})
