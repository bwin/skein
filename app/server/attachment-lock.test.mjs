// The lock of one attachment, shared by every server on the folder, and the
// sweep that clears the locks of servers that ended while they held one. Ages
// are file modification times set back; the wait deadline runs on a mocked
// clock. No store is opened: the lock works on a bare temporary folder.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { setImmediate as turn } from 'node:timers/promises'
import { lockDir, withLock } from './attachment-lock.mjs'
import { sweepStore } from './attachment-sweep.mjs'
import { LiveError } from './live-error.mjs'
import { tempRoot } from './temp-root.mjs'

const TEMP = tempRoot('skein-lock-test-')
const SECOND = 1000
const HOUR = 60 * 60 * SECOND

/** A root of its own, and a lock folder for `id` in it, `ms` old. */
function held(id, ms = 0) {
  const root = fs.mkdtempSync(path.join(TEMP, 'root-'))
  const lock = path.join(lockDir(root), id)
  fs.mkdirSync(lock, { recursive: true })
  const when = new Date(Date.now() - ms)
  fs.utimesSync(lock, when, when)
  return { root, lock }
}

test('the lock is held while the work runs and let go after it, also when the work throws', async () => {
  const root = fs.mkdtempSync(path.join(TEMP, 'root-'))
  const id = randomUUID()
  const lock = path.join(lockDir(root), id)
  const result = await withLock(root, id, async () => fs.existsSync(lock))
  assert.equal(result, true, 'held during the work')
  assert.equal(fs.existsSync(lock), false)
  await assert.rejects(withLock(root, id, async () => { throw new Error('work failed') }), /work failed/)
  assert.equal(fs.existsSync(lock), false)
})

/** Yield until `done()` holds, at most five seconds of real time. */
async function until(done) {
  const giveUp = performance.now() + 5 * SECOND
  while (!done() && performance.now() < giveUp) await turn()
}

test('a fresh lock is not taken: no wait gives undefined, a wait runs once the holder lets go', async (t) => {
  const id = randomUUID()
  const { root, lock } = held(id, 5 * SECOND)
  let ran = false
  const skipped = await withLock(root, id, async () => { ran = true }, { wait: false })
  assert.deepEqual([skipped, ran, fs.existsSync(lock)], [undefined, false, true])

  // The waiter looks at the age of the held lock only once it found it held.
  const looks = t.mock.method(fs.promises, 'lstat')
  const order = []
  const waiting = withLock(root, id, async () => {
    order.push('waiter')
    return 'done'
  })
  await until(() => looks.mock.callCount() > 0)
  assert.ok(looks.mock.callCount() > 0, 'the waiter found the lock held')
  order.push('holder lets go')
  fs.rmdirSync(lock)
  assert.equal(await waiting, 'done')
  assert.deepEqual(order, ['holder lets go', 'waiter'])
})

test('a lock older than 10 seconds is dropped; with a wait the work then runs', async () => {
  const id = randomUUID()
  const stale = held(id, 11 * SECOND)
  const skipped = await withLock(stale.root, id, async () => 'ran', { wait: false })
  assert.equal(skipped, undefined, 'no wait: the work does not run')
  assert.equal(fs.existsSync(stale.lock), false, 'the stale lock is gone')

  const again = held(id, 11 * SECOND)
  assert.equal(await withLock(again.root, id, async () => 'ran'), 'ran')
  assert.equal(fs.existsSync(again.lock), false)
})

test('a wait for a lock that is never let go ends after 15 seconds with 503', async (t) => {
  const id = randomUUID()
  const { root, lock } = held(id)
  // Not stale on the mocked clock, which starts long before the lock's time.
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 })
  let ran = false
  /** @type {any} */
  let outcome = null
  withLock(root, id, async () => { ran = true }).then(
    () => { outcome = 'resolved' },
    (error) => { outcome = error },
  )
  // Each round lets the file system answer, then moves the mocked clock one
  // second. The real clock bounds the rounds.
  await until(() => {
    t.mock.timers.tick(SECOND)
    return outcome !== null
  })
  assert.ok(outcome instanceof LiveError, `the wait ended: ${outcome}`)
  assert.equal(outcome.statusCode, 503)
  assert.equal(outcome.message, 'The attachment is in use. Try again.')
  assert.ok(Date.now() > 15 * SECOND, `waited 15 seconds; ended at ${Date.now()} ms`)
  assert.equal(ran, false)
  assert.equal(fs.existsSync(lock), true, 'the other holder keeps its lock')
})

test('the sweep removes attachment locks older than a day and leaves the rest', async () => {
  const root = fs.mkdtempSync(path.join(TEMP, 'root-'))
  const locks = lockDir(root)
  const make = (name, ms, file = false) => {
    const dir = path.join(locks, name)
    fs.mkdirSync(dir, { recursive: true })
    if (file) fs.writeFileSync(path.join(dir, 'kept.txt'), 'x')
    const when = new Date(Date.now() - ms)
    fs.utimesSync(dir, when, when)
    return name
  }
  const old = make(randomUUID(), 25 * HOUR)
  const young = make(randomUUID(), 23 * HOUR)
  const foreign = make('not-a-lock', 25 * HOUR)
  const full = make(randomUUID(), 25 * HOUR, true)
  fs.writeFileSync(path.join(locks, randomUUID()), 'a file, not a lock')

  await sweepStore(root)
  const left = fs.readdirSync(locks, { withFileTypes: true }).filter((entry) => entry.isDirectory())
  assert.deepEqual(left.map((entry) => entry.name).sort(), [young, foreign, full].sort())
  assert.equal(fs.existsSync(path.join(locks, old)), false)
})
