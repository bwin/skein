// What the session list records of a transcript's model and effort (W2.26):
// the last answer, not the first. Fixture transcripts only.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { SessionIndex, lastAnswer } from './session-index.mjs'

const ID = 'a0b1c2d3-0000-4000-8000-0000000000cc'

const user = (text) => ({ type: 'user', message: { role: 'user', content: text } })
const answer = (model, effort, extra = {}) => ({
  type: 'assistant',
  ...(effort === undefined ? {} : { effort }),
  message: { role: 'assistant', model, content: [{ type: 'text', text: 'ok' }] },
  ...extra,
})
const lines = (entries) => entries.map((entry) => JSON.stringify(entry))

test('the last answer wins for model and effort', () => {
  const found = lastAnswer(lines([
    user('one'), answer('claude-a', 'low'), user('two'), answer('claude-b', 'xhigh'),
  ]))
  assert.deepEqual(found, { model: 'claude-b', effort: 'xhigh' })
})

test('an entry without a usable value is skipped for that value', () => {
  const found = lastAnswer(lines([
    answer('claude-a', 'high'),
    // Synthetic and error entries: no effort, placeholder model.
    answer('<synthetic>', undefined),
    answer('claude-b', 'ultra'),
    answer(undefined, 'medium'),
  ]))
  assert.deepEqual(found, { model: 'claude-b', effort: 'medium' })
})

test('subagent answers, other entries and broken lines are not the session\'s', () => {
  const found = lastAnswer([
    ...lines([answer('claude-a', 'low'), answer('claude-sub', 'max', { isSidechain: true }), user('x')]),
    '{ not json',
    '',
  ])
  assert.deepEqual(found, { model: 'claude-a', effort: 'low' })
})

test('no answer at all records nothing', () => {
  assert.deepEqual(lastAnswer(lines([user('hello')])), { model: undefined, effort: undefined })
  assert.deepEqual(lastAnswer([]), { model: undefined, effort: undefined })
  assert.deepEqual(
    lastAnswer(lines([answer('x'.repeat(201), 'HIGH'), answer(7, null)])),
    { model: undefined, effort: undefined },
  )
})

function indexOf(t, entries) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skein-index-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const project = path.join(root, 'projects', 'p')
  fs.mkdirSync(project, { recursive: true })
  fs.writeFileSync(path.join(project, `${ID}.jsonl`), entries.map((e) => (typeof e === 'string' ? e : JSON.stringify(e))).join('\n') + '\n')
  return new SessionIndex({ projectsDir: path.join(root, 'projects'), defaultCwd: root })
}

test('the list entry carries the model and effort of the last answer', async (t) => {
  const index = indexOf(t, [
    { ...user('hello'), cwd: os.tmpdir(), timestamp: '2026-12-18T09:00:00.000Z' },
    answer('claude-first', 'low'),
    user('again'),
    answer('claude-last', 'max'),
  ])
  const meta = await index.get(ID)
  assert.equal(meta.model, 'claude-last')
  assert.equal(meta.effort, 'max')
})

test('a transcript longer than the tail window reads the last answer from the tail', async (t) => {
  const filler = answer('claude-mid', 'low', { padding: 'x'.repeat(2000) })
  const entries = [
    { ...user('hello'), cwd: os.tmpdir() },
    answer('claude-first', 'low'),
    ...Array.from({ length: 400 }, () => filler),
    answer('claude-last', 'high'),
  ]
  const meta = await indexOf(t, entries).get(ID)
  assert.equal(meta.model, 'claude-last')
  assert.equal(meta.effort, 'high')
})

test('a session with no answer lists no model and no effort', async (t) => {
  const meta = await indexOf(t, [{ ...user('hello'), cwd: os.tmpdir() }]).get(ID)
  assert.equal(meta.model, null)
  assert.equal(meta.effort, null)
})

const prompt = (text, permissionMode, extra = {}) => ({ ...user(text), permissionMode, ...extra })

test('the list entry carries the permission mode of the last prompt that has one', async (t) => {
  const meta = await indexOf(t, [
    prompt('hello', 'bypassPermissions'),
    answer('claude-a'),
    prompt('again', 'default'),
    answer('claude-a'),
    // None of these is a typed prompt of the session.
    user([{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }]),
    { ...user('<command-name>/clear</command-name>'), isMeta: true },
    prompt('for the subagent', 'bypassPermissions', { isSidechain: true }),
    '{ not json',
  ]).get(ID)
  assert.equal(meta.permissionMode, 'default')
})

/** Answers of more than 800 KB, as one long turn writes them. */
const longTurn = () => Array.from({ length: 400 }, () => answer('claude-a', 'low', { padding: 'x'.repeat(2000) }))

test('the last prompt gives the mode however much its turn wrote after it', async (t) => {
  const meta = await indexOf(t, [
    prompt('hello', 'bypassPermissions'), ...longTurn(), prompt('again', 'default'), ...longTurn(),
  ]).get(ID)
  assert.equal(meta.permissionMode, 'default')
})

test('a last prompt with a large image gives the mode too', async (t) => {
  const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'A'.repeat(5_000_000) } }
  const meta = await indexOf(t, [
    prompt('hello', 'bypassPermissions'),
    prompt([{ type: 'text', text: 'look' }, image], 'default'),
    answer('claude-a'),
  ]).get(ID)
  assert.equal(meta.permissionMode, 'default')
})

test('a transcript with no mode lists none', async (t) => {
  assert.equal((await indexOf(t, [user('hello'), answer('claude-a')]).get(ID)).permissionMode, null)
  assert.equal((await indexOf(t, [user('hello'), ...longTurn()]).get(ID)).permissionMode, null)
})
