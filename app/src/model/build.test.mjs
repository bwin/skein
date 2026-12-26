// The parts of `buildModel` the captures do not reach.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../tests/helpers/load-ts.mjs'

const [{ buildModel, taskStatus }, { inlinePreviewFor }] = await loadTs([
  new URL('../model.ts', import.meta.url),
  new URL('../transcript-attachments.ts', import.meta.url),
])

const text = (value) => ({ type: 'text', text: value })
const call = (id, name = 'Read', input = {}) => ({ type: 'tool_use', id, name, input })
const answer = (id, content, extra = {}) => ({ type: 'tool_result', tool_use_id: id, content, ...extra })
const assistant = (blocks, extra = {}, message = {}) => ({
  type: 'assistant', message: { id: 'm1', content: blocks, ...message }, ...extra,
})
const user = (content, extra = {}) => ({ type: 'user', message: { content }, ...extra })
const system = (subtype, extra = {}) => ({ type: 'system', subtype, ...extra })
const started = (taskId, toolUseId, extra = {}) =>
  system('task_started', { task_type: 'local_agent', task_id: taskId, tool_use_id: toolUseId, ...extra })
const child = (parent) => ({ parent_tool_use_id: parent })
const PNG = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }

const brief = (entries) =>
  entries.map((entry) => `${entry.kind}:${entry.role ?? entry.name ?? ''}:${entry.text ?? ''}`)

test('an assistant message becomes thinking, text and tool entries in block order', () => {
  const model = buildModel([
    user('hi'),
    assistant([
      { type: 'thinking', thinking: '  ' },
      { type: 'thinking', thinking: 'hm' },
      text(''),
      text('yes'),
      call('t1', 'Bash', { command: 'ls' }),
      call('', 'Bash'),
      call('t2', 'Agent', 'not an object'),
      null,
      { type: 'odd' },
    ]),
  ])
  assert.deepEqual(brief(model.entries), [
    'text:user:hi', 'thinking::hm', 'text:assistant:yes', 'tool:Bash:', 'task:Agent:',
  ])
  assert.deepEqual(model.entries.map((entry) => entry.key), [
    'text-0-0', 'thinking-1-1', 'text-1-3', 'tool-t1', 'task-t2',
  ])
  assert.deepEqual(model.entries[4].input, {})
  assert.deepEqual(Object.keys(model.branches), ['t2'])
  assert.deepEqual(model.eventCounts, { user: 1, assistant: 1 })
})

test('a tool result joins its call: text, error, images', () => {
  const model = buildModel([
    assistant([call('t1'), call('t2'), call('t3')]),
    user([
      answer('t1', [text('a'), PNG, text('b')]),
      answer('t2', 'failed', { is_error: true }),
      answer('unknown', 'x'),
    ]),
    user([answer('t3', null)], {
      toolUseResult: { type: 'image', file: { base64: 'BBBB', type: 'image/webp' } },
    }),
  ])
  const [first, second, third] = model.entries.map((entry) => entry.result)
  assert.equal(model.entries.length, 3)
  assert.equal(first.text, 'a\nb')
  assert.deepEqual(first.images.map((image) => image.id), ['t1-result-0-image'])
  assert.equal(inlinePreviewFor('t1-result-0-image'), 'data:image/png;base64,AAAA')
  assert.deepEqual([second.text, second.isError], ['failed', true])
  assert.deepEqual(third.images.map((image) => [image.id, image.mime]), [['t3-meta-0-image', 'image/webp']])
  assert.equal(third.status, null)
})

test('prompts carry attachments, notes and the state of their queue row', () => {
  const note = '[Attached file: a.pdf at /tmp/a.pdf]'
  const model = buildModel([
    user([text('look'), PNG, text(note)], { uuid: 'u1' }),
    user([text('meta'), text(note)], { skein_attachments: [{ id: 'f1', kind: 'file', name: 'x.txt' }] }),
    user([text('held')], { skein_queue_state: 'queued', skein_queue_paused: true }),
    user([text('odd')], { skein_queue_state: 'odd', skein_queue_paused: true }),
    user([PNG], { uuid: 'u5' }),
    user([]),
    user('   '),
  ])
  const prompts = model.entries
  assert.deepEqual(prompts.map((entry) => entry.text), ['look', 'meta', 'held', 'odd'])
  assert.deepEqual(prompts[0].attachments.map((item) => item.id), ['u1-1-image', 'u1-2-note'])
  assert.deepEqual(prompts[1].attachments.map((item) => item.id), ['f1'])
  assert.deepEqual([prompts[2].queueState, prompts[2].queuePaused], ['queued', true])
  // An attachment-only frame right after a prompt joins that prompt.
  assert.deepEqual([prompts[3].queueState, 'queuePaused' in prompts[3]], [null, false])
  assert.deepEqual(prompts[3].attachments.map((item) => item.id), ['u5-0-image'])
})

test('a waiting prompt with files only is its own entry, not part of the prompt before', () => {
  const model = buildModel([
    user([text('sent')], { uuid: 'u1' }),
    user([PNG], { uuid: 'u2', skein_queue_state: 'queued', skein_queue_paused: true }),
  ])
  const prompts = model.entries
  assert.equal(prompts.length, 2)
  assert.equal(prompts[0].attachments, undefined)
  assert.deepEqual([prompts[1].text, prompts[1].queueState, prompts[1].queuePaused], ['', 'queued', true])
  assert.equal(prompts[1].attachments.length, 1)
})

test('a child that repeats its task prompt or its report shows neither twice', () => {
  const model = buildModel([
    assistant([call('t1', 'Task')]),
    started('a1', 't1', { prompt: 'Do  the\nthing' }),
    user('Do the thing', child('t1')),
    assistant([text('working')], child('t1')),
    assistant([text('All'), text('done.')], child('t1'), { id: 'm9' }),
    system('task_notification', { task_id: 'a1', status: 'completed', summary: 'All done.', summary_is_report: true }),
  ])
  assert.deepEqual(brief(model.branches.t1.entries), ['text:assistant:working'])
  assert.equal(model.tasks.a1.summaryIsReport, true)
  assert.equal(model.tasksByToolUseId.t1, model.tasks.a1)
})

test('task events fill the task and keep its spawn position', () => {
  const model = buildModel([
    assistant([call('t1', 'Agent', { description: 'From the call' })]),
    started('a1', 't1', { model: ' m ', effort: 'low', is_backgrounded: true, subagent_type: 'Explore' }),
    system('task_progress', { task_id: 'a1', description: 'step', last_tool_name: 'Read', usage: { total_tokens: 5, cost_usd: 0.1 } }),
    { type: 'tool_progress', parent_tool_use_id: 't1', elapsed_time_seconds: 9 },
    { type: 'tool_progress', parent_tool_use_id: 't1', elapsed_time_seconds: 4 },
    system('task_updated', { task_id: 'a1', patch: { status: 'completed', end_time: 77 } }),
    system('task_notification', { tool_use_id: 't1', usage: { total_tokens: 8 }, summary: ' ' }),
    system('task_started', { task_type: 'local_bash', task_id: 'b1' }),
    system('task_progress', { task_id: 'nobody' }),
  ])
  assert.deepEqual(Object.keys(model.tasks), ['a1'])
  const { context, finalUsage, liveUsage, ...task } = model.tasks.a1
  assert.deepEqual(task, {
    taskId: 'a1', toolUseId: 't1', description: 'From the call', subagentType: 'Explore',
    spawnDepth: 1, isBackgrounded: true, taskType: 'local_agent', prompt: '', parentTaskId: null,
    progressDescription: 'step', lastToolName: 'Read', updatedStatus: 'completed',
    notificationStatus: 'completed', summary: null, summaryIsReport: false, endTime: 77,
    heartbeatElapsed: 9, asyncLaunched: false, resultText: '', lastSeenOrder: 6, spawnOrder: 1,
    model: 'm', effort: 'low', costUsd: 0.1,
  })
  assert.deepEqual([finalUsage.total_tokens, liveUsage.total_tokens], [8, 5])
  assert.deepEqual(context, { used: null, window: null, percent: null, model: 'm' })
})

test('a launched task stays launched until it is reported', () => {
  const events = [
    assistant([call('t1', 'Agent')]),
    user([answer('t1', 'launched')], { tool_use_result: { status: 'async_launched' } }),
    started('a1', 't1'),
  ]
  const { a1 } = buildModel(events).tasks
  assert.deepEqual([a1.asyncLaunched, a1.isBackgrounded, a1.resultText], [true, true, 'launched'])
  assert.equal(taskStatus(a1), 'async-launched')
})

test('a nested task finds its parent by the place of its call', () => {
  const model = buildModel([
    assistant([call('t1', 'Agent')]),
    started('a1', 't1'),
    assistant([call('t2', 'Agent')], child('t1')),
    started('a2', 't2'),
    assistant([call('t3', 'Agent')], child('t2')),
    started('a3', 't3', { parent_task_id: 'a2', spawn_depth: 7 }),
  ])
  const view = (id) => [model.tasks[id].parentTaskId, model.tasks[id].spawnDepth]
  assert.deepEqual([view('a1'), view('a2'), view('a3')], [[null, 1], ['a1', 2], ['a2', 7]])
})

test('context: the last main request over the window of the result', () => {
  const usage = (input, extra = {}) => ({ usage: { input_tokens: input, cache_read_input_tokens: 10, ...extra } })
  const model = buildModel([
    assistant([call('t1', 'Agent')], {}, { model: 'big', ...usage(90) }),
    started('a1', 't1'),
    assistant([text('x')], { ...child('t1'), perTurnEffort: 'max' }, { model: 'small', ...usage(40) }),
    assistant([text('y')], {}, { model: 'big', ...usage(900, { iterations: [
      { input_tokens: 190 }, { type: 'compaction', input_tokens: 5 },
    ] }) }),
    assistant([text('z')], {}, { model: '<synthetic>', ...usage(5_000) }),
    { type: 'stream_event', event: { type: 'message_delta', usage: { input_tokens: 0 } } },
    { type: 'result', modelUsage: { small: { contextWindow: 100 }, big: { contextWindow: 1_000 } } },
  ])
  assert.deepEqual(model.context, { used: 190, window: 1_000, percent: 19, model: 'big' })
  assert.deepEqual(model.tasks.a1.context, { used: 50, window: 100, percent: 50, model: 'small' })
  assert.equal(model.tasks.a1.effort, 'max')
})

test('a result under a task call sets that task cost; denials from results and events reach the call', () => {
  const model = buildModel([
    assistant([call('t1', 'Agent')]),
    started('a1', 't1'),
    { type: 'result', total_cost_usd: 1, duration_ms: 10, num_turns: 2, is_error: true },
    { type: 'result', total_cost_usd: 2, num_turns: 3, permission_denials: [{ tool_use_id: 'x' }, {}] },
    { type: 'result', parent_tool_use_id: 't1', total_cost_usd: 0.25 },
    system('permission_denied', { tool_use_id: 'y', tool_name: 'Bash', message: 'no' }),
    system('permission_denied', { tool_use_id: 'z', decision_reason: 'rule', message: 'no' }),
  ])
  assert.equal(model.tasks.a1.costUsd, 0.25)
  assert.deepEqual(model.denials, {
    x: { toolName: 'tool', message: 'Denied by policy' },
    y: { toolName: 'Bash', message: 'no' },
    z: { toolName: 'tool', message: 'rule' },
  })
})

test('a compaction boundary is a seam with the numbers it carried', () => {
  const metadata = { trigger: ' auto ', preTokens: 5, postTokens: -1, durationMs: '3', precomputed: false }
  const model = buildModel([
    user('a'),
    system('compact_boundary', { uuid: 'b1', compactMetadata: metadata }),
    system('compact_boundary', { parent_tool_use_id: 't1' }),
  ])
  assert.deepEqual(model.entries[1], {
    kind: 'seam', key: 'seam-b1', order: 1,
    metadata: {
      trigger: 'auto', preTokens: 5, postTokens: null, cumulativeDroppedTokens: null,
      durationMs: null, precomputed: false,
    },
  })
  assert.equal(model.branches.t1.entries[0].key, 'seam-2')
})

test('an attachment-only line joins the prompt before it only with the same prompt id', () => {
  const model = buildModel([
    user([text('one')], { uuid: 'u1', promptId: 'p1' }),
    user([PNG], { uuid: 'u2', promptId: 'p1' }),
    user([text('two')], { uuid: 'u3', promptId: 'p2' }),
    user([PNG], { uuid: 'u4', promptId: 'p3' }),
    user([text('mine')], { uuid: 'L5', skein_local: true }),
    user([PNG], { uuid: 'u6' }),
  ])
  assert.deepEqual(
    model.entries.map((entry) => [entry.text, entry.joinKey ?? null, (entry.attachments ?? []).map((item) => item.id)]),
    [
      ['one', 'p1', ['u2-0-image']],
      ['two', 'p2', []],
      ['', 'p3', ['u4-0-image']],
      ['mine', 'local:L5', []],
      ['', null, ['u6-0-image']],
    ],
  )
})

test('context: message_start of the main thread gives the prompt size and the model', () => {
  const start = (message, extra = {}) => ({ type: 'stream_event', event: { type: 'message_start', message }, ...extra })
  const model = buildModel([
    start({ model: 'big', usage: { input_tokens: 100, cache_read_input_tokens: 20 } }),
    start({ model: '<synthetic>', usage: { input_tokens: 5_000 } }),
    start({ model: 'small', usage: { input_tokens: 7 } }, { isSidechain: true }),
    start({ model: 'small', usage: { input_tokens: 9 } }, child('t9')),
    start({ usage: { input_tokens: 0 } }),
    { type: 'result', modelUsage: { small: { contextWindow: 100 }, big: { contextWindow: 1_000 } } },
  ])
  assert.deepEqual(model.context, { used: 120, window: 1_000, percent: 12, model: 'big' })
})
