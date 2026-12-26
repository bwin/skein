// One footer per assistant turn, with numbers only where a real result had them.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../tests/helpers/load-ts.mjs'

const { buildModel, buildTurnFooters, buildBranchTurnFooters, shortenModelName } = await loadTs(
  new URL('../model.ts', import.meta.url),
)

const said = (value, model, extra = {}) => ({
  type: 'assistant', message: { model, content: [{ type: 'text', text: value }] }, ...extra,
})
const asked = (value) => ({ type: 'user', message: { content: value } })

function footers(events, options) {
  const timed = events.map((event, index) => ({ t: index * 100, event }))
  return buildTurnFooters(buildModel(events), timed, options)
}

test('model names are shortened', () => {
  const names = {
    'claude-opus-5-5': 'opus-5.5', 'claude-fable-5-2-20260101': 'fable-5.2', 'claude-haiku-4-5-2026-01-01': 'haiku-4.5',
    sonnet: 'sonnet', '<synthetic>': null, ' ': null,
  }
  for (const [name, short] of Object.entries(names)) assert.equal(shortenModelName(name), short, name)
  assert.equal(shortenModelName(7), null)
})

test('a turn takes the result that closed it, and costs are differences', () => {
  const result = (cost, extra = {}) => ({ type: 'result', total_cost_usd: cost, duration_ms: 50, ...extra })
  const list = footers(
    [
      asked('one'), said('a', 'claude-opus-5-5'), { type: 'system', subtype: 'compact_boundary' }, said('b', 'claude-opus-5-5'),
      result(1, { duration_api_ms: 500, usage: { output_tokens: 20 } }),
      said('late', 'claude-sonnet-5'),
      asked('two'), said('c', 'claude-haiku-4-5'), said('child', 'x', { parent_tool_use_id: 't' }), result(1.5),
      asked('three'), said('d', '<synthetic>'), result(0.2, { uuid: 'imported-result-1' }),
      asked('four'), said('e', 'claude-haiku-4-5'), result(0.1),
    ],
    { effort: ' high ', startedAt: 10_000 },
  )
  const view = list.map((item) => [
    item.key, item.turn, item.model, item.effort, item.durationMs, item.tokensPerSecond, item.costUsd, item.finishedAt,
  ])
  assert.deepEqual(view, [
    ['text-5-0', 0, 'sonnet-5', 'high', null, null, null, null],
    ['text-7-0', 1, 'haiku-4.5', 'high', 50, null, 0.5, 10_900],
    ['text-11-0', 2, null, 'high', null, null, null, null],
    ['text-14-0', 3, 'haiku-4.5', 'high', 50, null, null, 11_500],
  ])
  const [first] = footers([asked('one'), said('a', 'm'), result(1, { duration_api_ms: 500, usage: { output_tokens: 20 } })])
  assert.deepEqual([first.tokensPerSecond, first.costUsd, first.finishedAt, first.effort], [40, 1, null, null])
})

test('a branch has the same turns and no measured values', () => {
  const { entries } = buildModel([asked('one'), said('a', 'm'), asked('two'), said('b', 'm')])
  const list = buildBranchTurnFooters(entries, [], { model: 'claude-opus-5-5', effort: '' })
  assert.deepEqual(list.map((item) => [item.key, item.turn, item.model, item.effort, item.costUsd]), [
    ['text-1-0', 0, 'opus-5.5', null, null],
    ['text-3-0', 1, 'opus-5.5', null, null],
  ])
})

test('the turn model skips sidechain, API error and non-model messages, and a sidechain result', () => {
  const [footer] = footers([
    asked('one'),
    said('a', 'claude-opus-5-5'),
    said('b', 'claude-fable-5-2', { madeBy: 'model' }),
    said('side', 'claude-haiku-4-5', { isSidechain: true }),
    said('err', 'claude-sonnet-5', { isApiErrorMessage: true }),
    said('hook', 'claude-sonnet-5', { madeBy: 'hook' }),
    { type: 'result', isSidechain: true, total_cost_usd: 9, duration_ms: 7 },
  ])
  assert.deepEqual([footer.model, footer.durationMs, footer.costUsd], ['fable-5.2', null, null])
})
