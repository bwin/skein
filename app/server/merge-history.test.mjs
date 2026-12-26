// mergeHistory matches a locally echoed prompt to its disk twin by the shared
// history key (decision 12): prompt text without attachment notes, else
// `#att:<count>` for an attachment-only turn.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeHistory } from './session-registry.mjs'

const entry = (event) => ({ event })
const disk = (uuid, content, extra = {}) =>
  entry({ type: 'user', uuid, message: { role: 'user', content }, ...extra })
const local = (uuid, content, extra = {}) =>
  entry({
    type: 'user',
    uuid,
    skein_local: true,
    message: { role: 'user', content },
    ...extra,
  })

const note = '[Attached file: notes.txt at /tmp/skein-attachments/a/notes.txt]'
const image = {
  type: 'image',
  source: { type: 'base64', media_type: 'image/png', data: 'AAAA' },
}

test('a local text prompt is dropped once its disk twin exists', () => {
  const merged = mergeHistory(
    [disk('real-1', 'hello   there')],
    [local('local-1', 'hello there')],
  )
  assert.deepEqual(merged.map((item) => item.event.uuid), ['real-1'])
})

test('an attachment note does not change the key of a text prompt', () => {
  const merged = mergeHistory(
    [disk('real-1', [{ type: 'text', text: 'read this' }, { type: 'text', text: note }])],
    [local('local-1', 'read this')],
  )
  assert.deepEqual(merged.map((item) => item.event.uuid), ['real-1'])
})

test('an attachment-only turn matches by attachment count', () => {
  const merged = mergeHistory(
    [disk('real-1', [image, { type: 'text', text: note }])],
    [local('local-1', '', { skein_attachments: [{ id: 'a' }, { id: 'b' }] })],
  )
  assert.deepEqual(merged.map((item) => item.event.uuid), ['real-1'])
})

test('attachment-only turns with a different count are both kept', () => {
  const merged = mergeHistory(
    [disk('real-1', [image])],
    [local('local-1', '', { skein_attachments: [{ id: 'a' }, { id: 'b' }] })],
  )
  assert.deepEqual(merged.map((item) => item.event.uuid), ['real-1', 'local-1'])
})

test('each disk turn absorbs one local echo', () => {
  const merged = mergeHistory(
    [disk('real-1', [image])],
    [
      local('local-1', '', { skein_attachments: [{ id: 'a' }] }),
      local('local-2', '', { skein_attachments: [{ id: 'b' }] }),
    ],
  )
  assert.deepEqual(merged.map((item) => item.event.uuid), ['real-1', 'local-2'])
})

test('a local turn with nothing to match on is kept', () => {
  const merged = mergeHistory([disk('real-1', 'hi')], [local('local-1', '')])
  assert.deepEqual(merged.map((item) => item.event.uuid), ['real-1', 'local-1'])
})
