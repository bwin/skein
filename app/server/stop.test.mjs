// Stopping a real process, with the fixture CLI stub in place of `claude`: the
// order of its last frames, and that no process stays behind.
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { SessionRegistry } from './session-registry.mjs'
import { once, useStubCli } from './stub-cli.mjs'
import { alive, exited, serverEnv } from './test-http.mjs'

const ROOT = serverEnv('skein-stop-')
process.env.SKEIN_ATTACHMENTS_DIR = path.join(ROOT, 'attachments')

/**
 * Wait until the process is gone; fail after `limit` ms. A stop waits 2 s
 * (KILL_GRACE_MS in live-session.mjs), then taskkill may take up to 5 s (its
 * timeout in end-process.mjs), plus room for a loaded machine.
 * @param {number} pid
 */
async function gone(pid, limit = 2000 + 5000 + 5000) {
  assert.ok(await exited(pid, limit), `process ${pid} still runs after ${limit} ms`)
}

/** A new session with a running stub; `frames` says what it sent, in order. */
async function running(/** @type {import('node:test').TestContext} */ t) {
  useStubCli(t)
  const registry = new SessionRegistry({ projectsDir: path.join(ROOT, 'projects'), defaultCwd: ROOT })
  const { session } = await registry.create({ cwd: ROOT })
  if (registry.states()[0].processStatus !== 'running') {
    await once(registry, 'state', ({ processStatus }) => processStatus === 'running')
  }
  const pid = /** @type {number} */ (registry.records.get(session.id).live.child.pid)
  t.after(() => {
    registry.dispose()
    // Only if the code under test left it behind.
    if (alive(pid)) process.kill(pid)
  })
  /** @type {string[]} */
  const frames = []
  registry.on('event', ({ event }) => event.type === 'result' && frames.push('result'))
  registry.on('state', ({ processStatus }) => {
    if (processStatus === 'exited' && !frames.includes('exited')) frames.push('exited')
  })
  const result = () => once(registry, 'event', ({ event }) => event.type === 'result')
  const exited = () => once(registry, 'state', ({ processStatus }) => processStatus === 'exited')
  /** Send a prompt whose turn stays open: a later request is answered, no result came. */
  const hold = async () => {
    await registry.send(session.id, '[stub:hold] work')
    await registry.getSettings(session.id)
    assert.deepEqual(frames, [], 'the turn is still open')
  }
  return { id: session.id, registry, pid, frames, result, exited, hold }
}

test('a stop answers while the process runs; the turn still ends, then the process', async (t) => {
  const { id, registry, pid, frames, exited, hold } = await running(t)
  await hold()
  const ended = exited()
  const answer = await registry.stop(id)
  assert.deepEqual(
    [answer.processStatus, answer.stopping, answer.requesting],
    ['running', true, true],
  )
  // Nothing more can be written: the page has to keep what waits.
  await assert.rejects(registry.send(id, 'next'), { statusCode: 409 })
  assert.deepEqual(frames, [])
  const last = await ended
  assert.deepEqual(frames, ['result', 'exited'])
  assert.deepEqual([last.stopping, last.requesting, last.exitCode], [false, false, 0])
  await gone(pid)
})

test('an interrupt ends the held turn and leaves the process there', async (t) => {
  const { id, registry, pid, frames, result, hold } = await running(t)
  await hold()
  const ended = result()
  await registry.interrupt(id)
  await ended
  const [state] = registry.states()
  assert.deepEqual([state.processStatus, state.requesting, state.stopping], ['running', false, false])
  assert.deepEqual(frames, ['result'])
  assert.ok(alive(pid))
})

test('a process that ignores the end of its input is ended after the grace period', async (t) => {
  const { id, registry, pid, frames, result } = await running(t)
  await registry.send(id, '[stub:hold] [stub:ignore-end] work')
  const turnEnded = result()
  const started = Date.now()
  await registry.stop(id)
  // Its turn ends after the input was closed, and it is still there.
  await turnEnded
  assert.ok(alive(pid))
  await gone(pid)
  assert.ok(Date.now() - started > 1500, 'it had its time to end by itself')
  assert.equal(frames[0], 'result')
})

test('no process outlives the registry, also one that ignores the end of its input', async (t) => {
  const { id, registry, pid, result } = await running(t)
  const answered = result()
  await registry.send(id, '[stub:ignore-end] work')
  await answered
  registry.dispose()
  await gone(pid)
})
