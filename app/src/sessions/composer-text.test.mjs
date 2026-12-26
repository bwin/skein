// The composer's unsent text per scope: stored shortly after the last change,
// at once when asked, on `pagehide`, and carried over when a draft becomes a
// session. Time is mocked; nothing sleeps.
import test from 'node:test'
import assert from 'node:assert/strict'
import { startStore } from './store-harness.mjs'

const KEY = (scope) => `skein.draft.v1.${scope}`

/** The store with its `pagehide` handler kept, and the text module of the same page. */
async function texts(t, stored = {}) {
  const page = await startStore(t, { stored, keepHandlers: true, files: ['sessions/composer-text.ts'] })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  page.storageLog.length = 0
  return Object.assign(page, page.extra[0], {
    /** Storage writes and removals since the last call. */
    writes: () => page.storageLog.splice(0).filter((entry) => !entry.startsWith('get ')),
    wait: (ms) => t.mock.timers.tick(ms),
  })
}

test('a change is stored 300 ms after the last change, once; a change at once is stored at once', async (t) => {
  const page = await texts(t)
  page.setText('s1', 'h')
  page.wait(200)
  page.setText('s1', 'hi')
  page.wait(299)
  assert.deepEqual(page.writes(), [])
  page.wait(1)
  assert.deepEqual(page.writes(), [`set ${KEY('s1')}`])
  assert.equal(page.stored()[KEY('s1')], 'hi')
  page.wait(10_000)
  assert.deepEqual(page.writes(), [])

  page.setText('s1', 'hi!', true)
  assert.deepEqual([page.writes(), page.stored()[KEY('s1')]], [[`set ${KEY('s1')}`], 'hi!'])
  page.setText('s1', '', true)
  assert.deepEqual([page.writes(), page.stored()[KEY('s1')]], [[`remove ${KEY('s1')}`], undefined])
  page.wait(10_000)
  assert.deepEqual(page.writes(), [])
})

test('a text that is what storage has is not written again', async (t) => {
  const page = await texts(t, { [KEY('s1')]: 'kept' })
  page.setText('s1', 'kept')
  page.wait(300)
  assert.deepEqual(page.writes(), [])
})

test('pagehide stores every text still waiting for its delay, and only those', async (t) => {
  const page = await texts(t)
  page.setText('done', 'saved before', true)
  page.setText('s1', 'one')
  page.setText('s2', 'two')
  page.writes()
  page.fire('pagehide')
  assert.deepEqual(page.writes(), [`set ${KEY('s1')}`, `set ${KEY('s2')}`])
  assert.deepEqual(page.stored(), { [KEY('done')]: 'saved before', [KEY('s1')]: 'one', [KEY('s2')]: 'two' })
  page.wait(10_000)
  assert.deepEqual(page.writes(), [], 'the delays were cleared')
})

test('openText keeps the page own text unless another tab has changed the stored one', async (t) => {
  const page = await texts(t, { [KEY('s1')]: 'stored' })
  const first = page.openText('s1')
  assert.deepEqual([first.text, first.saved], ['stored', 'stored'])
  assert.equal(page.openText('s1'), first)

  page.setText('s1', 'typing')
  globalThis.window.localStorage.setItem(KEY('s1'), 'other tab')
  assert.deepEqual([page.openText('s1').text, page.openText('s1').id], ['typing', first.id], 'typing waits to be stored')
  page.wait(300)
  globalThis.window.localStorage.setItem(KEY('s1'), 'other tab')
  const again = page.openText('s1')
  assert.deepEqual([again.text, again.saved], ['other tab', 'other tab'])
  assert.notEqual(again.id, first.id)
})

test('moveText carries the prompt and its id to the session, stores it there and empties the draft', async (t) => {
  const page = await texts(t)
  page.setText('__new__', 'first prompt', true)
  const { id } = page.textOf('__new__')
  page.writes()
  page.moveText('__new__', 'n1')
  assert.equal(page.textOf('__new__'), undefined)
  assert.deepEqual([page.textOf('n1').id, page.textOf('n1').text], [id, 'first prompt'])
  assert.equal(page.scopeOfText(id), 'n1')
  assert.deepEqual(page.writes(), [`remove ${KEY('__new__')}`, `set ${KEY('n1')}`])
  assert.deepEqual(page.stored(), { [KEY('n1')]: 'first prompt' })
})

test('moveText of a draft this page has not opened takes the stored text', async (t) => {
  const page = await texts(t, { [KEY('__new__')]: 'before the reload' })
  page.moveText('__new__', 'n1')
  assert.deepEqual(page.stored(), { [KEY('n1')]: 'before the reload' })
  assert.equal(page.textOf('n1').text, 'before the reload')
})
