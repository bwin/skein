// Reading a task: its status, its hand-back, its usage and its place in the tree.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../tests/helpers/load-ts.mjs'

const m = await loadTs(new URL('../model.ts', import.meta.url))

/** One agent task after the given extra events. */
function task(extra = [], started = {}) {
  return m.buildModel([
    { type: 'system', subtype: 'task_started', task_type: 'local_agent', task_id: 'a1', tool_use_id: 't1', ...started },
    ...extra,
  ]).tasks.a1
}
const notified = (status, started) =>
  m.taskStatus(task([{ type: 'system', subtype: 'task_notification', task_id: 'a1', status }], started))
const updated = (status) =>
  m.taskStatus(task([{ type: 'system', subtype: 'task_updated', task_id: 'a1', patch: { status } }]))

test('the status a task update carries', () => {
  const expected = {
    completed: 'completed', complete: 'completed', done: 'completed', success: 'completed', DONE: 'completed',
    failed: 'failed', error: 'failed', killed: 'failed', stopped: 'failed', cancelled: 'failed',
    running: 'running', in_progress: 'running', queued: 'queued', pending: 'queued',
    unheard_of: 'running',
  }
  for (const [word, status] of Object.entries(expected)) assert.equal(updated(word), status, word)
  assert.equal(m.taskStatus(task()), 'running')
})

test('a notification ends a task: completed, complete, done, success or none complete it; every other word fails it', () => {
  for (const word of ['completed', 'Completed', 'complete', 'done', 'success', undefined]) {
    assert.equal(notified(word), 'completed', String(word))
  }
  for (const word of ['failed', 'error', 'killed', 'stopped', 'cancelled', 'running', 'in_progress', 'queued', 'pending', 'unheard_of']) {
    assert.equal(notified(word), 'failed', word)
  }
  // It also ends a backgrounded task, whose updates alone never do.
  assert.equal(notified('completed', { is_backgrounded: true }), 'completed')
})

test('queued, running and launched are active; completed and failed are not', () => {
  assert.deepEqual(
    ['queued', 'running', 'async-launched', 'completed', 'failed'].map(m.isActiveStatus),
    [true, true, true, false, false],
  )
})

const HANDBACK = [
  '<tools-used-before-summary>Read, Grep, </tools-used-before-summary>',
  '[Subagent hand-back] …',
  'The report follows:',
  '  ## Title',
  '',
  '    code',
  'agentId: a1',
  '<usage>',
  'subagent_tokens: 12',
  'tool_uses: 3',
  'duration_ms: 450',
  '</usage>',
].join('\n')

test('a hand-back gives report, usage and tools', () => {
  assert.deepEqual(m.parseTaskHandback(HANDBACK), {
    summary: '## Title\n\n  code',
    usage: { total_tokens: 12, tool_uses: 3, duration_ms: 450 },
    toolsUsed: ['Read', 'Grep'],
  })
  assert.equal(m.parseTaskHandback('plain output'), null)
  assert.equal(m.parseTaskHandback(''), null)
})

test('usage, summary, cost and time prefer the final report', () => {
  const entry = { result: { text: HANDBACK } }
  assert.equal(m.getTaskSummary(undefined, entry), '## Title\n\n  code')
  assert.equal(m.getTaskUsage(undefined, entry).tool_uses, 3)
  assert.equal(m.getTaskElapsedMs(undefined, entry), 450)
  assert.equal(m.getTaskCost(undefined, entry), null)

  const running = task([
    { type: 'system', subtype: 'task_progress', task_id: 'a1', usage: { duration_ms: 2_000, cost: 0.5 } },
    { type: 'tool_progress', parent_tool_use_id: 't1', elapsed_time_seconds: 3 },
  ])
  assert.equal(m.getTaskElapsedMs(running), 3_000)
  assert.equal(m.getTaskCost(running), 0.5)
  assert.equal(m.getTaskUsage(running).duration_ms, 2_000)
  const done = task([
    { type: 'tool_progress', parent_tool_use_id: 't1', elapsed_time_seconds: 3 },
    { type: 'system', subtype: 'task_notification', task_id: 'a1', usage: { duration_ms: 900, total_tokens: 1 }, summary: 'ok' },
  ])
  assert.equal(m.getTaskElapsedMs(done), 900)
  assert.equal(m.getTaskSummary(done), 'ok')
})

test('the tree: calls, subtree size and ancestors, also with a cycle', () => {
  const tasks = Object.fromEntries(
    [['a', null], ['b', 'a'], ['c', 'b'], ['d', 'a'], ['x', 'y'], ['y', 'x']].map(([taskId, parentTaskId]) => [
      taskId, { taskId, parentTaskId },
    ]),
  )
  assert.equal(m.countAgentSubtree(tasks, 'a'), 4)
  assert.equal(m.countAgentSubtree(tasks, 'x'), 2)
  assert.deepEqual(m.taskAncestors(tasks, 'c').map((item) => item.taskId), ['a', 'b', 'c'])
  assert.deepEqual(m.taskAncestors(tasks, 'x').map((item) => item.taskId), ['y', 'x'])
  assert.deepEqual(m.taskAncestors(tasks, 'none'), [])
  const model = m.buildModel([
    { type: 'assistant', parent_tool_use_id: 't', message: { content: [
      { type: 'tool_use', id: '1', name: 'Read' }, { type: 'tool_use', id: '2', name: 'Agent' }, { type: 'text', text: 'x' },
    ] } },
  ])
  assert.equal(m.branchCallCount(model, 't'), 2)
  assert.equal(m.branchCallCount(model, 'none'), 0)
})

test('a backgrounded task stays launched whatever its updates say', () => {
  for (const word of ['completed', 'failed', 'running']) {
    const update = { type: 'system', subtype: 'task_updated', task_id: 'a1', patch: { status: word } }
    assert.equal(m.taskStatus(task([update], { is_backgrounded: true })), 'async-launched', word)
  }
})
