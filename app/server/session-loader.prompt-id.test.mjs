// A separate attachment-only line joins the prompt before it only when it is the
// same prompt: the same promptId, or none on both (old logs). A file-only prompt
// of its own stays one, also through the transcript model. No server, no CLI.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadTs } from '../tests/helpers/load-ts.mjs'
import { loadSession } from './session-loader.mjs'

const { buildModel } = /** @type {Record<string, any>} */ (
  await loadTs(new URL('../src/model.ts', import.meta.url))
)

const IMAGE = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } }
const user = (content, seconds, promptId) => ({
  type: 'user',
  timestamp: new Date(Date.parse('2026-11-20T10:00:00Z') + seconds * 1000).toISOString(),
  ...(promptId ? { promptId } : {}),
  message: { role: 'user', content },
})
const prompt = (text, seconds, promptId) => user([{ type: 'text', text }], seconds, promptId)
const files = (seconds, promptId) => user([IMAGE], seconds, promptId)

/** `userPrompts` of the loader, as the imported result reports it. */
const turns = (loaded) => loaded.events.find(({ event }) => event.type === 'result')?.event.num_turns

async function load(lines) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'skein-prompt-id-'))
  const filePath = path.join(root, 'session.jsonl')
  writeFileSync(filePath, `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`, 'utf8')
  const loaded = await loadSession(
    { id: 's', filePath, updatedAt: 1 },
    { cliVersion: 'test', contextWindowCacheFile: path.join(root, 'none.json') },
  )
  const users = loaded.events.map(({ event }) => event).filter((event) => event.type === 'user')
  const entries = buildModel(loaded.events.map(({ event }) => event)).entries.filter(
    (entry) => entry.kind === 'text' && entry.role === 'user',
  )
  return { users, entries, loaded }
}

test('another promptId: the image-only line is a prompt of its own', async () => {
  const { users, entries, loaded } = await load([prompt('first', 0, 'p1'), files(5, 'p2')])
  assert.equal(turns(loaded), 2)
  assert.deepEqual(users.map((event) => event.skein_attachments?.length ?? 0), [0, 1])
  assert.equal(entries.length, 2)
  assert.deepEqual(entries.map((entry) => [entry.text, entry.attachments?.length ?? 0]), [['first', 0], ['', 1]])
})

test('the same promptId: the image line belongs to its prompt', async () => {
  const { users, entries } = await load([prompt('first', 0, 'p1'), files(1, 'p1')])
  assert.equal(users.length, 1)
  assert.equal(users[0].skein_attachments.length, 1)
  assert.deepEqual(entries.map((entry) => [entry.text, entry.attachments.length]), [['first', 1]])
})

test('no promptId on either line: merged, as before', async () => {
  const { users, entries } = await load([prompt('first', 0), files(1)])
  assert.equal(users.length, 1)
  assert.equal(entries.length, 1)
})

test('one line with an id and one without are not the same prompt', async () => {
  const { users } = await load([prompt('first', 0, 'p1'), files(1)])
  assert.equal(users.length, 2)
})

test('two file-only prompts in a row stay two', async () => {
  const { users, entries, loaded } = await load([files(0, 'p1'), files(5, 'p2')])
  assert.equal(users.length, 2)
  assert.equal(entries.length, 2)
  assert.deepEqual(entries.map((entry) => entry.attachments.length), [1, 1])
  assert.equal(turns(loaded), 2)
})
