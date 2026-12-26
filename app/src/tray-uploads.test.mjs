// Files on their way from a tray to the server: what an answer, a refusal and a
// removal during the upload leave behind, and which files count to the limits.
import test from 'node:test'
import assert from 'node:assert/strict'
import { reply, settle, startStore } from './sessions/store-harness.mjs'

const LOOKUP = 'POST /api/sessions/attachments/lookup'
const DELETE = (id) => `DELETE /api/sessions/attachments/${id}`
const UPLOAD = '/api/sessions/attachments'

/**
 * The tray modules with a fake upload: every POST of a file waits until the
 * test answers it, and fails with an AbortError when its signal aborts. Object
 * URLs are counted, not made.
 */
async function start(t, routes = {}) {
  const page = await startStore(t, { routes, files: ['tray-uploads.ts', 'attachment-tray.ts'] })
  const [uploads, trays] = page.extra
  const sending = []
  const routed = globalThis.fetch
  globalThis.fetch = (url, init = {}) => {
    if (!(init.body instanceof Blob)) return routed(url, init)
    return new Promise((resolve, reject) => {
      const answer = (body, status = 200) => resolve(new Response(JSON.stringify(body), { status }))
      sending.push({ url, init, answer, fail: reject })
      init.signal.addEventListener('abort', () => reject(init.signal.reason))
    })
  }
  const made = []
  const revoked = []
  const { createObjectURL, revokeObjectURL } = URL
  URL.createObjectURL = (blob) => made.push(blob) && `blob:${made.length}`
  URL.revokeObjectURL = (url) => void revoked.push(url)
  t.after(() => Object.assign(URL, { createObjectURL, revokeObjectURL }))
  const tray = () => trays.trayOf(trays.useAttachmentTrays.getState(), 's1')
  return Object.assign(page, uploads, { trays, sending, made, revoked, tray })
}

const file = (name, type = 'text/plain', body = 'abc') => new File([body], name, { type, lastModified: 1 })
const described = (id, extra = {}) => ({ id, name: 'shot.png', mime: 'image/png', size: 3, kind: 'image', ...extra })
const brief = ({ status, name, remoteId, previewUrl, error }) => ({ status, name, remoteId, previewUrl, error })

test('an image uploads with a preview; the stored file replaces it', async (t) => {
  const page = await start(t)
  page.addToTray('s1', [file('shot.png', 'image/png')])
  assert.deepEqual(page.tray().items.map(brief), [
    { status: 'uploading', name: 'shot.png', remoteId: undefined, previewUrl: 'blob:1', error: undefined },
  ])
  const [{ url, init, answer }] = page.sending
  assert.deepEqual([url, init.method, init.headers], [UPLOAD, 'POST', {
    'Content-Type': 'image/png', 'X-Skein-Filename': 'shot.png',
  }])
  answer(described('f1', { name: 'stored.png' }))
  await settle()
  assert.deepEqual(page.tray().items.map(brief), [
    { status: 'ready', name: 'stored.png', remoteId: 'f1', previewUrl: undefined, error: undefined },
  ])
})

test('a refused upload marks the item with the reason and drops its preview', async (t) => {
  const page = await start(t)
  page.addToTray('s1', [file('shot.png', 'image/png')])
  page.sending[0].answer({ error: 'disk full' }, 507)
  await settle()
  assert.deepEqual(page.tray().items.map(brief), [
    { status: 'error', name: 'shot.png', remoteId: undefined, previewUrl: undefined, error: 'disk full' },
  ])
  assert.deepEqual(page.revoked, ['blob:1'])
})

test('an item taken out while it uploads ends the upload, and nothing else is asked', async (t) => {
  const page = await start(t)
  page.addToTray('s1', [file('shot.png', 'image/png')])
  const [{ localId }] = page.tray().items
  assert.equal(page.takeFromTray(localId), null)
  assert.equal(page.sending[0].init.signal.aborted, true)
  assert.deepEqual([page.tray().items, page.revoked], [[], ['blob:1']])
  await settle()
  assert.deepEqual([page.tray().items, page.sent()], [[], []])
  assert.equal(page.takeFromTray(localId), null, 'a second take finds nothing')
})

test('an item taken out after the server took the file deletes the server copy', async (t) => {
  const page = await start(t, {
    [LOOKUP]: reply({ attachments: [{ ...described('f1'), sessionId: null }] }),
    [DELETE('f1')]: reply({ ok: true }),
  })
  page.addToTray('s1', [file('notes.txt')])
  // The answer is on its way when the user takes the file out.
  page.sending[0].answer(described('f1', { kind: 'file' }))
  page.takeFromTray(page.tray().items[0].localId)
  await settle()
  assert.deepEqual(page.requests.splice(0), [{ name: LOOKUP, body: { ids: ['f1'] } }, { name: DELETE('f1') }])
  assert.deepEqual(page.tray().items, [])
})

test('emptying a tray ends its uploads and returns the ids the server has', async (t) => {
  const page = await start(t)
  page.addToTray('s1', [file('a.txt'), file('b.txt')])
  page.sending[0].answer(described('f1', { kind: 'file' }))
  await settle()
  page.trays.updateTray('s1', () => ({ error: 'old problem' }))
  assert.deepEqual(page.emptyTray('s1'), ['f1'])
  assert.equal(page.sending[1].init.signal.aborted, true)
  assert.deepEqual(page.tray(), { items: [], error: null })
})

/** `count` files in the tray, as sent with a message (`going`) or staying. */
function inTray(page, count, going) {
  const items = Array.from({ length: count }, (_, index) => ({
    localId: `l${index}`, dedupeKey: `f${index}.txt\u00003\u00001`, name: `f${index}.txt`, mime: 'text/plain',
    size: 3, kind: 'file', status: 'ready', remoteId: `r${index}`, ...(going ? { going: true } : {}),
  }))
  page.trays.useAttachmentTrays.setState({ trays: { s1: { items, error: null } } })
}

test('files already going with a message are left out of the limits', async (t) => {
  const page = await start(t)
  inTray(page, 8, true)
  page.addToTray('s1', [file('f0.txt'), file('new.txt')])
  assert.deepEqual([page.tray().items.length, page.tray().error, page.sending.length], [10, null, 2])
  assert.deepEqual(page.tray().items.slice(8).map(({ name, status }) => [name, status]), [
    ['f0.txt', 'uploading'], ['new.txt', 'uploading'],
  ])
})

test('files that stay count: a duplicate is skipped and a ninth file is refused', async (t) => {
  const page = await start(t)
  inTray(page, 7, false)
  page.addToTray('s1', [file('f0.txt'), file('new.txt'), file('more.txt')])
  assert.deepEqual([page.tray().items.length, page.tray().error, page.sending.length], [
    8, 'a message can carry at most 8 files', 1,
  ])
  assert.deepEqual(page.tray().items.filter((item) => item.status === 'uploading').map(({ name }) => name), ['new.txt'])
})

test('an upload that got no answer is marked failed only after the page had time to leave', async (t) => {
  const page = await start(t)
  page.addToTray('s1', [file('notes.txt')])
  t.mock.timers.enable({ apis: ['setTimeout'] })
  page.sending[0].fail(new TypeError('Failed to fetch'))
  await settle()
  t.mock.timers.tick(249)
  await settle()
  assert.equal(page.tray().items[0].status, 'uploading')
  t.mock.timers.tick(1)
  await settle()
  assert.deepEqual(page.tray().items.map(brief), [
    { status: 'error', name: 'notes.txt', remoteId: undefined, previewUrl: undefined, error: 'Failed to fetch' },
  ])
})
