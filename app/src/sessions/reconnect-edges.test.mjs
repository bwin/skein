// The edges of a reconnect: a probe answered by a page that is not the API, a
// read of what was missed that is refused or overtaken, a failed settings
// read, and the file lookups that waited for the server.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loaded, meta, reply, settle, startStore } from './store-harness.mjs'

const LIST = 'GET /api/sessions'
const SESSION = 'GET /api/sessions/s1'
const LOOKUP = 'POST /api/sessions/attachments/lookup'

test('a probe answered with HTML instead of JSON closes the stream, and its retry opens none', async (t) => {
  const page = await startStore(t, {
    routes: { [LIST]: reply('<!doctype html><title>other</title>', 200, 'text/html') },
  })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  page.state().connect()
  page.sources[0].onerror()
  await settle()
  assert.deepEqual([page.state().connection, page.sources[0].closed], ['unsupported', true])
  page.sent()
  t.mock.timers.tick(3000)
  await settle()
  assert.deepEqual([page.sent(), page.sources.length, page.state().connection], [[LIST], 1, 'unsupported'])
})

/**
 * s1 is shown with its transcript loaded, and the stream opens: s1 is read
 * again. Each read of s1 waits in `reads` until the test answers it.
 */
async function reopened(t) {
  const reads = []
  const page = await startStore(t, {
    routes: {
      [LIST]: reply({ sessions: [meta('s1')] }),
      [SESSION]: () => new Promise((answer) => reads.push(answer)),
    },
  })
  page.store.setState({ selectedId: 's1', loaded: { s1: loaded() } })
  page.state().connect()
  page.sources[0].onopen()
  await settle()
  return Object.assign(page, { reads, title: () => page.state().sessions[0].title })
}

const titled = (title) => reply({ session: meta('s1', { title }), events: [], importedCount: 0 })

test('a refused read of what was missed shows its error, and the next open reads again', async (t) => {
  const page = await reopened(t)
  assert.equal(page.reads.length, 1)
  page.reads[0](reply({ error: 'session file is locked' }, 409))
  await settle()
  assert.equal(page.state().error, 'session file is locked')

  page.sources[0].onopen()
  await settle()
  assert.equal(page.reads.length, 2)
  page.reads[1](titled('read again'))
  await settle()
  assert.deepEqual([page.title(), page.state().error], ['read again', null])
})

test('an older read of what was missed is not used once a newer one has started', async (t) => {
  for (const [name, older] of [
    ['an answer', titled('older')],
    ['a refusal', reply({ error: 'older refused' }, 409)],
  ]) {
    await t.test(name, async (t) => {
      const page = await reopened(t)
      page.state().clearSelection()
      await page.state().selectSession('s1')
      await settle()
      assert.equal(page.reads.length, 2)
      page.reads[0](older)
      await settle()
      assert.deepEqual([page.title(), page.state().error], ['Session s1', null])
      page.reads[1](titled('newer'))
      await settle()
      assert.deepEqual([page.title(), page.state().error], ['newer', null])
    })
  }
})

test('a failed settings read answers null and keeps its error; nothing is applied', async (t) => {
  const page = await startStore(t, {
    routes: { 'GET /api/sessions/s1/settings': [reply({ error: 'no process' }, 409), reply({})] },
  })
  for (const error of ['no process', 'Settings response is missing applied state.']) {
    assert.equal(await page.state().getSessionSettings('s1'), null)
    assert.deepEqual(page.state().sessionSettings.s1, {
      applied: null, loading: false, saving: false, loaded: false, error,
    })
  }
})

test('a file lookup without an answer is asked again when the stream opens again, not on other changes', async (t) => {
  const file = { id: 'f1', name: 'a.txt', mime: 'text/plain', size: 3, kind: 'file', sessionId: null }
  const page = await startStore(t, {
    routes: {
      [LIST]: reply({ sessions: [] }),
      [LOOKUP]: [reply({ error: 'busy' }, 503), reply({ attachments: [file] })],
    },
    files: ['known-files.ts'],
  })
  const [{ useKnownFiles }] = page.extra
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const lookups = () => page.sent().filter((name) => name === LOOKUP).length
  page.state().connect()
  page.sources[0].onopen()
  await settle()
  useKnownFiles.getState().lookUp(['f1'])
  await settle()
  assert.equal(lookups(), 1)
  page.state().setFilter('x')
  await settle()
  assert.equal(lookups(), 0, 'a change while open asks nothing')

  // The browser loses the stream and opens it again, before the retry timer.
  page.sources[0].onerror()
  await settle()
  assert.equal(page.state().connection, 'connecting')
  page.sources[0].onopen()
  await settle()
  assert.equal(lookups(), 1)
  assert.equal(useKnownFiles.getState().files.f1.name, 'a.txt')
})
