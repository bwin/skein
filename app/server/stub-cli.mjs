// Test support: run the fixture CLI stub in place of `claude`, with the real
// LiveSession.start. Nothing here starts a model.
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { fileURLToPath } from 'node:url'

const STUB = fileURLToPath(new URL('../scripts/fixture-stub/stub.mjs', import.meta.url))

/**
 * Is this the CLI? Told by the arguments: the tests give it many names, and the
 * server also runs other programs, which must stay the real ones.
 * @param {string[]} args
 */
const isCliCall = (args) =>
  ['--input-format', '--output-format', '--version'].some((name) => args.includes(name))

/**
 * Make every `spawn` of the CLI run the stub with the same arguments, for the
 * rest of the test. Returns the argument lists of the session processes, in spawn order.
 * @param {import('node:test').TestContext} t
 * @returns {string[][]}
 */
export function useStubCli(t) {
  const real = childProcess.spawn
  /** @type {string[][]} */
  const spawns = []
  t.mock.method(childProcess, 'spawn', (/** @type {any} */ bin, /** @type {string[]} */ args, /** @type {any} */ options) => {
    if (!isCliCall(args)) return real(bin, args, options)
    // Only session processes; the version lookup is not one.
    if (args.includes('--input-format')) spawns.push(args)
    return real(process.execPath, [STUB, ...args], options)
  })
  syncBuiltinESMExports()
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
  return spawns
}

/** How long `once` waits before it fails: a stop takes its grace period and more. */
const ONCE_LIMIT = 15_000

/**
 * The first `name` event whose value passes `test`. Fails after `limit` ms, so
 * an event that never comes fails the test instead of hanging the run.
 * @param {import('node:events').EventEmitter} emitter @param {string} name
 * @param {(value: any) => boolean} [test] @param {number} [limit]
 */
export function once(emitter, name, test = () => true, limit = ONCE_LIMIT) {
  return new Promise((resolve, reject) => {
    const on = (/** @type {any} */ value) => {
      if (!test(value)) return
      emitter.off(name, on)
      clearTimeout(timer)
      resolve(value)
    }
    const timer = setTimeout(() => {
      emitter.off(name, on)
      reject(new Error(`no '${name}' event that passed the test came within ${limit} ms`))
    }, limit)
    emitter.on(name, on)
  })
}
