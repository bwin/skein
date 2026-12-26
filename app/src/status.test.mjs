import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../tests/helpers/load-ts.mjs'

const status = await loadTs(new URL('./status.ts', import.meta.url))

// The internal unions `SessionStatus` (sessions.ts) and `TaskStatus` (model.ts).
// A new member fails the typecheck of status.ts until it is mapped to a word.
const SESSION_STATUSES = ['idle', 'starting', 'active', 'working', 'exited', 'error']
const TASK_STATUSES = ['queued', 'running', 'completed', 'failed', 'async-launched']

// "Status vocabulary" in MAINTAINABILITY-PLAN.md: tone, form, pulse, halo, dim.
const PLAN = {
  'not started': ['idle', 'hollow', false, false, false],
  'on disk': ['idle', 'hollow', false, false, false],
  starting: ['working', 'hollow', true, false, false],
  active: ['active', 'solid', false, true, false],
  working: ['working', 'solid', true, false, false],
  stopping: ['working', 'solid', true, false, false],
  stopped: ['stopped', 'solid', false, false, true],
  error: ['error', 'diamond', false, false, false],
  queued: ['queued', 'hollow', false, false, false],
  running: ['working', 'solid', true, false, false],
  done: ['active', 'solid', false, false, false],
  failed: ['error', 'diamond', false, false, false],
  launched: ['launched', 'solid', false, true, false],
}

test('every internal session status maps to a word and a tone', () => {
  for (const s of SESSION_STATUSES) {
    const word = status.sessionWord(s)
    assert.ok(status.SESSION_WORDS.includes(word), `${s} -> ${word}`)
    assert.ok(status.statusTone(word), `${word} has a tone`)
  }
  assert.equal(status.sessionWord('idle'), 'on disk')
  assert.equal(status.sessionWord('exited'), 'stopped')
})

test('every internal task status maps to a word and a tone', () => {
  for (const s of TASK_STATUSES) {
    const word = status.taskWord(s)
    assert.ok(status.TASK_WORDS.includes(word), `${s} -> ${word}`)
    assert.ok(status.statusTone(word), `${word} has a tone`)
  }
  assert.equal(status.taskWord('completed'), 'done')
  assert.equal(status.taskWord('async-launched'), 'launched')
})

test('flag precedence: stopping wins over requesting; requesting prints working', () => {
  for (const s of SESSION_STATUSES) {
    assert.equal(status.sessionWord(s, { stopping: true }), 'stopping')
    assert.equal(status.sessionWord(s, { stopping: true, requesting: true }), 'stopping')
    assert.equal(status.sessionWord(s, { requesting: true }), 'working')
    assert.equal(status.sessionWord(s, {}), status.sessionWord(s))
  }
})

test('the words, their dots and the draft word are those of the status vocabulary', () => {
  assert.equal(status.DRAFT_SESSION_WORD, 'not started')
  assert.deepEqual(Object.keys(status.STATUS_LOOK).sort(), Object.keys(PLAN).sort())
  for (const [word, [tone, form, pulse, halo, dim]] of Object.entries(PLAN)) {
    assert.deepEqual(status.STATUS_LOOK[word], { tone, form, pulse, halo, dim }, word)
    assert.equal(status.statusTone(word), tone)
  }
  assert.deepEqual(
    [...status.SESSION_WORDS, ...status.TASK_WORDS].sort(),
    Object.keys(PLAN).sort(),
  )
})
