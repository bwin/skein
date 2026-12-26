// The pure selectors: turns and cost of a session, and the rail's list.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../tests/helpers/load-ts.mjs'
import { loaded, meta } from './store-harness.mjs'

const sessions = await loadTs(new URL('../sessions.ts', import.meta.url))
const { summarizeSession, visibleSessions, sortSessions, matchesSessionQuery } = sessions

const user = (content, extra = {}) => ({ type: 'user', message: { content }, ...extra })
const result = (cost, extra = {}) => ({ type: 'result', total_cost_usd: cost, ...extra })
const summary = (events, cost = null) =>
  summarizeSession(meta('s1', { costUsd: cost }), loaded(events.map((event) => ({ t: 0, event }))))

test('turns are main-thread prompts, not tool results or child prompts', () => {
  assert.deepEqual(
    summary([
      user('one'),
      user([{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }]),
      user('child', { parent_tool_use_id: 'task' }),
      user([{ type: 'image', source: {} }]),
      { type: 'assistant' },
    ]),
    { turns: 2, costUsd: null, isError: false },
  )
})

test('the cost is the highest known total; a later $0 does not lower it', () => {
  assert.equal(summary([result(0.5), result(0)]).costUsd, 0.5)
  assert.equal(summary([result(0.5)], 0.9).costUsd, 0.9)
  assert.equal(summary([result(1.5)], 0.9).costUsd, 1.5)
  assert.equal(summary([result(Number.NaN), result('1')]).costUsd, null)
  assert.equal(summary([result(0)]).costUsd, 0)
})

test('one failed result marks the session; nothing loaded is empty', () => {
  assert.equal(summary([result(1, { is_error: true }), result(2)]).isError, true)
  assert.deepEqual(summarizeSession(null, undefined), { turns: 0, costUsd: null, isError: false })
})

test('the rail shows this repo first, newest first, filtered by every term', () => {
  const list = [
    meta('a', { updatedAt: 1 }),
    meta('b', { updatedAt: 9, isCurrent: false, title: 'Other exporter' }),
    meta('c', { updatedAt: 5, title: 'Exporter audit' }),
  ]
  const ids = (items) => items.map((item) => item.id)
  assert.deepEqual(ids(sortSessions(list)), ['c', 'a', 'b'])
  assert.deepEqual(ids(list), ['a', 'b', 'c'])
  assert.deepEqual(ids(visibleSessions(list, '  ')), ['c', 'a', 'b'])
  assert.deepEqual(ids(visibleSessions(list, 'exporter REPO')), ['c', 'b'])
  assert.deepEqual(visibleSessions(list, 'exporter zzz'), [])
  assert.equal(matchesSessionQuery(list[0], ''), true)
})

test('normalizers drop what the server should not have sent', () => {
  assert.equal(sessions.normalizeSession({ id: '' }), null)
  assert.equal(sessions.normalizeMcpConsent({ cwd: 'x' }), null)
  assert.deepEqual(
    sessions.normalizeMcpConsent({
      cwd: 'x',
      projectKey: 'k',
      servers: [{ name: 'a', type: 'odd', envKeys: ['A', 1], url: '' }, { type: 'stdio' }],
    }),
    {
      cwd: 'x', projectKey: 'k', filePath: '', hash: null, error: null,
      servers: [{ name: 'a', type: 'unknown', hasSecret: false, risk: '', envKeys: ['A'] }],
    },
  )
  assert.deepEqual(sessions.normalizeAppliedSettings({ model: 'm', ultracode: 1 }), {
    model: 'm', effort: null, ultracode: null, ultracodeRequested: null,
    ultracodeAvailable: null, ultrathinkAvailable: null,
  })
  assert.equal(sessions.normalizeAppliedSettings([]), null)
})

test('the effort lists of the session controls', () => {
  assert.deepEqual(sessions.EFFORT_LEVELS, ['low', 'medium', 'high', 'xhigh', 'max'])
  assert.deepEqual(sessions.EFFORT_OPTIONS, [
    { value: '', label: 'default' },
    { value: 'low', label: 'low' },
    { value: 'medium', label: 'medium' },
    { value: 'high', label: 'high' },
    { value: 'xhigh', label: 'xhigh' },
    { value: 'max', label: 'max' },
  ])
})
