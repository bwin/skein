// Header stats (decision 25).
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../tests/helpers/load-ts.mjs'

const stats = await loadTs(new URL('./stats.ts', import.meta.url))

const task = (taskId, parentTaskId, extra = {}) => ({
  taskId,
  toolUseId: `tu-${taskId}`,
  parentTaskId,
  taskType: 'local_agent',
  finalUsage: null,
  liveUsage: null,
  resultText: '',
  costUsd: null,
  context: { used: null, window: null, percent: null, model: null },
  ...extra,
})
const text = (role, key) => ({ kind: 'text', key, role })
const tool = (key) => ({ kind: 'tool', key })

function modelOf(tasks, branches = {}, entries = [], used = null) {
  return {
    entries,
    branches,
    tasks: Object.fromEntries(tasks.map((item) => [item.taskId, item])),
    tasksByToolUseId: {},
    denials: {},
    context: { used, window: null, percent: null, model: null },
    eventCounts: {},
    eventCount: 0,
  }
}

test('agents are descendants, never the scope itself', () => {
  const tasks = {
    a: task('a', null),
    b: task('b', 'a'),
    c: task('c', 'b'),
    d: task('d', null),
    sh: task('sh', 'a', { taskType: 'local_bash' }),
  }
  assert.equal(stats.countDescendantAgents(tasks, 'a'), 2)
  assert.equal(stats.countDescendantAgents(tasks, 'c'), 0)
  assert.equal(stats.countDescendantAgents(tasks, null), 4)
  assert.equal(stats.countDescendantAgents({ x: task('x', 'y'), y: task('y', 'x') }, 'x'), 1)
})

test('entries count messages, assistant turns and calls', () => {
  const counted = stats.countEntries([
    text('user', '1'),
    text('assistant', '2'),
    tool('3'),
    text('assistant', '4'),
    text('user', '5'),
    text('assistant', '6'),
    { kind: 'task', key: '7' },
  ])
  assert.deepEqual(counted, { messages: 5, turns: 2, calls: 2 })
})

test('a branch reports its task cost, total_tokens and tool_uses, else context and counted calls', () => {
  const reported = task('a', null, {
    finalUsage: { total_tokens: 5000, tool_uses: 9 },
    costUsd: 0.75,
    context: { used: 100, window: null, percent: null, model: null },
  })
  const bare = task('b', null, {
    context: { used: 321, window: null, percent: null, model: null },
  })
  const model = modelOf([reported, bare], {
    'tu-a': { toolUseId: 'tu-a', entries: [text('assistant', 'x'), tool('y')] },
    'tu-b': { toolUseId: 'tu-b', entries: [text('assistant', 'x'), tool('y'), tool('z')] },
  })
  assert.deepEqual(
    stats.selectBranchStats(model, reported),
    { cost: 0.75, tokens: 5000, turns: 1, messages: 1, agents: 0, calls: 9 },
  )
  const fallback = stats.selectBranchStats(model, bare)
  assert.equal(fallback.cost, null, 'no cost is estimated')
  assert.equal(fallback.tokens, 321)
  assert.equal(fallback.calls, 2)
})

test('the session sums result usage, else the context reading', () => {
  const events = [
    { event: { type: 'user' } },
    { event: { type: 'result', usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 2 } } },
    { event: { type: 'result', usage: { input_tokens: 1, cache_creation_input_tokens: 3, output_tokens: 'x' } } },
  ]
  assert.equal(stats.sumResultTokens(events), 21)
  assert.equal(stats.sumResultTokens([{ event: { type: 'user' } }]), null)
  const model = modelOf([task('a', null), task('b', 'a')], {}, [tool('1')], 777)
  const input = { cost: 0.5, turns: 3, messages: 7, resultTokens: null, indexedAgents: 4 }
  assert.deepEqual(stats.selectSessionStats(model, input), {
    cost: 0.5,
    tokens: 777,
    turns: 3,
    messages: 7,
    agents: 2,
    calls: 1,
  })
  assert.equal(stats.selectSessionStats(model, { ...input, resultTokens: 21 }).tokens, 21)
  // Before the model has any agent the index count stands in, as today.
  assert.equal(stats.selectSessionStats(modelOf([]), input).agents, 4)
})

test('a user message of files and no text counts as a message, live and after a reload', () => {
  const user = (content, extra = {}) => ({ event: { type: 'user', message: { content }, ...extra } })
  const files = [{ id: 'f1' }]
  assert.equal(
    stats.countMessages([
      user([{ type: 'text', text: 'hi' }]),
      user([], { skein_attachment_count: 1 }),
      user([], { skein_attachments: files }),
      user([], {}),
      user([{ type: 'text', text: '  ' }]),
      { event: { type: 'assistant', message: { content: [{ type: 'text', text: 'ok' }] } } },
      { event: { type: 'assistant', message: { content: [] }, skein_attachment_count: 1 } },
    ]),
    4,
  )
})
