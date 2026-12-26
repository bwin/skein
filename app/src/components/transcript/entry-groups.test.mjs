import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../../tests/helpers/load-ts.mjs'

const [{ buildRenderGroups, buildRenderUnits, isToolGroup, runSteps, stampEntries }, { countOf }] = await loadTs([
  new URL('./entry-groups.ts', import.meta.url),
  new URL('./count-of.ts', import.meta.url),
])

const entry = (kind, key, order) => ({ kind, key, order, ...(kind === 'text' ? { role: 'assistant' } : {}) })
const list = (...kinds) => kinds.map((kind, index) => entry(kind, `${kind}-${index}`, index))
/** The units of a list as first key, length and whether it shows as a group. */
const units = (entries, footers = []) =>
  buildRenderUnits(stampEntries(entries, footers)).map((unit) => [
    unit.items[0].entry.key,
    unit.items.length,
    isToolGroup(runSteps(unit)),
  ])

test('a run keeps its first key while steps arrive, and is a group from the second on', () => {
  const entries = list('text', 'tool', 'tool', 'tool')
  assert.deepEqual(units(entries.slice(0, 2)), [['text-0', 1, false], ['tool-1', 1, false]])
  assert.deepEqual(units(entries.slice(0, 3)), [['text-0', 1, false], ['tool-1', 2, true]])
  assert.deepEqual(units(entries), [['text-0', 1, false], ['tool-1', 3, true]])
})

test('thoughts alone are one run but no group; a call makes it one', () => {
  const entries = list('thinking', 'thinking', 'tool')
  assert.deepEqual(units(entries.slice(0, 2)), [['thinking-0', 2, false]])
  assert.deepEqual(units(entries), [['thinking-0', 3, true]])
})

test('text, a task, a seam and a footer end a run', () => {
  for (const kind of ['text', 'task', 'seam']) {
    assert.deepEqual(units(list('tool', kind, 'tool')), [
      ['tool-0', 1, false],
      [`${kind}-1`, 1, false],
      ['tool-2', 1, false],
    ])
  }
  const footers = [{ key: 'tool-0', turn: 1, firstOrder: 0, lastOrder: 0 }]
  assert.deepEqual(units(list('tool', 'tool'), footers), [['tool-0', 1, false], ['tool-1', 1, false]])
})

test('a count carries its noun', () => {
  assert.deepEqual([0, 1, 2].map((count) => countOf(count, 'line')), ['0 lines', '1 line', '2 lines'])
})

/** The units of a list as their entries' keys with their turn stamps. */
const stamped = (entries, footers) =>
  buildRenderUnits(stampEntries(entries, footers)).map((unit) => unit.items.map((item) => [item.entry.key, item.turn]))

test('a different turn stamp ends a run; the same stamp keeps it', () => {
  const footer = (firstOrder) => [{ key: 'elsewhere', turn: 0, firstOrder, lastOrder: 1 }]
  assert.deepEqual(stamped(list('tool', 'tool'), footer(1)), [[['tool-0', undefined]], [['tool-1', 0]]])
  assert.deepEqual(stamped(list('tool', 'tool'), footer(0)), [[['tool-0', 0], ['tool-1', 0]]])
})

test('render groups: user rows stand alone, a seam joins an open half-turn, a prompt closes it', () => {
  const user = (key, order) => ({ kind: 'text', role: 'user', key, order })
  const entries = [
    user('u0', 0), entry('seam', 's1', 1), entry('tool', 't2', 2), entry('seam', 's3', 3),
    entry('text', 'a4', 4), user('u5', 5), entry('tool', 't6', 6),
  ]
  const groups = buildRenderGroups(buildRenderUnits(stampEntries(entries, [])))
  assert.deepEqual(
    groups.map((group) =>
      group.kind === 'unit'
        ? ['unit', group.unit.items[0].entry.key]
        : ['assistant', group.key, group.units.map((unit) => unit.items[0].entry.key)],
    ),
    [['unit', 'u0'], ['unit', 's1'], ['assistant', 't2', ['t2', 's3', 'a4']], ['unit', 'u5'], ['assistant', 't6', ['t6']]],
  )
})
