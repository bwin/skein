// The streaming resampler that brings a microphone at another rate to 16 kHz.
// Inputs are straight lines, so every expected sample is worked out by hand.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../tests/helpers/load-ts.mjs'

const { LinearResampler } = await loadTs(new URL('./useDictation.ts', import.meta.url))

const samples = (...values) => Float32Array.from(values)
const run = (resampler, ...values) => Array.from(resampler.process(samples(...values)))

test('at the same rate the input comes back as a copy', () => {
  const input = samples(0.25, -0.5, 1)
  const output = new LinearResampler(16000, 16000).process(input)
  assert.notEqual(output, input)
  assert.deepEqual(Array.from(output), [0.25, -0.5, 1])
})

test('48 kHz keeps every third sample and carries the rest into the next chunk', () => {
  const resampler = new LinearResampler(48000, 16000)
  assert.deepEqual(run(resampler, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9), [0, 3, 6])
  assert.deepEqual(run(resampler, 10, 11, 12, 13, 14, 15, 16, 17, 18), [9, 12, 15])
})

test('24 kHz interpolates between samples and keeps the fraction across chunks', () => {
  const resampler = new LinearResampler(24000, 16000)
  assert.deepEqual(run(resampler, 0, 2, 4, 6, 8), [0, 3, 6])
  assert.deepEqual(run(resampler, 10, 12), [9])
  assert.deepEqual(run(resampler, 14, 16, 18), [12, 15])
})

test('8 kHz doubles the samples with midpoints', () => {
  const resampler = new LinearResampler(8000, 16000)
  assert.deepEqual(run(resampler, 0, 1, 2), [0, 0.5, 1, 1.5])
  assert.deepEqual(run(resampler, 3), [2, 2.5])
})

test('a single sample is held until the next chunk', () => {
  const resampler = new LinearResampler(48000, 16000)
  assert.deepEqual(run(resampler, 5), [])
  assert.deepEqual(run(resampler, 6, 7, 8, 9), [5, 8])
})
