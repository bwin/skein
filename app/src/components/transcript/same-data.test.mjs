import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../../tests/helpers/load-ts.mjs'

const { sameData, sameToolRow, sameToolGroup } = await loadTs(
  new URL('./same-data.ts', import.meta.url),
)

const call = (over = {}) => ({
  kind: 'tool',
  key: 'k',
  toolUseId: 'id',
  name: 'Read',
  input: { file_path: 'a.ts', lines: [1, 2] },
  ...over,
})
const result = { text: 'ok', images: [], isError: false }
const model = (denials = {}) => ({ denials, entries: [] })

test('sameData compares contents, and only of plain data', () => {
  assert.equal(sameData(call(), call()), true)
  assert.equal(sameData(call(), call({ input: { file_path: 'a.ts', lines: [1, 3] } })), false)
  assert.equal(sameData({ a: undefined }, { b: undefined }), false)
  assert.equal(sameData([], {}), false)
  assert.equal(sameData(null, {}), false)
  assert.equal(sameData(new Map(), new Map()), false)
  assert.equal(sameData(() => {}, () => {}), false)
})

test('a tool row renders again for its own result and its own denial only', () => {
  const props = (entry, denials) => ({ entry, model: model(denials), turn: 1 })
  assert.equal(sameToolRow(props(call()), props(call())), true)
  assert.equal(sameToolRow(props(call()), props(call({ result }))), false)
  assert.equal(sameToolRow(props(call()), props(call(), { other: { message: 'no' } })), true)
  assert.equal(sameToolRow(props(call()), props(call(), { id: { message: 'no' } })), false)
})

test('a tool row renders again for a new onOpenChange function, not for the same one', () => {
  const onOpenChange = () => {}
  const props = (handler) => ({ entry: call(), model: model(), turn: 1, onOpenChange: handler })
  assert.equal(sameToolRow(props(onOpenChange), props(onOpenChange)), true)
  assert.equal(sameToolRow(props(onOpenChange), props(() => {})), false)
})

test('a tool group renders again for a new call, a result and a denial', () => {
  const props = (entries, denials) => ({ entries, model: model(denials), turn: 1 })
  const thought = { kind: 'thinking', key: 't', text: 'hm' }
  const before = props([thought, call()])
  assert.equal(sameToolGroup(before, props([thought, call()])), true)
  assert.equal(sameToolGroup(before, props([thought, call(), call({ key: 'n' })])), false)
  assert.equal(sameToolGroup(before, props([thought, call({ result })])), false)
  assert.equal(sameToolGroup(before, props([thought, call()], { id: { message: 'no' } })), false)
})
