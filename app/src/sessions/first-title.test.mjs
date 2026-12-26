// A first prompt of files names its session as soon as the send is answered
// (W5.2). The server says the title; the page keeps it for the rail and header.
import test from 'node:test'
import assert from 'node:assert/strict'
import { SEND, meta, onlySession, reply, startStore, state } from './store-harness.mjs'

const titleOf = (page, id) => page.state().sessions.find((item) => item.id === id)?.title

/** A session `s1` in the rail with `title`, its process starting. */
async function sessionTitled(t, title, answer) {
  const page = await startStore(t, {
    routes: { [SEND('s1')]: reply({ ok: true, state: state('s1', 'starting'), ...answer }) },
  })
  page.store.setState({ ...onlySession('starting'), sessions: [meta('s1', { title })] })
  return page
}

test('a session still called New session takes the title the send answers with', async (t) => {
  const page = await sessionTitled(t, 'New session', { title: 'name.png + 1 more' })
  assert.equal(await page.state().send('s1', 'x'), true)
  assert.equal(titleOf(page, 's1'), 'name.png + 1 more')
})

test('a session with a title of its own keeps it', async (t) => {
  const page = await sessionTitled(t, 'My own', { title: 'name.png' })
  await page.state().send('s1', 'x')
  assert.equal(titleOf(page, 's1'), 'My own')
})

test('an answer without a title changes nothing', async (t) => {
  const page = await sessionTitled(t, 'New session', {})
  await page.state().send('s1', 'x')
  assert.equal(titleOf(page, 's1'), 'New session')
})
