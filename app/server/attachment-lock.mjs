// One lock per attachment, shared by every server on the folder. Whoever moves
// or deletes an entry holds it. Renaming alone does not decide between two
// servers: on Windows two renames of one folder at the same moment both report
// success, and the folder ends up where the later one put it.
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { LiveError } from './live-error.mjs'

const RETRY_MS = 20
const WAIT_MS = 15_000
/** No holder takes this long; its server is gone. */
const STALE_MS = 10_000
/** Windows answers EPERM for a folder that is just being deleted. */
const HELD = new Set(['EEXIST', 'EPERM', 'EACCES', 'EBUSY'])

export const lockDir = (root) => path.join(root, 'locks')

async function take(lock) {
  try {
    await fs.mkdir(lock)
    return true
  } catch (error) {
    if (!HELD.has(error?.code)) throw error
    return false
  }
}

async function dropWhenStale(lock) {
  const stat = await fs.lstat(lock).catch(() => null)
  if (stat && Date.now() - stat.mtimeMs > STALE_MS) await fs.rmdir(lock).catch(() => {})
}

/**
 * Run `work` while holding the lock of `id`. With `wait: false` a held lock is
 * not waited for, and the result is undefined.
 * @template T
 * @param {string} root
 * @param {string} id A checked attachment id.
 * @param {() => Promise<T>} work
 * @param {{ wait?: boolean }} [options]
 * @returns {Promise<T | undefined>}
 */
export async function withLock(root, id, work, { wait = true } = {}) {
  const lock = path.join(lockDir(root), id)
  await fs.mkdir(lockDir(root), { recursive: true, mode: 0o700 })
  const deadline = Date.now() + WAIT_MS
  while (!(await take(lock))) {
    await dropWhenStale(lock)
    if (!wait) return undefined
    if (Date.now() > deadline) throw new LiveError('The attachment is in use. Try again.', 503)
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
  }
  try {
    return await work()
  } finally {
    await fs.rmdir(lock).catch(() => {})
  }
}
