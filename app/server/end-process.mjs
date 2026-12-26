// How a process Skein started is ended when it does not end by itself: after
// the grace period of a stop, and when the server closes.
//
// On Windows `child.kill()` ends one process. The shells Claude runs its
// commands in, and what they started, go on (measured with claude.exe,
// 2026-12-19), so the whole tree is ended with taskkill. taskkill finds the
// tree by parent ids: the process itself must still run, so nothing may kill it
// first. A process that ended by itself within the grace period and left a
// program behind can no longer be followed to it; that program goes on.
import { execFile, spawnSync } from 'node:child_process'
import path from 'node:path'

const TASKKILL = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe')
const OPTIONS = { windowsHide: true, timeout: 5000 }

/** @typedef {import('node:child_process').ChildProcess} ChildProcess */

/**
 * Only a child that has not ended: Windows gives the id of an ended process to
 * a new one. Until Node has reported the end it keeps the process open, and the
 * id stays taken.
 * @param {ChildProcess} child
 */
const runs = (child) => child.pid !== undefined && child.exitCode === null && child.signalCode === null

/** @param {ChildProcess} child */
const treeArgs = (child) => ['/PID', String(child.pid), '/T', '/F']

/** @param {ChildProcess} child */
function killOne(child) {
  if (!runs(child)) return
  try {
    child.kill()
  } catch {
    // already gone
  }
}

/**
 * End `child` and what it started, without blocking.
 * @param {ChildProcess} child A process this server started.
 */
export function endProcess(child) {
  if (!runs(child)) return
  if (process.platform !== 'win32') return killOne(child)
  execFile(TASKKILL, treeArgs(child), OPTIONS, (error) => {
    if (error) killOne(child)
  })
}

/**
 * The same, finished on return, for a server that is about to exit: the caller
 * ends right after it, and a taskkill still running would end with it.
 * @param {ChildProcess} child A process this server started.
 */
export function endProcessNow(child) {
  if (!runs(child)) return
  if (process.platform === 'win32' && spawnSync(TASKKILL, treeArgs(child), OPTIONS).status === 0) return
  killOne(child)
}
