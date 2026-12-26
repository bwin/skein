// The process side of a live session that the other tests do not reach: a
// second start, a start that is refused before a spawn, a CLI that cannot be
// spawned, control requests still open when the process ends, output that is
// not JSON, what stderr keeps, and the cap on kept events. The CLI is the
// fixture stub or a binary that cannot run; nothing outlives its test.
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { LiveError } from './live-error.mjs'
import { LiveSession } from './live-session.mjs'
import { once, useStubCli } from './stub-cli.mjs'
import { alive, exited, serverEnv, stopped } from './test-http.mjs'

const ROOT = serverEnv('skein-live-edges-')
/** Start options: the temp folder as the working folder. */
const IN_ROOT = /** @type {any} */ ({ cwd: ROOT })

/**
 * End every process of `session` that still runs when the test ends, and fail
 * if one is left. @param {import('node:test').TestContext} t @param {LiveSession} session
 */
function cleanUp(t, session) {
  /** @type {number[]} */
  const pids = []
  const track = () => {
    const pid = session.child?.pid
    if (pid && !pids.includes(pid)) pids.push(pid)
  }
  t.after(async () => {
    track()
    if (session.child) await stopped(session)
    for (const pid of pids) if (alive(pid)) process.kill(pid)
    for (const pid of pids) assert.ok(await exited(pid), `process ${pid} still runs`)
  })
  return track
}

/** A stub session that sent its first frame and answered the initialize request. */
async function running(/** @type {import('node:test').TestContext} */ t) {
  const spawns = useStubCli(t)
  const session = new LiveSession({ claudeBin: 'stub' })
  const init = once(session, 'event', ({ event }) => event.subtype === 'init')
  const declared = once(session, 'state', (state) => state.perTaskStop)
  session.start(IN_ROOT)
  cleanUp(t, session)()
  await Promise.all([init, declared])
  return { session, spawns }
}

test('a second start while the process starts or runs is refused 409 and spawns nothing', async (t) => {
  const spawns = useStubCli(t)
  const session = new LiveSession({ claudeBin: 'stub' })
  const track = cleanUp(t, session)
  const first = session.start(IN_ROOT)
  track()
  const child = session.child
  const refusal = { name: 'LiveError', statusCode: 409, message: 'A live session is already running.' }
  assert.equal(first.status, 'starting')
  assert.throws(() => session.start(IN_ROOT), refusal)
  track()
  await once(session, 'state', (state) => state.status === 'running')
  assert.throws(() => session.start(IN_ROOT), refusal)
  track()
  assert.equal(spawns.length, 1)
  assert.equal(session.child, child)
  assert.equal(session.state.sessionId, first.sessionId)
})

test('a missing or non-folder cwd, a bad effort, a long resume id or bad MCP arguments: 400 before any spawn or state', (t) => {
  const spawns = useStubCli(t)
  const session = new LiveSession({ claudeBin: 'stub' })
  /** @type {string[]} */
  const emitted = []
  session.on('reset', () => emitted.push('reset'))
  session.on('state', (state) => emitted.push(state.status))
  const missing = path.join(ROOT, 'no-such-folder')
  const file = path.join(ROOT, 'a-file.txt')
  fs.writeFileSync(file, 'not a folder')
  const mcp = 'MCP launch arguments must be an array of strings.'
  /** @type {Array<[object, string]>} */
  const cases = [
    [{ cwd: missing }, `Working directory does not exist: ${missing}`],
    [{ cwd: file }, `Working directory is not a folder: ${file}`],
    [{ cwd: ROOT, effort: 'huge' }, 'Unsupported effort level "huge". Use low, medium, high, xhigh, max or leave it blank.'],
    [{ cwd: ROOT, resumeSessionId: 'r'.repeat(201) }, 'Session id is too long.'],
    [{ cwd: ROOT, mcpArgs: '--mcp-config' }, mcp],
    [{ cwd: ROOT, mcpArgs: ['--mcp-config', 7] }, mcp],
  ]
  for (const [options, message] of cases) {
    assert.throws(() => session.start(/** @type {any} */ (options)), { name: 'LiveError', statusCode: 400, message })
  }
  assert.equal(spawns.length, 0)
  assert.deepEqual(emitted, [])
  assert.equal(session.state.status, 'idle')
  assert.equal(session.child, null)
})

test('a CLI path the system refuses to spawn: 500, the state is error, stderr says why, a send is 409', () => {
  const session = new LiveSession({ claudeBin: 'claude\0.exe' })
  /** @type {string[]} */
  const statuses = []
  session.on('state', (state) => statuses.push(state.status))
  assert.throws(
    () => session.start(IN_ROOT),
    (/** @type {any} */ error) =>
      error instanceof LiveError &&
      error.statusCode === 500 &&
      /^Could not start claude\0\.exe: .*null bytes/.test(error.message),
  )
  assert.deepEqual(statuses, ['starting', 'error'])
  assert.equal(session.state.status, 'error')
  assert.equal(session.child, null)
  assert.equal(session.state.stderr.length, 1)
  assert.match(session.state.stderr[0], /^spawn error: .*null bytes/)
  assert.throws(() => session.send('hello'), { statusCode: 409, message: 'No live session is running.' })
  assert.equal(session.state.events.length, 0)
})

test('a binary that does not exist: the state turns to error, says why in stderr, and stays error after the exit', async () => {
  const bin = path.join(ROOT, 'no-such-claude.exe')
  const session = new LiveSession({ claudeBin: bin })
  /** @type {string[]} */
  const statuses = []
  session.on('state', (state) => statuses.push(state.status))
  const exit = once(session, 'exit')
  session.start(IN_ROOT)
  await exit
  assert.equal(session.state.status, 'error')
  assert.equal(statuses.at(-1), 'error')
  assert.deepEqual(statuses.filter((status) => status === 'running' || status === 'exited'), [])
  assert.ok(session.state.stderr.includes(`spawn error: spawn ${bin} ENOENT`), session.state.stderr.join('\n'))
  assert.equal(session.child, null)
})

test('control requests still open when the process exits are rejected 409 and none stays pending', async (t) => {
  const { session } = await running(t)
  // The frame does not reach the stub, so only the exit can settle the request.
  t.mock.method(session, 'writeLine', () => {})
  const asked = session.requestControl({ subtype: 'get_settings' })
  const outcome = asked.then(() => 'answered', (/** @type {unknown} */ error) => error)
  // Ours, and perhaps the settings read that follows the start.
  assert.ok(session.pendingControls.size >= 1)
  await stopped(session)
  assert.equal(session.pendingControls.size, 0)
  const error = /** @type {any} */ (await outcome)
  assert.ok(error instanceof LiveError, String(error))
  assert.equal(error.statusCode, 409)
  assert.equal(error.message, 'The claude process exited before the control request completed.')
})

test('stdout lines that are not JSON objects go to stderr and the console, not to the events', async (t) => {
  const { session } = await running(t)
  const logged = t.mock.method(console, 'error', () => {})
  /** @type {any[]} */
  const events = []
  session.on('event', ({ event }) => events.push(event))
  const kept = session.state.stderr.length
  const after = once(session, 'event', ({ event }) => event.subtype === 'after-noise')
  const long = 'x'.repeat(2500)
  session.child.stdout.push(`not json\n[1,2]\n42\nnull\n${long}\n   \n{"type":"system","subtype":"after-noise"}\n`)
  await after
  assert.deepEqual(events, [{ type: 'system', subtype: 'after-noise' }])
  assert.deepEqual(session.state.stderr.slice(kept), [
    '[stdout] unparsable: not json',
    '[stdout] not an object: [1,2]',
    '[stdout] not an object: 42',
    '[stdout] not an object: null',
    // 21 characters of prefix: a kept line is at most 2000 characters.
    `[stdout] unparsable: ${'x'.repeat(1979)}`,
  ])
  assert.deepEqual(
    logged.mock.calls.map((call) => call.arguments[0].slice(0, 40)),
    ['[live] [stdout] unparsable: not json', `[live] [stdout] unparsable: ${'x'.repeat(12)}`],
  )
})

test('stderr lines of the process are kept, cut to 2000 characters, and echoed whole to the console', async (t) => {
  const { session } = await running(t)
  const echo = new EventEmitter()
  t.mock.method(console, 'error', (/** @type {string} */ text) => echo.emit('line', text))
  const kept = session.state.stderr.length
  const events = session.state.events.length
  const long = 'y'.repeat(2100)
  const echoed = once(echo, 'line', (text) => text.startsWith('[live stderr] y'))
  session.child.stderr.push(`a warning\n${long}\n`)
  assert.equal(await echoed, `[live stderr] ${long}`)
  assert.deepEqual(session.state.stderr.slice(kept), ['a warning', 'y'.repeat(2000)])
  assert.deepEqual(session.snapshot().stderr.slice(kept), ['a warning', 'y'.repeat(2000)])
  assert.equal(session.state.events.length, events)
})

test('a turn with no text and no blocks is 400; a send after the exit is 409; neither is kept', async (t) => {
  const { session } = await running(t)
  const events = session.state.events.length
  for (const [text, blocks] of [['', null], ['   \n', []], [undefined, null]]) {
    assert.throws(() => session.send(/** @type {any} */ (text), /** @type {any} */ (blocks)), {
      statusCode: 400,
      message: 'Turn text is empty.',
    })
  }
  assert.equal(session.state.events.length, events)
  await stopped(session)
  assert.throws(() => session.send('hello'), { statusCode: 409, message: 'No live session is running.' })
  assert.equal(session.state.events.length, events)
})

test('the event buffer keeps the newest 5000 events and drops the oldest', () => {
  const session = new LiveSession()
  const total = 5003
  let emitted = 0
  session.on('event', () => (emitted += 1))
  for (let n = 0; n < total; n += 1) session.pushEvent({ type: 'system', subtype: 'flood', n })
  const kept = session.state.events.map((entry) => entry.event.n)
  assert.equal(emitted, total)
  assert.equal(kept.length, 5000)
  assert.equal(session.snapshot().eventCount, 5000)
  assert.deepEqual([kept[0], kept[1], kept.at(-1)], [3, 4, 5002])
})
