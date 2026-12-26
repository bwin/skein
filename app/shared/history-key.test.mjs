// The history-merge key (decision 12): text without notes, else `#att:<n>`.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  attachmentCountFromContent,
  isAttachmentNoteText,
  promptTextFromContent,
  userEventKey,
} from './history-key.mjs'

const NOTE = '[Attached file: a.pdf at /tmp/a.pdf]'
const user = (content, extra = {}) => ({ type: 'user', message: { content }, ...extra })

test('text turns key on collapsed whitespace', () => {
  assert.equal(userEventKey(user('  hello \n  world ')), 'hello world')
  assert.equal(userEventKey(user([{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }])), 'a b')
})

test('attachment notes are not prompt text', () => {
  assert.equal(isAttachmentNoteText(NOTE), true)
  assert.equal(promptTextFromContent([{ type: 'text', text: 'hi' }, { type: 'text', text: NOTE }]), 'hi')
  assert.equal(userEventKey(user([{ type: 'text', text: 'hi' }, { type: 'text', text: NOTE }])), 'hi')
})

test('an attachment-only turn falls back to the attachment count', () => {
  assert.equal(userEventKey(user([{ type: 'text', text: NOTE }])), '#att:1')
  assert.equal(
    userEventKey(user([{ type: 'image', source: {} }, { type: 'text', text: NOTE }])),
    '#att:2',
  )
  // The loader's metadata wins when it counts more than the content does.
  assert.equal(userEventKey(user([], { skein_attachments: [{}, {}, {}] })), '#att:3')
  assert.equal(attachmentCountFromContent('plain'), 0)
})

test('only user turns with something to match have a key', () => {
  assert.equal(userEventKey({ type: 'assistant', message: { content: 'x' } }), '')
  assert.equal(userEventKey(user('   ')), '')
  assert.equal(userEventKey(null), '')
})
