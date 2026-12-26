// A stored project approval answers the gate only for the file version and the
// servers it was given for. Anything else, a broken record included, asks again.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CONSENT, SEND, inspection, onlySession, reply, settle, startStore, state,
} from './store-harness.mjs'

const KEY = 'skein.mcpConsent.v1'

/**
 * `s1` on disk with this stored approval text; the project is inspected once
 * per send, each time with the next of `inspections`.
 */
async function approvedBefore(t, stored, inspections) {
  const page = await startStore(t, {
    stored: { [KEY]: stored },
    routes: {
      [CONSENT]: inspections.map((info) => reply(info)),
      [SEND('s1')]: reply({ state: state('s1', 'starting') }),
    },
  })
  page.store.setState(onlySession())
  return page
}

/** A send that the stored approval answers: posted at once with it. */
async function reused(page, selection) {
  assert.equal(await page.state().send('s1', 'first'), true)
  assert.equal(page.state().mcpConsent, null)
  assert.deepEqual(page.requests.splice(0), [
    { name: CONSENT },
    { name: SEND('s1'), body: { text: 'first', mcpConsent: selection } },
  ])
  page.store.setState({ states: {} })
}

/** The next send opens the sheet for `hash` and posts nothing; cancel it. */
async function asksAgain(page, hash) {
  const sending = page.state().send('s1', 'second')
  await settle()
  assert.deepEqual(page.sent(), [CONSENT])
  assert.equal(page.state().mcpConsent.info.hash, hash)
  page.state().resolveMcpConsent({ cancel: true })
  assert.equal(await sending, false)
  assert.deepEqual(page.sent(), [])
}

test('a stored approval is not reused once the file hash changed', async (t) => {
  const page = await approvedBefore(t, JSON.stringify({ key: { hash: 'h1', servers: ['files'] } }), [
    inspection('h1'),
    inspection('h2'),
  ])
  await reused(page, { hash: 'h1', servers: ['files'] })
  await asksAgain(page, 'h2')
})

test('a stored approval is not reused when one of its servers is gone', async (t) => {
  const page = await approvedBefore(
    t,
    JSON.stringify({ key: { hash: 'h1', servers: ['files', 'notes'] } }),
    [inspection('h1', ['files', 'notes']), inspection('h1', ['files'])],
  )
  await reused(page, { hash: 'h1', servers: ['files', 'notes'] })
  await asksAgain(page, 'h1')
})

const BROKEN = [
  ['text that is not JSON', '{"key": {"hash": "h1", "servers": ["files"]'],
  ['a list instead of a record', JSON.stringify([{ hash: 'h1', servers: ['files'] }])],
  ['an entry that is not a record', JSON.stringify({ key: 'h1' })],
  ['an entry with a number as hash', JSON.stringify({ key: { hash: 1, servers: ['files'] } })],
  ['an entry with an empty hash', JSON.stringify({ key: { hash: '', servers: ['files'] } })],
  ['an entry whose servers are no list', JSON.stringify({ key: { hash: 'h1', servers: 'files' } })],
  ['an entry with no servers', JSON.stringify({ key: { hash: 'h1', servers: [] } })],
]

test('a broken stored record opens the sheet; the approval given replaces it', async (t) => {
  for (const [label, stored] of BROKEN) {
    const page = await approvedBefore(t, stored, [inspection('h1')])
    const sending = page.state().send('s1', 'hello')
    await settle()
    assert.deepEqual(page.sent(), [CONSENT], label)
    assert.equal(page.state().mcpConsent.info.hash, 'h1', label)
    page.state().resolveMcpConsent({ servers: ['files'] })
    assert.equal(await sending, true, label)
    assert.deepEqual(page.requests.at(-1).body, { text: 'hello', mcpConsent: { hash: 'h1', servers: ['files'] } }, label)
    assert.equal(page.stored()[KEY], '{"key":{"hash":"h1","servers":["files"]}}', label)
  }
})
