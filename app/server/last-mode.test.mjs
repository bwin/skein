// Reading a transcript backwards for the mode of its last prompt: what lies on
// the border of two chunks, and how a file that cannot be read is answered.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { MODE_CHUNK, lastModeIn, lastPromptMode } from './last-mode.mjs'
import { tempRoot } from './temp-root.mjs'

const ROOT = tempRoot('skein-last-mode-')
const FILE = path.join(ROOT, 'transcript.jsonl')

const prompt = (/** @type {string} */ permissionMode, extra = {}) =>
  JSON.stringify({ type: 'user', permissionMode, ...extra })

/** Write `lines` and read their mode. */
function modeOf(/** @type {string[]} */ lines) {
  const bytes = Buffer.from(lines.join('\n'))
  fs.writeFileSync(FILE, bytes)
  return lastPromptMode(FILE, bytes.length)
}

test('a prompt on the border of two chunks is read whole, wherever the border cuts it', async () => {
  // No mode Claude Code has: its characters show a decoding of half a character.
  const mode = 'défäult-€-\u{1F512}'
  const line = prompt(mode)
  const length = Buffer.byteLength(line)
  // From a border before the line to one after the newline that ends it.
  for (let cut = 0; cut <= length + 1; cut += 1) {
    const after = MODE_CHUNK - (length - cut) - 1
    const found = await modeOf([prompt('bypassPermissions'), line, 'x'.repeat(after)])
    assert.equal(found, mode, `cut after ${cut} of ${length} bytes`)
  }
})

test('only the last main-thread prompt with a mode counts; the last line may be unfinished', async () => {
  const lines = [
    prompt('bypassPermissions'),
    prompt('default'),
    prompt('plan', { isSidechain: true }),
    JSON.stringify({ type: 'user', message: { content: 'says "permissionMode":"plan"' } }),
    JSON.stringify({ type: 'assistant', permissionMode: 'plan' }),
    '',
    '{"type":"user","permissionMode":"pl',
  ]
  assert.equal(await modeOf(lines), 'default')
  assert.equal(lastModeIn(lines), 'default')
  // The first line of the file counts like any other.
  assert.equal(await modeOf([prompt('default'), 'x'.repeat(3 * MODE_CHUNK)]), 'default')
})

test('no mode, an empty file, a missing or a shortened one give none', async () => {
  assert.equal(await modeOf(['{"type":"user"}', 'x'.repeat(3 * MODE_CHUNK), '']), null)
  assert.equal(await modeOf(['']), null)
  assert.equal(await lastPromptMode(path.join(ROOT, 'missing'), 10), null)
  fs.writeFileSync(FILE, prompt('default'))
  assert.equal(await lastPromptMode(FILE, MODE_CHUNK), null)
})
