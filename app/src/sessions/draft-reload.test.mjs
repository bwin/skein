// A draft whose first prompt was refused, then the page reloaded: the retry
// goes to the session that prompt created while the server still lists it, and
// never to one that is gone.
import test from 'node:test'
import assert from 'node:assert/strict'
import { CONSENT, CWD, NO_SERVERS, SEND, meta, reply, startStore, state } from './store-harness.mjs'

const LIST = 'GET /api/sessions'
const CREATE = 'POST /api/sessions'
const STORED_DRAFT = 'skein.unsent.v1.__new__'

/** A page whose first send was refused after the create, reloaded with its storage. */
async function reloaded(t, routes) {
  const before = await startStore(t, {
    routes: {
      [CONSENT]: reply(NO_SERVERS),
      [CREATE]: reply({ session: meta('n1'), state: state('n1', 'starting') }),
      [SEND('n1')]: reply({ error: 'busy' }, 500),
    },
  })
  before.state().openDraft()
  before.state().updateDraft({ cwd: CWD })
  assert.equal(await before.state().submitDraft('hello'), false)
  const page = await startStore(t, {
    stored: before.stored(),
    routes: { [CONSENT]: reply(NO_SERVERS), ...routes },
  })
  page.state().openDraft()
  assert.deepEqual([page.state().sessions, page.state().draft.pendingSessionId], [[], 'n1'])
  return page
}

test('after a reload the retry goes to the created session the list still has, with no second create', async (t) => {
  const page = await reloaded(t, {
    [LIST]: reply({ sessions: [meta('n1')] }),
    [SEND('n1')]: reply({ state: state('n1', 'working', { revision: 2 }) }),
  })
  assert.equal(await page.state().submitDraft('hello'), true)
  assert.deepEqual(page.sent(), [LIST, CONSENT, SEND('n1')])
  assert.deepEqual([page.state().selectedId, page.state().draft], ['n1', null])
  assert.deepEqual(page.state().sessions.map((session) => session.id), ['n1'])
  assert.equal(page.stored()[STORED_DRAFT], undefined)
})

test('after a reload a created session that is gone gets a new create; nothing is sent to the old one', async (t) => {
  const page = await reloaded(t, {
    [LIST]: reply({ sessions: [meta('other')] }),
    [CREATE]: reply({ session: meta('n2'), state: state('n2', 'starting') }),
    [SEND('n2')]: reply({ state: state('n2', 'working', { revision: 2 }) }),
  })
  assert.equal(await page.state().submitDraft('hello'), true)
  assert.deepEqual(page.sent(), [LIST, CONSENT, CREATE, SEND('n2')])
  assert.equal(page.state().selectedId, 'n2')
  assert.deepEqual(page.state().sessions.map((session) => session.id).sort(), ['n2', 'other'])
})

test('after a reload a list that cannot be read creates and sends nothing, and says why', async (t) => {
  const page = await reloaded(t, { [LIST]: reply({ error: 'index busy' }, 503) })
  assert.equal(await page.state().submitDraft('hello'), false)
  assert.deepEqual(page.sent(), [LIST])
  assert.equal(page.state().error, 'index busy')
  assert.equal(page.state().draft.pendingSessionId, 'n1')
})
