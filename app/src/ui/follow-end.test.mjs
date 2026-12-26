import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../tests/helpers/load-ts.mjs'

const { followsAfterScroll, STICK_THRESHOLD_PX } = await loadTs(
  new URL('./follow-end.ts', import.meta.url),
)

const at = (distance, { scrollHeight = 1000, clientHeight = 200 } = {}) => ({
  scrollHeight,
  clientHeight,
  scrollTop: scrollHeight - clientHeight - distance,
})

test('the threshold is 80px, exclusive, as before', () => {
  assert.equal(STICK_THRESHOLD_PX, 80)
  assert.equal(followsAfterScroll(true, at(79), 800), true)
  assert.equal(followsAfterScroll(true, at(80), 800), false)
})

test('coming back within the threshold follows again; further down does not', () => {
  assert.equal(followsAfterScroll(false, at(79), 500), true)
  assert.equal(followsAfterScroll(false, at(200), 500), false)
})

test('growth between our scroll and its event is not the reader leaving', () => {
  assert.equal(followsAfterScroll(true, at(500, { scrollHeight: 1500 }), 800), true)
})

test('a hidden box changes nothing', () => {
  const hidden = { scrollTop: 0, scrollHeight: 0, clientHeight: 0 }
  assert.equal(followsAfterScroll(false, hidden, 500), false)
  assert.equal(followsAfterScroll(true, hidden, 500), true)
})
