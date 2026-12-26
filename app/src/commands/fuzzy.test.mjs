// Fuzzy scoring: literal substrings first, then ordered subsequences.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../tests/helpers/load-ts.mjs'

const { fuzzyMatch } = await loadTs(new URL('./fuzzy.ts', import.meta.url))

test('an empty query matches with 0, an empty text matches nothing', () => {
  assert.equal(fuzzyMatch('', 'anything'), 0)
  assert.equal(fuzzyMatch('   ', 'anything'), 0)
  assert.equal(fuzzyMatch('a', ''), null)
})

test('a literal substring scores the tier bonus plus length, start and position', () => {
  assert.equal(fuzzyMatch('foo', 'foo bar'), 1_000_000 + 30 + 90 + 50)
  assert.equal(fuzzyMatch('bar', 'foo bar'), 1_000_000 + 30 + 60 + 46)
  assert.equal(fuzzyMatch('oo', 'foo bar'), 1_000_000 + 20 + 49)
})

test('a subsequence needs every character in order, case ignored', () => {
  assert.equal(fuzzyMatch('xyz', 'foo bar'), null)
  assert.equal(fuzzyMatch('ofo', 'foo'), null)
  assert.equal(fuzzyMatch('FBR', 'Foo Bar'), 100)
})

test('a subsequence scores word starts, runs, gaps and an early first match', () => {
  // f at 0 (start), b at 4 (start, gap 3), r at 6 (gap 1), first at 0.
  assert.equal(fuzzyMatch('fbr', 'foo bar'), 28 + 25 + 7 + 40)
  // The same shape three characters later loses three points.
  assert.equal(fuzzyMatch('fbr', 'xx foo bar'), 97)
  // A camelCase boundary is a word start; the same letters in lower case are not.
  assert.equal(fuzzyMatch('sb', 'setBackground'), 94)
  assert.equal(fuzzyMatch('sb', 'setbackground'), 74)
  // A run grows its bonus: a, b (+16), c (+20), then x at a word start.
  assert.equal(fuzzyMatch('abcx', 'abc-x'), 147)
})

test('a gap costs at most 12 and a late first match earns nothing', () => {
  assert.equal(fuzzyMatch('ab', 'axxb'), 74)
  assert.equal(fuzzyMatch('ab', `a${'x'.repeat(20)}b`), 64)
  assert.equal(fuzzyMatch('ab', `a${'x'.repeat(30)}b`), 64)
  assert.equal(fuzzyMatch('ab', `${'x'.repeat(45)} a b`), 8 + 20 + 8 + 20 - 1)
})

test('any literal match outranks any subsequence', () => {
  const literal = fuzzyMatch('bar', `${'x'.repeat(200)}bar`)
  const scattered = fuzzyMatch('bar', 'b a r')
  assert.ok(literal > scattered, `${literal} > ${scattered}`)
  assert.equal(literal, 1_000_000 + 30)
})
