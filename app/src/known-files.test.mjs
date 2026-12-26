// What the page asks the server about its files, and what it makes of the answer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { reply, settle, startStore } from './sessions/store-harness.mjs'

const LOOKUP = 'POST /api/sessions/attachments/lookup'
const DELETE = (id) => `DELETE /api/sessions/attachments/${id}`
const file = (id, extra = {}) => ({ id, name: `${id}.txt`, mime: 'text/plain', size: 4, kind: 'file', ...extra })

async function start(t, routes) {
  const page = await startStore(t, { routes, files: ['known-files.ts', 'attachments.ts'] })
  const [known, attachments] = page.extra
  return Object.assign(page, { ...attachments, files: () => known.useKnownFiles.getState() })
}

test('one request for all that is asked together; an id left out is missing', async (t) => {
  const page = await start(t, {
    [LOOKUP]: reply({ attachments: [file('a', { sessionId: null }), file('b', { sessionId: 's1', kind: 'image' })] }),
  })
  assert.deepEqual(page.displayAttachments(['a']), [
    { id: 'a', fileId: 'a', kind: 'document', mime: 'application/octet-stream', name: 'attached file', size: null },
  ])
  page.files().lookUp(['a', 'b'])
  page.files().lookUp(['b', 'c'])
  await settle()
  assert.deepEqual(page.requests.splice(0), [{ name: LOOKUP, body: { ids: ['a', 'b', 'c'] } }])
  assert.deepEqual(page.files().files, { a: file('a'), b: file('b', { kind: 'image' }) })
  assert.deepEqual(page.files().missing, { c: true })
  assert.deepEqual(page.displayAttachments(['b', 'a']).map(({ name, kind }) => [name, kind]), [
    ['b.txt', 'image'], ['a.txt', 'document'],
  ])
  page.files().lookUp(['a', 'c'])
  await settle()
  assert.deepEqual(page.requests, [], 'nothing is asked twice')
})

test('no answer calls nothing missing; the lookup runs again when the connection is back', async (t) => {
  const page = await start(t, {
    [LOOKUP]: [reply({ error: 'down' }, 503), reply({ attachments: 'odd' }), reply({ attachments: [file('a')] })],
  })
  page.files().lookUp(['a', 'b'])
  await settle()
  assert.deepEqual([page.files().files, page.files().missing], [{}, {}])
  for (const _ of [1, 2]) {
    page.store.setState({ connection: 'unsupported' })
    page.store.setState({ connection: 'open' })
    await settle()
  }
  assert.equal(page.requests.length, 3)
  assert.deepEqual(page.files().files, { a: file('a') })
  assert.deepEqual(page.files().missing, { b: true })
})

test('a file can go missing later, and is asked for again on purpose', async (t) => {
  const page = await start(t, { [LOOKUP]: [reply({ attachments: [file('a')] }), reply({ attachments: [] })] })
  page.files().lookUp(['a'])
  await settle()
  page.files().lookUp(['a'], true)
  await settle()
  assert.deepEqual([page.files().files, page.files().missing], [{}, { a: true }])
})

test('a file a message has taken is not deleted, and a failing delete is silent', async (t) => {
  const page = await start(t, {
    [LOOKUP]: reply({ attachments: [file('a', { sessionId: null }), file('b', { sessionId: 's1' })] }),
    [DELETE('a')]: reply({ error: 'locked' }, 500),
  })
  await page.files().remove(['a', 'b', 'gone'])
  assert.deepEqual(page.sent(), [LOOKUP, DELETE('a')])
  assert.equal(page.state().error, null)
})

test('a lookup with no answer runs again after five seconds, not earlier', async (t) => {
  const page = await start(t, { [LOOKUP]: [reply({ error: 'down' }, 503), reply({ attachments: [file('a')] })] })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  page.files().lookUp(['a'])
  await settle()
  assert.equal(page.requests.length, 1)
  t.mock.timers.tick(4_999)
  await settle()
  assert.equal(page.requests.length, 1, 'not before the pause is over')
  t.mock.timers.tick(1)
  await settle()
  assert.equal(page.requests.length, 2)
  assert.deepEqual(page.files().files, { a: file('a') })
})

test('more ids than one request takes are asked in a second request', async (t) => {
  const page = await start(t, { [LOOKUP]: reply({ attachments: [] }) })
  const ids = Array.from({ length: 1_001 }, (_, index) => `f${index}`)
  page.files().lookUp(ids)
  await settle()
  assert.deepEqual(page.requests.map(({ body }) => body.ids), [ids.slice(0, 1_000), ['f1000']])
  assert.equal(Object.keys(page.files().missing).length, 1_001)
})

test('an image loads as its bytes; a refused or failed request gives null', async (t) => {
  const IMAGE = (id) => `GET /api/sessions/attachments/${id}/image`
  const page = await start(t, {
    [IMAGE('a')]: reply({}),
    [IMAGE('gone')]: reply({ error: 'not found' }, 404),
    [IMAGE('down')]: () => {
      throw new Error('offline')
    },
  })
  const routed = globalThis.fetch
  globalThis.fetch = async (url, init) => Object.assign(await routed(url, init), { blob: async () => `bytes of ${url}` })
  const { loadImage } = page.files()
  assert.equal(await loadImage('a'), 'bytes of /api/sessions/attachments/a/image')
  assert.equal(await loadImage('gone'), null)
  assert.equal(await loadImage('down'), null)
  assert.deepEqual(page.sent(), [IMAGE('a'), IMAGE('gone'), IMAGE('down')])
})
