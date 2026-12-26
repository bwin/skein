// A stopped session starts its next process with the model and effort it last
// used (W2.26, decisions 73 and 74), over the registry and the HTTP routes with
// the fixture CLI stub. Transcripts are fixtures; viewing starts nothing.
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { SessionRegistry } from './session-registry.mjs'
import { createSessionsHttp } from './sessions-http.mjs'
import { once, useStubCli } from './stub-cli.mjs'
import { argOf, call, serverEnv, stopped, tempProject, writeTranscript } from './test-http.mjs'

const ID = 'a0b1c2d3-0000-4000-8000-0000000000dd'
const ENV_ROOT = serverEnv('skein-remembered-env-')
process.env.SKEIN_ATTACHMENTS_DIR = path.join(ENV_ROOT, 'attachments')

const sendUrl = `/api/sessions/${ID}/send`

/**
 * A transcript of answers `[model, effort]` in order, in a temp project. Its
 * prompts were sent in `modes`; the first one comes before the answers.
 */
function setup(t, answers, modes = ['default']) {
  const dir = tempProject(ENV_ROOT)
  writeTranscript(dir, ID, [
    ['user', { role: 'user', content: 'hello' }, { permissionMode: modes[0] }],
    ...answers.map(([model, effort]) =>
      ['assistant', { role: 'assistant', model, content: [{ type: 'text', text: 'hi' }] }, effort ? { effort } : {}]),
    ...modes.slice(1).map((permissionMode) =>
      ['user', { role: 'user', content: 'more' }, { permissionMode }]),
  ])
  const open = () => {
    const registry = new SessionRegistry(dir.registryOptions)
    const transport = createSessionsHttp(registry)
    t.after(() => transport.close())
    return { registry, transport }
  }
  return { ...open(), open }
}

const ended = (registry) => stopped(registry.records.get(ID).live)

const listed = async (registry) => (await registry.list()).sessions.find((s) => s.id === ID)

test('with nothing chosen a saved session starts with the model and effort of its last answer', async (t) => {
  const spawns = useStubCli(t)
  const { registry, transport } = setup(t, [['claude-old', 'low'], ['claude-last', 'xhigh']])
  // The list says what the field will show; viewing starts nothing.
  const before = await listed(registry)
  assert.deepEqual([before.model, before.effort], ['claude-last', 'xhigh'])
  assert.equal(spawns.length, 0)

  assert.equal((await call(transport, 'POST', sendUrl, { text: 'go' })).status, 200)
  assert.equal(argOf(spawns[0], '--model'), 'claude-last')
  assert.equal(argOf(spawns[0], '--effort'), 'xhigh')
  // The started process reports them applied.
  const applied = (await call(transport, 'GET', `/api/sessions/${ID}/settings`)).body.applied
  assert.equal(applied.effort, 'xhigh')
  assert.match(applied.model, /claude-last/)
  await ended(registry)
})

test('what the send names beats what is remembered, value by value', async (t) => {
  const spawns = useStubCli(t)
  const { registry, transport } = setup(t, [['claude-last', 'xhigh']])
  await call(transport, 'POST', sendUrl, { text: 'go', effort: 'low' })
  assert.equal(argOf(spawns[0], '--effort'), 'low')
  assert.equal(argOf(spawns[0], '--model'), 'claude-last')
  await ended(registry)
  await call(transport, 'POST', sendUrl, { text: 'again', model: 'haiku' })
  assert.equal(argOf(spawns[1], '--model'), 'haiku')
  // The effort of the first process is the last applied one now, not the transcript's.
  assert.equal(argOf(spawns[1], '--effort'), 'low')
  await ended(registry)
})

test('the effort a process applied stays after it ended, also when it was changed while running', async (t) => {
  const spawns = useStubCli(t)
  const { registry, transport } = setup(t, [['claude-last', 'xhigh']])
  await call(transport, 'POST', sendUrl, { text: 'go' })
  assert.equal((await call(transport, 'POST', `/api/sessions/${ID}/settings`, { effort: 'max' })).status, 200)
  await ended(registry)
  const state = registry.stateFor(registry.records.get(ID))
  assert.equal(state.effort, 'max')
  assert.equal((await listed(registry)).effort, 'max')
  await call(transport, 'POST', sendUrl, { text: 'again' })
  assert.equal(argOf(spawns[1], '--effort'), 'max')
  await ended(registry)
})

test('after a restart of Skein the transcript is the memory', async (t) => {
  const spawns = useStubCli(t)
  const first = setup(t, [['claude-last', 'high']])
  await call(first.transport, 'POST', sendUrl, { text: 'go', effort: 'low' })
  await ended(first.registry)
  // A new registry has no process state: only the transcript speaks.
  const second = first.open()
  assert.equal((await listed(second.registry)).effort, 'high')
  await call(second.transport, 'POST', sendUrl, { text: 'again' })
  assert.equal(argOf(spawns[1], '--effort'), 'high')
  assert.equal(argOf(spawns[1], '--model'), 'claude-last')
  await ended(second.registry)
})

test('nothing recorded, or nothing Skein knows, starts with the CLI default', async (t) => {
  const spawns = useStubCli(t)
  for (const answers of [[], [['<synthetic>', 'ultra']]]) {
    const { registry, transport } = setup(t, answers)
    await call(transport, 'POST', sendUrl, { text: 'go' })
    const args = spawns.at(-1)
    assert.equal(args.includes('--effort'), false, JSON.stringify(answers))
    assert.equal(args.includes('--model'), false, JSON.stringify(answers))
    await ended(registry)
  }
})

test('after a restart a session resumes in the mode of its last prompt, not of its first', async (t) => {
  const spawns = useStubCli(t)
  const { registry, transport } = setup(t, [['claude-last', 'low']], ['bypassPermissions', 'default'])
  // What the settings field shows before anything is sent.
  assert.equal((await listed(registry)).permissionMode, 'default')
  await call(transport, 'POST', sendUrl, { text: 'go' })
  assert.equal(argOf(spawns[0], '--permission-mode'), 'default')
  assert.equal(spawns[0].some((arg) => /bypass|dangerously/.test(arg)), false)
  await ended(registry)
})

test('an idle session that is being stopped counts as working until its process ended', async (t) => {
  useStubCli(t)
  const { registry, transport } = setup(t, [])
  await call(transport, 'POST', sendUrl, { text: 'go' })
  const { live } = registry.records.get(ID)
  if (live.state.requesting) await once(live, 'state', (state) => !state.requesting)
  assert.equal((await listed(registry)).status, 'active')
  const gone = once(live, 'exit')
  const { body } = await call(transport, 'POST', `/api/sessions/${ID}/stop`)
  assert.deepEqual([body.state.status, body.state.stopping], ['working', true])
  await gone
  assert.equal((await listed(registry)).status, 'exited')
})
