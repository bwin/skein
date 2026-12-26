// Attachment store tests: root recreation, closed refusal and input errors.
// No HTTP, no CLI: the store streams from a Readable.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import {
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { AttachmentStore } from './attachments.mjs'
import { MAX_FILE_BYTES } from '../shared/attachments.mjs'
import { LiveError } from './live-error.mjs'
import { tempRoot } from './temp-root.mjs'

/** A store folder that does not exist yet, removed when the test process ends. */
function storeRoot() {
  return path.join(tempRoot('skein-attachment-test-'), 'run')
}

function body(bytes) {
  return Readable.from(bytes.length ? [bytes] : [])
}

test('add recreates a missing root', async () => {
  const store = new AttachmentStore({ root: storeRoot() })
  const root = store.root
  rmSync(root, { recursive: true, force: true })
  assert.equal(existsSync(root), false)

  const entry = await store.add(body(Buffer.from('hello attachment')), {
    mime: 'text/plain',
    filename: 'hello.txt',
  })
  assert.equal(entry.name, 'hello.txt')
  assert.equal(entry.kind, 'file')
  assert.equal(entry.size, 16)
  assert.equal(readFileSync(entry.path, 'utf8'), 'hello attachment')
  assert.equal(existsSync(root), true)
  store.close()
})

test('a closed store refuses new uploads with a clear LiveError', async () => {
  const store = new AttachmentStore({ root: storeRoot() })
  store.close()
  await assert.rejects(
    store.add(body(Buffer.from('x')), { mime: 'text/plain' }),
    (error) =>
      error instanceof LiveError &&
      error.statusCode === 500 &&
      /closed/.test(error.message),
  )
})

test('an uncreatable root is reported as a clear LiveError', async () => {
  const store = new AttachmentStore({ root: storeRoot() })
  const original = store.root
  const blocked = path.join(
    tempRoot('skein-attachment-blocked-'),
    'file',
  )
  writeFileSync(blocked, 'not a directory')
  store.root = path.join(blocked, 'child')

  await assert.rejects(
    store.add(body(Buffer.from('x')), { mime: 'text/plain' }),
    (error) =>
      error instanceof LiveError &&
      error.statusCode === 500 &&
      error.message === 'Could not prepare the attachment store.',
  )

  store.root = original
  store.close()
})

test('empty and oversize bodies keep their existing errors', async () => {
  const store = new AttachmentStore({ root: storeRoot() })
  await assert.rejects(
    store.add(body(Buffer.alloc(0)), { mime: 'text/plain' }),
    (error) =>
      error instanceof LiveError &&
      error.statusCode === 400 &&
      /empty/.test(error.message),
  )
  await assert.rejects(
    store.add(body(Buffer.alloc(MAX_FILE_BYTES + 1)), { mime: 'text/plain' }),
    (error) =>
      error instanceof LiveError &&
      error.statusCode === 413 &&
      /limited/.test(error.message),
  )
  store.close()
})
