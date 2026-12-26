// Where the keyboard moves a queued row: the id of the row it then stands
// before, null for the end of its group, undefined when it cannot move.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../../tests/helpers/load-ts.mjs'

const { keyTarget } = await loadTs(new URL('./useQueueDrag.ts', import.meta.url))

const group = ['a', 'b', 'c'].map((id) => ({ id, text: id, createdAt: 0, state: 'queued' }))
const moves = (key) => [0, 1, 2].map((index) => keyTarget(key, group, index))

test('ArrowUp puts a row before the one above it; the first row cannot move up', () => {
  assert.deepEqual(moves('ArrowUp'), [undefined, 'a', 'b'])
})

test('ArrowDown puts a row before the one two below it, or at the end', () => {
  assert.deepEqual(moves('ArrowDown'), ['c', null, null])
})

test('Home puts a row before the first; the first row cannot move', () => {
  assert.deepEqual(moves('Home'), [undefined, 'a', 'a'])
})

test('End puts a row at the end; the last row cannot move', () => {
  assert.deepEqual(moves('End'), [null, null, undefined])
})

test('a single row cannot move up, home or to the end', () => {
  const one = [group[0]]
  assert.deepEqual(
    ['ArrowUp', 'Home', 'End'].map((key) => keyTarget(key, one, 0)),
    [undefined, undefined, undefined],
  )
})
