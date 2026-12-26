// Registry tests for decision 39/40: only a send starts or resumes a session
// process, once, and the effort chosen before the first message reaches the
// spawn. No CLI is ever run: LiveSession.start/send are replaced per test and
// the registry gets an explicit bogus claudeBin and a temp projects dir.
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { SessionRegistry } from './session-registry.mjs'
import { createSessionsHttp } from './sessions-http.mjs'
import {
  fakeRequest as request,
  fakeResponse as response,
  helloTranscript,
  replaceProcess,
  serverEnv,
  tempProject,
  writeTranscript,
} from './test-http.mjs'

const SESSION_ID = 'a0b1c2d3-0000-4000-8000-0000000000aa'

// Loading history can look up the CLI version for the context-window cache.
// Point every such lookup at a missing binary and a throwaway cache file, and
// the attachment store away from the real one.
const ENV_ROOT = serverEnv('skein-registry-env-')
process.env.SKEIN_ATTACHMENTS_DIR = path.join(ENV_ROOT, 'attachments')

/** One on-disk session in the CLI's project format, in a temp folder. */
function diskSession(t, permissionMode = 'plan') {
  const dir = tempProject(ENV_ROOT)
  writeTranscript(dir, SESSION_ID, helloTranscript(permissionMode))
  const registry = new SessionRegistry(dir.registryOptions)
  t.after(() => registry.dispose())
  return { registry, cwd: dir.cwd }
}

/** Replace spawning with a recorder; the fake process is "starting" at once. */
function recordSpawns(t) {
  const sends = []
  const starts = replaceProcess(t, function send(text) {
    sends.push(text)
  })
  return { starts, sends }
}

test('send to a session without a process resumes it once, as before', async (t) => {
  const { starts, sends } = recordSpawns(t)
  const { registry, cwd } = diskSession(t)

  const state = await registry.send(SESSION_ID, 'first message')

  assert.equal(starts.length, 1)
  assert.equal(starts[0].resumeSessionId, SESSION_ID)
  assert.equal(starts[0].sessionId, undefined)
  assert.equal(starts[0].cwd, cwd)
  // Mode and model from disk (decision 73); the answer on disk has no effort.
  assert.equal(starts[0].permissionMode, 'plan')
  assert.equal(starts[0].model, 'claude-opus-disk')
  assert.equal(starts[0].effort, undefined)
  assert.deepEqual(sends, ['first message'])
  assert.equal(state.status, 'starting')

  // A second message reaches the live process and starts nothing.
  await registry.send(SESSION_ID, 'second message', null, { effort: 'max' })
  assert.equal(starts.length, 1)
  assert.deepEqual(sends, ['first message', 'second message'])
})

test('two concurrent sends attach once', async (t) => {
  const { starts, sends } = recordSpawns(t)
  const { registry } = diskSession(t)

  await Promise.all([
    registry.send(SESSION_ID, 'one'),
    registry.send(SESSION_ID, 'two'),
  ])

  assert.equal(starts.length, 1)
  assert.deepEqual([...sends].sort(), ['one', 'two'])
})

test('a stopped process resumes on the next send, not before', async (t) => {
  const { starts } = recordSpawns(t)
  const { registry } = diskSession(t)

  await registry.send(SESSION_ID, 'first')
  const record = registry.records.get(SESSION_ID)
  record.live.state = { ...record.live.state, status: 'exited' }

  // Reading history (what opening a session does) starts nothing.
  const history = await registry.history(SESSION_ID)
  assert.equal(history.session.status, 'exited')
  assert.equal(starts.length, 1)

  await registry.send(SESSION_ID, 'again', null, { effort: 'low' })
  assert.equal(starts.length, 2)
  assert.equal(starts[1].effort, 'low')
  assert.equal(starts[1].resumeSessionId, SESSION_ID)
})

test('HTTP: opening has no attach route; /send forwards effort', async (t) => {
  const { starts, sends } = recordSpawns(t)
  const { registry } = diskSession(t)
  const transport = createSessionsHttp(registry)
  t.after(() => transport.close())

  const opened = response()
  await transport.handler(request('GET', `/api/sessions/${SESSION_ID}`), opened)
  assert.equal(opened.statusCode, 200)

  const attach = response()
  await transport.handler(request('POST', `/api/sessions/${SESSION_ID}/attach`, {}), attach)
  assert.equal(attach.statusCode, 404)
  assert.equal(starts.length, 0)

  const sent = response()
  await transport.handler(
    request('POST', `/api/sessions/${SESSION_ID}/send`, { text: 'go', effort: 'xhigh' }),
    sent,
  )
  assert.equal(sent.statusCode, 200)
  assert.equal(starts.length, 1)
  assert.equal(starts[0].effort, 'xhigh')
  // A chosen effort does not replace the model from disk.
  assert.equal(starts[0].model, 'claude-opus-disk')
  assert.deepEqual(sends, ['go'])
})
