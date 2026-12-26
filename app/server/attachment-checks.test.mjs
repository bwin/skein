// What an upload says about itself, checked: its file name, its declared image
// type against its first bytes, the size caps, the ids of a send, and the image
// block the CLI is given. The store tests run on a temporary folder.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { AttachmentStore, buildAttachmentContent } from './attachments.mjs'
import { filenameFromHeader, sanitizeFilename, sniffImageMime } from './attachment-checks.mjs'
import { validateUserContent } from './live-input.mjs'
import { LiveError } from './live-error.mjs'
import { PNG } from './test-http.mjs'
import { tempRoot } from './temp-root.mjs'

const TEMP = tempRoot('skein-checks-test-')
// No store of this file may reach the user's folder, not even by default.
process.env.SKEIN_ATTACHMENTS_DIR = path.join(TEMP, 'default')

const SESSION = 'c0ffee00-0000-4000-8000-000000000001'
const MB = 1024 * 1024
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
const GIF = Buffer.from('GIF89a\x01\x00\x01\x00', 'latin1')
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([4, 0, 0, 0]), Buffer.from('WEBPVP8 ')])

/** A store on its own folder, its start sweep done, closed after the test. */
async function storeFor(t) {
  const store = new AttachmentStore({ root: fs.mkdtempSync(path.join(TEMP, 'store-')) })
  t.after(() => store.close())
  await store.sweeping
  return store
}

/** `bytes` of this size that start with `head`. */
const sized = (head, size) => Buffer.concat([head, Buffer.alloc(size - head.length, 7)])
const upload = (store, bytes, mime, filename = 'x') =>
  store.add(Readable.from([bytes]), { mime, filename })
const staged = (store) => fs.readdirSync(path.join(store.root, 'staging'))
/** Refused with a LiveError of this status and exactly this message. */
const refused = (status, message) => (/** @type {any} */ error) =>
  error instanceof LiveError && error.statusCode === status && error.message === message

test('a file name keeps only its last path part, without hidden or Windows-hostile characters', () => {
  const cases = [
    ['C:\\Users\\x\\report.pdf', 'report.pdf'],
    ['../../etc/passwd', 'passwd'],
    ['a\u0000b\u001fc\u007f.txt', 'abc.txt'],
    ['evil\u202egnp.exe', 'evilgnp.exe'],
    ['\u2066x\u2069.txt', 'x.txt'],
    ['a<b>c:d"e|f?g*h.txt', 'a_b_c_d_e_f_g_h.txt'],
    ['  ..hidden.txt. . ', 'hidden.txt'],
    ['', 'attachment'],
    ['...', 'attachment'],
    ['folder/', 'attachment'],
    [undefined, 'attachment'],
    [42, 'attachment'],
  ]
  for (const [input, expected] of cases) {
    assert.equal(sanitizeFilename(input), expected, JSON.stringify(input))
  }
})

test('a name longer than 120 characters is cut to 120 and keeps at most 12 characters of its extension', () => {
  const exact = `${'n'.repeat(116)}.txt`
  assert.equal(sanitizeFilename(exact), exact)
  assert.equal(sanitizeFilename(`${'n'.repeat(200)}.txt`), `${'n'.repeat(116)}.txt`)
  assert.equal(
    sanitizeFilename(`a.${'x'.repeat(200)}`),
    `a.${'x'.repeat(106)}.${'x'.repeat(11)}`,
  )
  assert.equal(sanitizeFilename(`a.${'x'.repeat(200)}`).length, 120)
})

test('Windows device names get a leading underscore; names that only start like one do not', () => {
  const cases = [
    ['CON', '_CON'],
    ['nul.txt', '_nul.txt'],
    ['Com1.log', '_Com1.log'],
    ['lpt9', '_lpt9'],
    ['aux.tar.gz', '_aux.tar.gz'],
    [' prn ', '_prn'],
  ]
  for (const [input, expected] of cases) assert.equal(sanitizeFilename(input), expected, input)
  for (const name of ['console.txt', 'com0.txt', 'com10.txt', 'prn-notes.txt', 'mycon.txt']) {
    assert.equal(sanitizeFilename(name), name)
  }
})

test('the filename header is decoded, and a broken encoding is sanitised as it came', () => {
  assert.equal(filenameFromHeader(encodeURIComponent('Bericht ü.pdf')), 'Bericht ü.pdf')
  assert.equal(filenameFromHeader('a%2Fb.txt'), 'b.txt')
  assert.equal(filenameFromHeader('..%2F%3Cx%3E'), '_x_')
  assert.equal(filenameFromHeader('100%.txt'), '100%.txt')
  assert.equal(filenameFromHeader('a%ZZ<b>.txt'), 'a%ZZ_b_.txt')
  assert.equal(filenameFromHeader('dir%2Fa%ZZ'), 'dir%2Fa%ZZ')
  assert.equal(filenameFromHeader('x/y%E0%A4%A.txt'), 'y%E0%A4%A.txt')
  for (const value of ['', undefined, 7]) assert.equal(filenameFromHeader(value), 'attachment')
})

test('JPEG, GIF and WebP are told by their first bytes; near misses are not', () => {
  assert.equal(sniffImageMime(JPEG), 'image/jpeg')
  assert.equal(sniffImageMime([0xff, 0xd8, 0xff]), 'image/jpeg')
  assert.equal(sniffImageMime(GIF), 'image/gif')
  assert.equal(sniffImageMime(Buffer.from('GIF87a')), 'image/gif')
  assert.equal(sniffImageMime(WEBP), 'image/webp')
  assert.equal(sniffImageMime(PNG), 'image/png')
  const misses = [
    [0xff, 0xd8],
    [0xff, 0xd8, 0xfe],
    Buffer.from('GIF88a'),
    Buffer.from('GIF89'),
    Buffer.from('RIFF\x04\x00\x00\x00WAVE'),
    Buffer.from('RIFF\x04\x00\x00\x00WEB'),
    Buffer.from('<svg/>'),
    [],
    undefined,
  ]
  for (const head of misses) assert.equal(sniffImageMime(head), null, JSON.stringify(head))
})

test('an upload declared as an image is refused when its bytes are another type, and leaves nothing behind', async (t) => {
  const store = await storeFor(t)
  /** @type {Array<[Buffer, string, string]>} */
  const cases = [
    [JPEG, 'image/png', 'The bytes are not a valid PNG image.'],
    [PNG, 'image/jpeg', 'The bytes are not a valid JPEG image.'],
    [Buffer.from('plain text'), 'image/gif', 'The bytes are not a valid GIF image.'],
    [GIF, 'image/webp', 'The bytes are not a valid WebP image.'],
  ]
  for (const [bytes, mime, message] of cases) {
    await assert.rejects(upload(store, bytes, mime), refused(400, message), mime)
  }
  assert.deepEqual(staged(store), [])
})

test('JPEG, GIF and WebP bytes under their own declared type are kept as images', async (t) => {
  const store = await storeFor(t)
  /** @type {Array<[Buffer, string, string]>} */
  const cases = [
    [JPEG, 'Image/JPEG; q=1', 'image/jpeg'],
    [GIF, 'image/gif', 'image/gif'],
    [WEBP, 'image/webp', 'image/webp'],
  ]
  for (const [bytes, declared, mime] of cases) {
    const entry = await upload(store, bytes, declared)
    assert.deepEqual([entry.kind, entry.mime, entry.size], ['image', mime, bytes.length])
    assert.deepEqual(await store.image(entry.id), { mime, bytes })
  }
})

test('an image over 10 MB is refused with 413; a file of that size is kept', async (t) => {
  const store = await storeFor(t)
  const big = sized(PNG, 10 * MB + 1)
  await assert.rejects(upload(store, big, 'image/png'), refused(413, 'Images are limited to 10 MB.'))
  assert.deepEqual(staged(store), [])
  const atCap = await upload(store, sized(PNG, 10 * MB), 'image/png')
  assert.deepEqual([atCap.kind, atCap.size], ['image', 10 * MB])
  const file = await upload(store, big, 'application/octet-stream')
  assert.deepEqual([file.kind, file.size], ['file', 10 * MB + 1])
})

test('the ids of a send: an array of at most 8 strings of 1 to 100 characters', async (t) => {
  const store = await storeFor(t)
  const entry = await upload(store, Buffer.from('hello'), 'text/plain', 'a.txt')
  const send = (ids) => buildAttachmentContent(store, ids, SESSION)
  await assert.rejects(send('nope'), refused(400, 'attachments must be an array of ids.'))
  await assert.rejects(send({ 0: entry.id }), refused(400, 'attachments must be an array of ids.'))
  await assert.rejects(
    send(Array(9).fill(entry.id)),
    refused(400, 'A message can carry at most 8 attachments.'),
  )
  for (const bad of ['', 7, null, 'x'.repeat(101)]) {
    await assert.rejects(send([entry.id, bad]), refused(400, 'Attachment ids must be strings.'))
  }
  // Eight is allowed, and a well-formed unknown id is the next refusal.
  const eight = await send(Array(8).fill(entry.id))
  assert.equal(eight.blocks.length, 8)
  const unknown = 'u'.repeat(100)
  await assert.rejects(send([unknown]), refused(400, `Unknown attachment: ${unknown}`))
  assert.equal((await store.lookup([entry.id]))[0].sessionId, null, 'nothing moved')
})

test('inline images of one message are capped at 4 MB together; files do not count', async (t) => {
  const store = await storeFor(t)
  const half = await upload(store, sized(PNG, 2 * MB), 'image/png')
  const other = await upload(store, sized(PNG, 2 * MB), 'image/png')
  const tiny = await upload(store, PNG, 'image/png')
  const file = await upload(store, sized(PNG, 5 * MB), 'application/octet-stream')
  const send = (ids) => buildAttachmentContent(store, ids, SESSION)

  const atCap = await send([half.id, other.id, file.id])
  assert.deepEqual(atCap.blocks.map((block) => block.type), ['image', 'image', 'text'])
  await assert.rejects(
    send([half.id, other.id, tiny.id]),
    refused(413, 'Inline images are limited to 4 MB per message.'),
  )
  const known = await store.lookup([half.id, other.id, tiny.id, file.id])
  assert.deepEqual(known.map((item) => item.sessionId), [null, null, null, null])
})

test('the image block for the CLI carries the bytes as base64 and passes the stdin check', async (t) => {
  const store = await storeFor(t)
  const image = await upload(store, PNG, 'image/png', 'p.png')
  const { blocks, names } = await buildAttachmentContent(store, [image.id], SESSION)
  assert.deepEqual(names, ['p.png'])
  assert.deepEqual(blocks, [
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgoBAgME' } },
  ])
  assert.doesNotThrow(() => validateUserContent([{ type: 'text', text: 'look' }, ...blocks]))
  for (const mime of ['image/jpeg', 'image/gif', 'image/webp']) {
    const block = { type: 'image', source: { type: 'base64', media_type: mime, data: 'AAAA' } }
    assert.doesNotThrow(() => validateUserContent([block]), mime)
  }
})

test('a malformed image block is refused before anything is written to stdin', () => {
  const good = { type: 'base64', media_type: 'image/png', data: 'AAAA' }
  const sources = [
    undefined,
    null,
    'AAAA',
    { ...good, type: 'url' },
    { ...good, media_type: 'image/svg+xml' },
    { ...good, media_type: 'image/jpg' },
    { ...good, media_type: 'IMAGE/PNG' },
    { ...good, data: 42 },
    { ...good, data: '' },
  ]
  for (const source of sources) {
    assert.throws(
      () => validateUserContent([{ type: 'text', text: 'ok' }, { type: 'image', source }]),
      refused(400, 'Image content block is malformed.'),
      JSON.stringify(source),
    )
  }
})
