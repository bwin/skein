// What a tool row, a tool group and a task card tell the minimap and the reader.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../../tests/helpers/load-ts.mjs'

const [summary, display] = await loadTs([
  new URL('./tool-summary.ts', import.meta.url),
  new URL('./task-display.ts', import.meta.url),
])
const { toolStatus, toolGroupStatus, commandText, toolGroupSummary } = summary
const { toolGroupSummaryText, toolGroupLabel } = summary
const { taskMapStatus, isDirectChild } = display

const call = (name, result, input = {}) => ({
  kind: 'tool', key: name, toolUseId: name, name, input, parentToolUseId: null, order: 0,
  ...(result ? { result: { text: '', images: [], isError: false, status: null, ...result } } : {}),
})
const running = call('Bash')
const done = call('Bash', {})
const failed = call('Bash', { isError: true })
const launched = call('Bash', { asyncLaunched: true })

test('a call without a result runs; with one it failed, was launched or completed', () => {
  assert.deepEqual(
    [running, failed, launched, done].map(toolStatus),
    ['running', 'failed', 'async', 'completed'],
  )
})

test('a group shows its most urgent call: failed, then running, then launched', () => {
  assert.equal(toolGroupStatus([done, launched, running, failed]), 'failed')
  assert.equal(toolGroupStatus([launched, done, running]), 'running')
  assert.equal(toolGroupStatus([done, launched]), 'async')
  assert.equal(toolGroupStatus([done, done]), 'completed')
  assert.equal(toolGroupStatus([]), 'completed')
})

test('a command tool shows its command or script; any other tool shows none', () => {
  assert.equal(commandText(call('Bash', null, { command: 'ls -la' })), 'ls -la')
  assert.equal(commandText(call('PowerShell', null, { script: 'Get-Item .' })), 'Get-Item .')
  assert.equal(commandText(call('Bash', null, { command: 3, script: 'dir' })), 'dir')
  assert.equal(commandText(call('Read', null, { command: 'ls' })), '')
  assert.equal(commandText(call('Bash')), '')
})

test('calls are counted per raw tool name, so two servers with one tool stay apart', () => {
  const calls = ['Bash', 'Read', 'Bash', 'mcp__alpha__find', 'mcp__beta__find'].map((name) =>
    call(name),
  )
  const items = toolGroupSummary(calls)
  assert.deepEqual(items, [
    { server: null, tool: 'Bash', display: 'Bash', raw: 'Bash', count: 2 },
    { server: null, tool: 'Read', display: 'Read', raw: 'Read', count: 1 },
    { server: 'alpha', tool: 'find', display: 'alpha:find', raw: 'mcp__alpha__find', count: 1 },
    { server: 'beta', tool: 'find', display: 'beta:find', raw: 'mcp__beta__find', count: 1 },
  ])
  assert.equal(toolGroupSummaryText(items), 'Bash ×2 · Read ×1 · alpha:find ×1 · beta:find ×1')
  assert.equal(toolGroupSummaryText([]), '')
})

test('a group label spells calls, the summary, thoughts, failed and denied calls', () => {
  assert.equal(toolGroupLabel(1, 0, 0, 0, ''), '1 tool call')
  assert.equal(toolGroupLabel(2, 1, 0, 0, ''), '2 tool calls, 1 thought')
  assert.equal(
    toolGroupLabel(3, 2, 1, 1, 'Bash ×3'),
    '3 tool calls, Bash ×3, 2 thoughts, 1 failed, 1 denied',
  )
  assert.equal(toolGroupLabel(4, 0, 0, 2, 'Read ×4'), '4 tool calls, Read ×4, 2 denied')
})

test('a launched task reads as async on the map; every other status as itself', () => {
  assert.deepEqual(
    ['async-launched', 'running', 'queued', 'completed', 'failed'].map(taskMapStatus),
    ['async', 'running', 'queued', 'completed', 'failed'],
  )
})

test('a pane shows its own subagents as cards and theirs as rollup rows', () => {
  assert.equal(isDirectChild(1, 0), true)
  assert.equal(isDirectChild(2, 0), false)
  assert.equal(isDirectChild(2, 1), true)
  assert.equal(isDirectChild(3, 1), false)
})
