// Attachments as the transcript reads them: which preview URLs may reach an
// <img>, how many files one prompt shows, document blocks, and the bounded
// store of reload previews.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../tests/helpers/load-ts.mjs'

const load = () => loadTs(new URL('./transcript-attachments.ts', import.meta.url))
const shared = await load()

test('a preview URL is kept only for blob: and base64 raster data: URLs', () => {
  const urls = [
    'blob:http://localhost/1', 'data:image/png;base64,AA', 'DATA:IMAGE/WEBP;BASE64,AA',
    'data:image/svg+xml;base64,AA', 'javascript:alert(1)',
    'https://example.test/a.png', ' blob:x', 42,
  ]
  const out = shared.normalizeAttachmentMeta(urls.map((previewUrl, index) => ({ id: `u${index}`, previewUrl })))
  assert.deepEqual(out.map((item) => item.previewUrl ?? null), [
    'blob:http://localhost/1', 'data:image/png;base64,AA', 'DATA:IMAGE/WEBP;BASE64,AA',
    null, null, null, null, null,
  ])
  assert.equal(out.length, urls.length)
  assert.equal('previewUrl' in out[3], false)
})

test('one prompt shows at most eight files, each id once, with cleaned fields', () => {
  const records = [
    null, 'odd', { id: 'a', kind: 'image', size: -1, width: 0, height: 'x' }, { id: 'a', name: 'again' },
    { kind: 'file', mime: 'text/plain', name: 'notes.txt', size: 12, width: 3, height: 4, path: '/tmp/notes.txt', fileId: 'f9' },
    { kind: 'weird' }, { id: 'c' }, { id: 'd' }, { id: 'e' }, { id: 'f' }, { id: 'g' }, { id: 'h' },
  ]
  const out = shared.normalizeAttachmentMeta(records, 'p')
  assert.deepEqual(out.map((item) => item.id), ['a', 'p-4', 'p-5', 'c', 'd', 'e', 'f', 'g'])
  assert.deepEqual(out.slice(0, 3), [
    { id: 'a', kind: 'image', mime: 'image/png', name: 'image-3', size: null, width: null, height: null },
    {
      id: 'p-4', kind: 'document', mime: 'text/plain', name: 'notes.txt', size: 12, width: 3, height: 4,
      path: '/tmp/notes.txt', fileId: 'f9',
    },
    { id: 'p-5', kind: 'other', mime: 'application/octet-stream', name: 'other-6', size: null, width: null, height: null },
  ])
  assert.deepEqual(shared.normalizeAttachmentMeta('not a list'), [])
  assert.deepEqual(shared.normalizeAttachmentMeta([{}]).map((item) => item.id), ['attachment-0'])
})

test('document blocks: base64, text and url sources, named by their place', () => {
  const doc = (source) => ({ type: 'document', source })
  const from = (source, ordinal = 0) => shared.attachmentFromBlock(doc(source), 'u1', ordinal)
  assert.deepEqual(from({ type: 'base64', media_type: 'application/pdf', data: 'QU\nJD' }), {
    id: 'u1-document', kind: 'document', mime: 'application/pdf', name: 'document-1.pdf', size: 3,
  })
  assert.deepEqual(from({ type: 'base64', media_type: 'text/plain', data: 'QQ==' }, 2).size, 1)
  assert.deepEqual(from({ type: 'text', data: 'héllo €' }, 1), {
    id: 'u1-document', kind: 'document', mime: 'application/octet-stream', name: 'document-2.bin', size: 10,
  })
  assert.deepEqual(from({ type: 'url', media_type: 'application/pdf', url: 'https://x.test/dir/report.pdf?a=1#b' }), {
    id: 'u1-document', kind: 'document', mime: 'application/pdf', name: 'report.pdf', size: null,
  })
  assert.equal(from({ type: 'url', url: 'https://x.test/' }).name, 'document-1.bin')
  for (const source of [undefined, { type: 'file', file_id: 'x' }, { type: 'base64', data: 3 }, { type: 'url' }]) {
    assert.equal(from(source), null, JSON.stringify(source))
  }
  const svg = { type: 'image', source: { type: 'base64', media_type: 'image/svg+xml', data: 'AA' } }
  assert.equal(shared.attachmentFromBlock(svg, 'u1', 0), null)
  assert.equal(shared.attachmentFromBlock('text', 'u1', 0), null)
})

test('a file note names the file and takes its type from the path when the name has none', () => {
  assert.deepEqual(shared.attachmentFromNote('[Attached file: report at D:\\in\\report.pdf]', 'u1'), {
    id: 'u1-note', kind: 'document', mime: 'application/pdf', name: 'report', size: null, path: 'D:\\in\\report.pdf',
  })
  assert.equal(shared.attachmentFromNote('[Attached file: a.md at /tmp/x.bin]', 'u1').mime, 'text/markdown')
  assert.equal(shared.attachmentFromNote('plain words', 'u1'), null)
})

test('reload previews: raster only, not too large, the oldest of 500 goes first', async () => {
  const { attachmentFromBlock, inlinePreviewFor, normalizeAttachmentMeta } = await load()
  const image = (id, data = 'AAAA') =>
    attachmentFromBlock({ type: 'image', source: { type: 'base64', media_type: 'image/png', data } }, id, 0)
  for (let index = 0; index < 500; index += 1) image(`p${index}`)
  image('p1', 'BBBB')
  assert.equal(inlinePreviewFor('p0-image'), 'data:image/png;base64,AAAA', 'a known id takes no new place')
  assert.equal(inlinePreviewFor('p1-image'), 'data:image/png;base64,BBBB')
  image('p500')
  assert.deepEqual(['p0', 'p1', 'p500'].map((id) => inlinePreviewFor(`${id}-image`) ?? null), [
    null, 'data:image/png;base64,BBBB', 'data:image/png;base64,AAAA',
  ])
  normalizeAttachmentMeta([
    { id: 'svg', mime: 'image/svg+xml', inlineBase64: 'AA' },
    { id: 'big', mime: 'image/png', inlineBase64: 'A'.repeat(6 * 1024 * 1024 + 1) },
    { id: 'jpg', mime: 'image/jpg', inlineBase64: 'CC' },
  ])
  // Only the jpg took a place, so the next oldest, p1, went.
  assert.deepEqual(['svg', 'big', 'jpg', 'p1-image', 'p2-image'].map((id) => inlinePreviewFor(id) ?? null), [
    null, null, 'data:image/jpg;base64,CC', null, 'data:image/png;base64,AAAA',
  ])
})
