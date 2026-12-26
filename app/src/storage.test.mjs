// The storage helper: byte-compatible keys, a replaceable backend, never throws.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../tests/helpers/load-ts.mjs'

const storage = await loadTs(new URL('./storage.ts', import.meta.url))
const {
  STORAGE_KEYS,
  STORAGE_PREFIXES,
  createMemoryBackend,
  draftKey,
  installMemoryStorage,
  layoutKey,
  listKeys,
  queueKey,
  readItem,
  removeItem,
  setStorageBackend,
  writeItem,
} = storage

test.afterEach(() => setStorageBackend(null))

test('keys are byte-compatible with what is stored today', () => {
  assert.equal(STORAGE_KEYS.settings, 'skein.settings')
  assert.equal(STORAGE_KEYS.lastCwd, 'skein.lastCwd')
  assert.equal(STORAGE_KEYS.mcpConsent, 'skein.mcpConsent.v1')
  assert.equal(STORAGE_PREFIXES.draft, 'skein.draft.v1.')
  assert.equal(STORAGE_PREFIXES.queues, 'skein.queues.v1.')
  assert.equal(STORAGE_PREFIXES.layout, 'skein.layout.')
  assert.equal(draftKey('__new__'), 'skein.draft.v1.__new__')
  assert.equal(queueKey('abc'), 'skein.queues.v1.abc')
  assert.equal(layoutKey('rail.width'), 'skein.layout.rail.width')
})

test('stored values load unchanged from a seeded backend', () => {
  const settings = JSON.stringify({ defaultCwd: 'C:\\x', minimapScale: 0.05 })
  installMemoryStorage({
    'skein.settings': settings,
    'skein.layout.rail': '280',
    'skein.queues.v1.s1': '[]',
  })
  assert.equal(readItem(STORAGE_KEYS.settings), settings)
  assert.equal(readItem(layoutKey('rail')), '280')
  assert.deepEqual(listKeys(STORAGE_PREFIXES.queues), ['skein.queues.v1.s1'])
  assert.equal(readItem('skein.missing'), null)
})

test('write, overwrite, remove and list on the memory backend', () => {
  installMemoryStorage()
  assert.equal(writeItem('skein.a', '1'), true)
  assert.equal(writeItem('skein.a', '2'), true)
  assert.equal(writeItem('other.b', '3'), true)
  assert.equal(readItem('skein.a'), '2')
  assert.deepEqual(listKeys('skein.'), ['skein.a'])
  assert.deepEqual(listKeys().sort(), ['other.b', 'skein.a'])
  assert.equal(removeItem('skein.a'), true)
  assert.equal(readItem('skein.a'), null)
})

test('a throwing backend reads as empty and reports failed writes', () => {
  const boom = () => {
    throw new Error('storage disabled')
  }
  setStorageBackend({
    get length() {
      return boom()
    },
    key: boom,
    getItem: boom,
    setItem: boom,
    removeItem: boom,
  })
  assert.equal(readItem('skein.a'), null)
  assert.equal(writeItem('skein.a', '1'), false)
  assert.equal(removeItem('skein.a'), false)
  assert.deepEqual(listKeys('skein.'), [])
})

test('with no window and no backend every call is inert', () => {
  setStorageBackend(null)
  assert.equal(readItem('skein.a'), null)
  assert.equal(writeItem('skein.a', '1'), false)
  assert.deepEqual(listKeys(), [])
})

test('memory backends are independent', () => {
  const one = createMemoryBackend({ 'skein.a': '1' })
  const two = createMemoryBackend()
  assert.equal(one.length, 1)
  assert.equal(two.getItem('skein.a'), null)
  assert.equal(one.key(0), 'skein.a')
  assert.equal(one.key(5), null)
})

test('the unsent prefix and its key are byte-compatible with what is stored today', () => {
  assert.equal(STORAGE_PREFIXES.unsent, 'skein.unsent.v1.')
  assert.equal(storage.unsentKey('__new__'), 'skein.unsent.v1.__new__')
  assert.equal(storage.unsentKey('abc'), 'skein.unsent.v1.abc')
})
