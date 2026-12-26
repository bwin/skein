// After a stop, and after the server closed, nothing the session's process
// started goes on. The stand-in for `claude.exe` starts a shell that starts a
// program, as Claude does for a command. A direct child would not show the
// fault: Windows ends those with the Node process that started them.
import test from 'node:test'
import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import path from 'node:path'
import { endProcess, endProcessNow } from './end-process.mjs'
import { LiveSession } from './live-session.mjs'
import { tempRoot } from './temp-root.mjs'
import { alive, exited } from './test-http.mjs'

const ROOT = tempRoot('skein-end-')

/** A program that says who it is and ends by itself after a minute. */
const SLEEPER = path.join(ROOT, 'sleeper.mjs')
fs.writeFileSync(
  SLEEPER,
  `import fs from 'node:fs'
fs.writeFileSync(process.argv[2] + '.new', String(process.pid))
fs.renameSync(process.argv[2] + '.new', process.argv[2])
setTimeout(() => process.exit(0), 60_000)
`,
)
/** The stand-in: runs the program in a shell and ignores the end of its input. */
const PARENT = path.join(ROOT, 'parent.mjs')
fs.writeFileSync(
  PARENT,
  `import { spawn } from 'node:child_process'
spawn('"' + process.execPath + '" "' + process.argv[2] + '" "' + process.argv[3] + '"', { shell: true, stdio: 'ignore', windowsHide: true })
setTimeout(() => process.exit(0), 60_000)
`,
)

const sleep = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms))
/**
 * Is it gone in time? A stop waits 2 s (KILL_GRACE_MS in live-session.mjs),
 * then taskkill may take up to 5 s (its timeout in end-process.mjs), plus room
 * for a loaded machine.
 * @param {number} pid
 */
const gone = (pid) => exited(pid, 2000 + 5000 + 5000)

/** A live session whose process has a program running in a shell. */
async function running(/** @type {import('node:test').TestContext} */ t) {
  const file = path.join(ROOT, `pid-${t.name.replace(/\W+/g, '-')}`)
  const real = childProcess.spawn
  t.mock.method(childProcess, 'spawn', (/** @type {any} */ _bin, /** @type {any} */ _args, /** @type {any} */ options) =>
    real(process.execPath, [PARENT, SLEEPER, file], options))
  syncBuiltinESMExports()
  const live = new LiveSession({ claudeBin: 'unused' })
  live.start(/** @type {any} */ ({ cwd: ROOT }))
  t.mock.restoreAll()
  syncBuiltinESMExports()

  const child = /** @type {import('node:child_process').ChildProcess} */ (live.child)
  const pid = /** @type {number} */ (child.pid)
  t.after(() => {
    for (const left of [pid, program]) if (left && alive(left)) process.kill(left)
  })
  let program = 0
  for (const end = Date.now() + 20_000; !fs.existsSync(file); await sleep(50)) {
    assert.ok(Date.now() < end, 'the program in the shell did not start')
  }
  program = Number(fs.readFileSync(file, 'utf8'))
  assert.ok(alive(program))
  return { live, child, pid, program }
}

const windows = { skip: process.platform === 'win32' ? false : 'the tree is ended on Windows only' }

test('a stop: after the grace period the program in the shell is gone too', windows, async (t) => {
  const { live, pid, program } = await running(t)
  const started = Date.now()
  live.stop()
  assert.ok(await gone(program), 'the program still runs')
  assert.ok(Date.now() - started > 1500, 'the process had its time to end by itself')
  assert.ok(await gone(pid))
})

test('the server closes: all of it has ended before dispose returns', windows, async (t) => {
  const { live, pid, program } = await running(t)
  live.dispose()
  // No waiting here: the server exits right after this call.
  assert.deepEqual([alive(program), alive(pid)], [false, false])
})

for (const end of [endProcess, endProcessNow]) {
  test(`${end.name}: when taskkill cannot run, the process itself is ended as before`, windows, async (t) => {
    const { child, pid } = await running(t)
    const error = new Error('no taskkill')
    const sync = t.mock.method(childProcess, 'spawnSync', /** @type {any} */ (() => ({ status: null, error })))
    const async = t.mock.method(childProcess, 'execFile', /** @type {any} */ ((/** @type {any[]} */ ...args) => args[3](error)))
    syncBuiltinESMExports()
    t.after(() => {
      t.mock.restoreAll()
      syncBuiltinESMExports()
    })
    end(child)
    assert.equal(sync.mock.callCount() + async.mock.callCount(), 1)
    assert.ok(await gone(pid))
  })
}

test('an ended process is left alone: its id may belong to another one by now', () => {
  let kills = 0
  const kill = () => Boolean((kills += 1))
  // The id is this test's own: a call that came through would end it.
  for (const end of [{ exitCode: 0, signalCode: null }, { exitCode: null, signalCode: 'SIGTERM' }]) {
    const child = /** @type {any} */ ({ pid: process.pid, kill, ...end })
    endProcess(child)
    endProcessNow(child)
  }
  endProcessNow(/** @type {any} */ ({ pid: undefined, exitCode: null, signalCode: null, kill }))
  assert.equal(kills, 0)
})
