import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../tests/helpers/load-ts.mjs'

const { rovingIndex } = await loadTs(new URL('./useRovingList.ts', import.meta.url))

test('arrows wrap at both ends', () => {
  assert.equal(rovingIndex('ArrowDown', 0, 3), 1)
  assert.equal(rovingIndex('ArrowDown', 2, 3), 0)
  assert.equal(rovingIndex('ArrowUp', 2, 3), 1)
  assert.equal(rovingIndex('ArrowUp', 0, 3), 2)
})

test('with nothing active, down starts at the first row and up at the last', () => {
  assert.equal(rovingIndex('ArrowDown', -1, 3), 0)
  assert.equal(rovingIndex('ArrowUp', -1, 3), 2)
})

test('Home and End jump; other keys and empty lists do nothing', () => {
  assert.equal(rovingIndex('Home', 1, 3), 0)
  assert.equal(rovingIndex('End', 1, 3), 2)
  assert.equal(rovingIndex('Enter', 1, 3), null)
  assert.equal(rovingIndex('ArrowDown', -1, 0), null)
})
