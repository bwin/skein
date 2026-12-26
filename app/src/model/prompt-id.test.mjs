// A file-only prompt of its own stays one entry in the transcript model, also
// live, when the turn before it was stopped. The loader's side of the same rule
// is in server/session-loader.prompt-id.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../tests/helpers/load-ts.mjs'

const { buildModel } = /** @type {Record<string, any>} */ (
  await loadTs(new URL('../model.ts', import.meta.url))
)

test('live: two file-only echoes in a row, the first turn stopped, are two entries', () => {
  const echo = (uuid) => ({
    type: 'user', uuid, skein_local: true, skein_attachment_count: 1,
    skein_attachments: [{ id: uuid, kind: 'image', mime: 'image/png', name: `${uuid}.png`, size: 1 }],
    message: { role: 'user', content: [] },
  })
  const entries = buildModel([echo('a'), echo('b')]).entries.filter((entry) => entry.role === 'user')
  assert.equal(entries.length, 2)
})
