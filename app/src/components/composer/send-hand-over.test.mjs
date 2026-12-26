// The send button's copy, the stop-all and hold copy, and handing a prompt over.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../../tests/helpers/load-ts.mjs'

const [copy, { handOver }] = await loadTs([
  new URL('./send-copy.ts', import.meta.url),
  new URL('./hand-over.ts', import.meta.url),
])

const idle = {
  status: 'active', stopping: false, requesting: false, sending: false, uploading: false,
  uploadFailed: false, dictating: false, hasContent: true, blockedBy: null,
}
const hint = (patch, enterSends = false) => copy.sendHint({ ...idle, ...patch }, 'Ctrl+Enter', enterSends)

test('the send hint names the key that sends and what Enter does', () => {
  assert.equal(hint({}), 'Send prompt (Ctrl+Enter) · Enter adds a line')
  assert.equal(hint({}, true), 'Send prompt (Enter) · Shift+Enter adds a line')
})

test('the send hint says a prompt queues while a turn runs and resumes an exited session', () => {
  assert.equal(hint({ status: 'working' }), 'Send — queues while the turn runs (Ctrl+Enter)')
  assert.equal(hint({ requesting: true }, true), 'Send — queues while the turn runs (Ctrl+Enter)')
  assert.equal(
    hint({ status: 'exited', requesting: true }),
    'Resume this session with the prompt (Ctrl+Enter)',
  )
})

test('stop all says how many queued and paused messages it drops', () => {
  const drop = 'Stop the running turn and drop any queued messages.'
  assert.equal(copy.stopAllDescription(0, 0), drop)
  assert.equal(copy.stopAllDescription(0, 2), drop)
  assert.equal(copy.stopAllDescription(1, 0), 'Stop the turn and drop 1 queued message. They will not run.')
  assert.equal(
    copy.stopAllDescription(3, 2),
    'Stop the turn and drop 3 queued messages (2 paused). They will not run.',
  )
  assert.equal(copy.stopAllHint(0, 1), undefined)
  assert.equal(copy.stopAllHint(2, 0), '2 queued')
  assert.equal(copy.stopAllHint(2, 1), '2 queued · 1 paused')
})

test('hold says how many prompts are already paused', () => {
  assert.equal(
    copy.holdDescription(0),
    'Hold this prompt at the paused bottom; it is not sent until you resume it.',
  )
  assert.equal(
    copy.holdDescription(2),
    'Hold this prompt at the paused bottom (2 already paused); it is not sent until resumed.',
  )
})

/** A hand-over whose every step is written to `log`. */
function handOverWith(accepted) {
  const log = []
  const tray = {
    readyIds: ['f1', 'f2'],
    attachmentError: 'one failed',
    setGoing: (ids, going) => log.push(`going ${ids} ${going}`),
    removeSent: (ids, error) => log.push(`tray removes ${ids} (${error})`),
  }
  const options = {
    text: 'hello',
    tray,
    removeSent: (sent) => log.push(`field removes ${sent}`),
    setSending: (sending) => log.push(`sending ${sending}`),
  }
  const accept = async (text, ids) => {
    log.push(`deliver ${text} ${ids}`)
    return accepted
  }
  return { log, result: handOver(options, accept) }
}

test('an accepted prompt leaves the field and the tray after delivery', async () => {
  const { log, result } = handOverWith(true)
  assert.equal(await result, true)
  assert.deepEqual(log, [
    'sending true',
    'going f1,f2 true',
    'deliver hello f1,f2',
    'going f1,f2 false',
    'sending false',
    'field removes hello',
    'tray removes f1,f2 (one failed)',
  ])
})

test('a refused prompt keeps its text and its files', async () => {
  const { log, result } = handOverWith(false)
  assert.equal(await result, false)
  assert.deepEqual(log, [
    'sending true',
    'going f1,f2 true',
    'deliver hello f1,f2',
    'going f1,f2 false',
    'sending false',
  ])
})
