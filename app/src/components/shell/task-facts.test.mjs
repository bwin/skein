// The facts the subagent title's tooltip lists.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../../tests/helpers/load-ts.mjs'

const { taskFacts } = await loadTs(new URL('./task-facts.ts', import.meta.url))

/** A task; only the fields the facts read are meaningful. */
function agent(taskId, description, parentTaskId, patch = {}) {
  return {
    taskId, description, parentTaskId, isBackgrounded: false, updatedStatus: null,
    notificationStatus: null, model: null, effort: null, finalUsage: null, liveUsage: null,
    resultText: '', heartbeatElapsed: null, ...patch,
  }
}

const tasks = {
  plan: agent('plan', 'Plan', null),
  build: agent('build', 'Build', 'plan'),
  check: agent('check', 'Check', 'build', {
    updatedStatus: 'completed',
    model: 'claude-haiku',
    effort: 'low',
    finalUsage: { duration_ms: 1500 },
  }),
}

test('a nested agent lists its place, status word, settings, calls and time', () => {
  assert.deepEqual(taskFacts({ tasks }, tasks.check, 12), [
    'main / Plan / Build / Check',
    'done',
    'model claude-haiku',
    'effort low',
    '12 calls',
    '1.5s',
  ])
})

test('missing settings and time read as a dash', () => {
  assert.deepEqual(taskFacts({ tasks }, tasks.plan, 1), [
    'main / Plan',
    'running',
    'model —',
    'effort —',
    '1 call',
    '—',
  ])
})

test('a launched agent shows its heartbeat time; a parent that is gone is left out', () => {
  const lone = agent('lone', 'Lone', 'gone', { heartbeatElapsed: 2.5, isBackgrounded: true })
  assert.deepEqual(taskFacts({ tasks: { lone } }, lone, 0), [
    'main / Lone',
    'launched',
    'model —',
    'effort —',
    '0 calls',
    '2.5s',
  ])
})

test('an agent whose notification did not complete has failed', () => {
  const stopped = agent('s', 'Stopped', null, { notificationStatus: 'killed' })
  assert.equal(taskFacts({ tasks: { s: stopped } }, stopped, 0)[1], 'failed')
})
