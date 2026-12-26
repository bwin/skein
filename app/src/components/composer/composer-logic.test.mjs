import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../../tests/helpers/load-ts.mjs'

const { textAfterSend } = await loadTs(new URL('./text-after-send.ts', import.meta.url))
const { contextUsage } = await loadTs(new URL('./context-usage.ts', import.meta.url))
const copy = await loadTs(new URL('./send-copy.ts', import.meta.url))
const { ATTACH_HINT, admitFiles, moveTray, updateTray, uploadedBefore, useAttachmentTrays } = await loadTs(
  new URL('../../attachment-tray.ts', import.meta.url),
)

const MB = 1024 * 1024
const file = (name, size, type = 'image/png') => ({ name, size, type, lastModified: 1 })
const names = ({ admitted }) => admitted.map((entry) => entry.file.name)

test('a send removes its own text and keeps what was typed after it', () => {
  assert.equal(textAfterSend('one', 'one'), '')
  assert.equal(textAfterSend('one\n\ntwo', 'one'), 'two')
  assert.equal(textAfterSend('one two ', 'one'), 'two ')
  assert.equal(textAfterSend('rewritten', 'one'), 'rewritten')
  assert.equal(textAfterSend('', 'one'), '')
})

test('images of one message stop at 4 MB in total, other files do not count', () => {
  const first = admitFiles([], [file('a.png', 3 * MB), file('b.png', MB + 1), file('c.png', MB)])
  assert.deepEqual(names(first), ['a.png', 'c.png'])
  assert.deepEqual(first.problems, [
    'b.png was not attached: the images of one message are limited to 4 MB together',
  ])
  const files = [file('d.pdf', 20 * MB, 'application/pdf'), file('e.gif', 1, 'image/gif')]
  const next = admitFiles(first.admitted, files)
  assert.deepEqual(names(next), ['d.pdf'])
  assert.equal(next.problems.length, 1)
})

test('a file over its own, the total or the count limit is refused with the reason', () => {
  const pdf = (name, size) => file(name, size, 'application/pdf')
  assert.match(admitFiles([], [pdf('big.pdf', 26 * MB)]).problems[0], /^big\.pdf .*25 MB/)
  const total = admitFiles([], [pdf('a.pdf', 25 * MB), pdf('b.pdf', 16 * MB)])
  assert.deepEqual(names(total), ['a.pdf'])
  assert.match(total.problems[0], /40 MB per message/)
  const many = admitFiles([], Array.from({ length: 10 }, (_, i) => pdf(`${i}.pdf`, 1)))
  assert.equal(many.admitted.length, 8)
  assert.equal(many.problems.length, 1)
  const again = admitFiles(many.admitted, [pdf('0.pdf', 1)])
  assert.deepEqual([again.admitted, again.problems], [[], []], 'the same file again is ignored')
})

test('a tray moves to the new scope and leaves nothing behind', () => {
  updateTray('__new__', () => ({ items: [{ localId: 'b' }], error: 'why' }))
  updateTray('s1', () => ({ items: [{ localId: 'a' }], error: null }))
  moveTray('__new__', 's1')
  const items = [{ localId: 'a' }, { localId: 'b' }]
  assert.deepEqual(useAttachmentTrays.getState().trays, { s1: { items, error: 'why' } })
  moveTray('__new__', 's1')
  assert.deepEqual(useAttachmentTrays.getState().trays.s1.items, items)
})

test('the attach tooltip names the limits that apply', () => {
  for (const part of ['8 per message', '40 MB in total', '4 MB', '25 MB']) {
    assert.ok(ATTACH_HINT.includes(part), `${part} in "${ATTACH_HINT}"`)
  }
})

test('context usage: numbers, tone and the missing window', () => {
  const meter = (used, window, percent = null) => contextUsage({ used, window, percent, model: null })
  assert.deepEqual(meter(12_300, 1_000_000), {
    tone: 'is-normal',
    percent: 1.23,
    used: '12k',
    window: '1M',
    percentText: '1.2%',
  })
  assert.equal(meter(150_000, 1_000_000).tone, 'is-normal')
  assert.equal(meter(150_001, 1_000_000).tone, 'is-warn')
  assert.equal(meter(190_000, 200_000).tone, 'is-over')
  assert.deepEqual(meter(null, 200_000), {
    tone: 'is-unknown',
    percent: null,
    used: '—',
    window: '—',
    percentText: null,
  })
})

test('why a prompt cannot be sent, and when it can still be held', () => {
  const ready = {
    status: 'active',
    stopping: false,
    requesting: false,
    sending: false,
    uploading: false,
    uploadFailed: false,
    dictating: false,
    hasContent: true,
    blockedBy: null,
  }
  assert.equal(copy.sendObstacle(ready), null)
  assert.equal(copy.canHold(ready), true)
  const stopping = { ...ready, stopping: true }
  assert.equal(copy.sendObstacle(stopping), 'Stopping the turn…')
  assert.equal(copy.canHold(stopping), true)
  const failed = { ...ready, uploadFailed: true }
  assert.equal(copy.sendObstacle(failed), 'Remove the failed attachment first')
  assert.equal(copy.canHold(failed), false)
  assert.equal(copy.canHold({ ...ready, hasContent: false }), false, 'nothing to hold')
  assert.equal(copy.sendObstacle({ ...ready, hasContent: false }), 'Type a prompt or attach a file to send')
  assert.equal(copy.sendObstacle({ ...ready, blockedBy: 'Set a folder' }), 'Set a folder')
})

test('a queued prompt comes back only when nothing is under way in the field', () => {
  const state = {
    status: 'working', stopping: false, requesting: true, sending: false, uploading: false,
    uploadFailed: false, dictating: false, hasContent: true, blockedBy: 'Pick a folder first',
  }
  const why = (patch) => copy.editObstacle({ ...state, ...patch })
  assert.equal(why({}), null, 'a blocked send does not block an edit')
  assert.match(why({ uploading: true }), /^Not editable yet · .*uploads/)
  assert.match(why({ uploadFailed: true }), /^Not editable yet · .*failed attachment/)
  assert.match(why({ dictating: true }), /^Not editable yet · .*[Dd]ictation/)
  assert.match(why({ sending: true }), /^Not editable yet · /)
})

test('a file that is known only by its id is ready and has no size', () => {
  assert.deepEqual(uploadedBefore('f1'), {
    localId: 'f1', dedupeKey: 'f1', remoteId: 'f1', status: 'ready', name: 'attached file',
    mime: 'application/octet-stream', size: null, kind: 'file',
  })
  assert.equal(admitFiles([uploadedBefore('f1')], [file('a.png', MB)]).admitted.length, 1)
})
