// The stored record of an unsent prompt: what is kept, what is dropped when it
// cannot be read, and that a draft stores only what the user touched.
import test from 'node:test'
import assert from 'node:assert/strict'
import { CWD, SEND, reply, startStore, state } from './store-harness.mjs'

const KEY = (scope) => `skein.unsent.v1.${scope}`
const DRAFT = KEY('__new__')
const FILE = { id: 'f1', name: 'a.txt', mime: 'text/plain', size: 3, kind: 'file' }

async function start(t, options = {}) {
  const page = await startStore(t, {
    ...options,
    files: ['sessions/unsent-record.ts', 'attachment-tray.ts', 'storage.ts'],
  })
  const [record, trays, storage] = page.extra
  return Object.assign(page, {
    ...record,
    ...trays,
    storage,
    kept: (key) => (page.stored()[key] === undefined ? null : JSON.parse(page.stored()[key])),
  })
}

test('a record is read back as it was written, and an empty one leaves no key', async (t) => {
  const page = await start(t)
  const record = {
    files: [FILE, { name: 'b.png', mime: 'image/png', size: null, kind: 'image', error: 'cut' }],
    start: { cwd: '', model: 'haiku', effort: '', permissionMode: 'bypassPermissions' },
    pendingSessionId: 'n1',
  }
  page.patchUnsent('s1', record)
  assert.deepEqual(page.readUnsent('s1'), record)
  page.patchUnsent('s1', { files: [] })
  assert.deepEqual(page.kept(KEY('s1')), { start: record.start, pendingSessionId: 'n1' })
  page.patchUnsent('s1', { start: undefined, pendingSessionId: undefined })
  assert.equal(page.kept(KEY('s1')), null)
  page.patchUnsent('', record)
  assert.deepEqual(page.stored(), {})
})

test('broken and unknown content is left out, the rest is kept', async (t) => {
  const page = await start(t, {
    stored: {
      [KEY('text')]: '{oops',
      [KEY('list')]: '[1]',
      [KEY('null')]: 'null',
      [KEY('odd')]: JSON.stringify({
        files: [null, 'x', { id: 'no name' }, { ...FILE, kind: 'movie', size: 'big', later: 1 }, FILE],
        start: { cwd: 5, model: 'opus', effort: 'huge', permissionMode: 'root', colour: 'red' },
        pendingSessionId: 7,
        future: true,
      }),
      [KEY('files')]: JSON.stringify({ files: 'none', start: 'none' }),
    },
  })
  for (const scope of ['text', 'list', 'null', 'files', 'absent']) {
    assert.deepEqual(page.readUnsent(scope), {}, scope)
  }
  assert.deepEqual(page.readUnsent('odd'), {
    files: [{ ...FILE, size: null }, FILE],
    start: { model: 'opus' },
  })
})

test('a draft stores the touched fields only; the others follow the settings', async (t) => {
  const page = await start(t, { stored: { 'skein.lastCwd': 'D:\\last' } })
  page.state().openDraft()
  assert.equal(page.kept(DRAFT), null, 'opening stores nothing')
  page.state().updateDraft({ effort: 'high' })
  assert.deepEqual(page.kept(DRAFT), { start: { effort: 'high' } })
  page.state().updateSettings({ ...page.state().settings, defaultModel: 'opus', defaultEffort: 'low' })
  page.store.setState({ lastCwd: 'D:\\newer' })
  const { key: _key, ...draft } = page.state().draft
  assert.deepEqual(draft, {
    cwd: 'D:\\newer', permissionMode: 'acceptEdits', model: 'opus', effort: 'high', touched: ['effort'],
  })
  assert.deepEqual(page.kept(DRAFT), { start: { effort: 'high' } })
})

test('a stored draft opens as it was, with an emptied folder and bypass', async (t) => {
  const start_ = { cwd: '', permissionMode: 'bypassPermissions' }
  const page = await start(t, {
    stored: { 'skein.lastCwd': 'D:\\last', [DRAFT]: JSON.stringify({ start: start_, pendingSessionId: 'n1' }) },
  })
  page.state().openDraft()
  const { draft } = page.state()
  assert.deepEqual([draft.cwd, draft.permissionMode, draft.pendingSessionId], ['', 'bypassPermissions', 'n1'])
  page.store.setState({ lastCwd: 'D:\\later' })
  assert.equal(page.state().draft.cwd, '')
})

test('the choices for the next start are stored until a process runs', async (t) => {
  const page = await start(t, { routes: { 'GET /api/sessions/s1': reply({ events: [] }) } })
  page.state().setStartSettings('s1', { model: 'haiku', permissionMode: 'bypassPermissions' })
  const chosen = { model: 'haiku', permissionMode: 'bypassPermissions' }
  assert.deepEqual(page.kept(KEY('s1')), { start: chosen })
  page.store.setState({ startSettings: {} })
  assert.equal(page.kept(KEY('s1')), null)

  page.patchUnsent('s1', { start: { ...chosen, cwd: CWD } })
  await page.state().selectSession('s1')
  assert.deepEqual(page.state().startSettings, { s1: chosen })
  page.store.setState({ states: { s1: state('s1', 'active') } })
  assert.equal(page.kept(KEY('s1')), null, 'the process has taken them over')
  assert.deepEqual(page.state().startSettings, { s1: chosen }, 'until it has reported them')
})

test('a tray is stored at once; an unfinished upload comes back as a failed item', async (t) => {
  const page = await start(t)
  const item = { localId: 'l1', dedupeKey: 'd', name: 'a.txt', mime: 'text/plain', size: 3, kind: 'file' }
  page.updateTray('s1', () => ({
    items: [{ ...item, status: 'ready', remoteId: 'f1' }, { ...item, localId: 'l2', status: 'uploading' }],
  }))
  const { id: _id, ...cut } = FILE
  assert.deepEqual(page.kept(KEY('s1')), { files: [FILE, cut] })

  const again = await start(t, { stored: page.stored() })
  again.loadTray('s1')
  const items = again.useAttachmentTrays.getState().trays.s1.items
  assert.deepEqual(items.map(({ name, status, remoteId }) => [name, status, remoteId]), [
    ['a.txt', 'ready', 'f1'], ['a.txt', 'error', undefined],
  ])
  assert.match(items[1].error, /interrupted by the reload/)
  again.loadTray('s1')
  assert.equal(again.useAttachmentTrays.getState().trays.s1.items, items, 'it is read once')
  again.storage.removeItem(KEY('s1'))
  again.loadTray('s1')
  assert.deepEqual(again.useAttachmentTrays.getState().trays.s1.items, [], 'another tab has sent it')
})

test('without storage the page goes on with what it has in memory', async (t) => {
  const page = await start(t, { routes: { 'GET /api/sessions/s1': reply({ events: [] }) } })
  page.storage.setStorageBackend({
    length: 0, key: () => null, getItem: () => null, removeItem() {}, setItem() { throw new Error('full') },
  })
  page.state().openDraft()
  page.state().updateDraft({ cwd: CWD, effort: 'high' })
  page.updateTray('__new__', () => ({ items: [{ localId: 'l', remoteId: 'f1', status: 'ready', name: 'a' }] }))
  await page.state().selectSession('s1')
  page.state().openDraft()
  page.loadTray('__new__')
  assert.deepEqual([page.state().draft.cwd, page.state().draft.effort], [CWD, 'high'])
  assert.equal(page.useAttachmentTrays.getState().trays.__new__.items.length, 1)
  assert.equal(page.state().error, null)
  assert.equal(page.sent().includes(SEND('s1')), false)
})
