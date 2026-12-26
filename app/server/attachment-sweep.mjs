// Deletes what nobody used for 30 days. Another server may use the same folder
// at the same moment. Its sends and deletions are kept out by the entry's lock;
// a lookup takes no lock, so an entry is first renamed away and then looked at
// again: a use that came in between is seen, and the entry goes back.
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { isUuid } from './attachment-root.mjs'
import {
  RECORD,
  foldersIn,
  moveFolder,
  sessionDir,
  sessionIds,
  stagingDir,
  statOf,
} from './attachment-files.mjs'
import { lockDir, withLock } from './attachment-lock.mjs'

const DAY_MS = 24 * 60 * 60 * 1000
export const SWEEP_EVERY_MS = DAY_MS
const UNUSED_MS = 30 * DAY_MS
/** An upload that wrote nothing for a day has no server any more. */
const DEAD_UPLOAD_MS = DAY_MS
const TRASH = '.trash'
const PART = '.part'

/** The newest change of a folder and the files in it. */
async function newestChange(dir) {
  let newest = (await statOf(dir))?.mtimeMs ?? 0
  for (const name of await fs.readdir(dir).catch(() => [])) {
    newest = Math.max(newest, (await statOf(path.join(dir, name)))?.mtimeMs ?? 0)
  }
  return newest
}

/** Last use; a folder without a record is as old as its newest file. */
async function lastUse(dir) {
  const record = await statOf(path.join(dir, RECORD))
  return record?.isFile() ? record.mtimeMs : newestChange(dir)
}

const isUnused = async (dir) => Date.now() - (await lastUse(dir)) > UNUSED_MS
const remove = (dir) => fs.rm(dir, { recursive: true, force: true, maxRetries: 3 })

async function sweepEntry(root, parent, name) {
  const dir = path.join(parent, name)
  if (name.endsWith(PART)) {
    if (Date.now() - (await newestChange(dir)) > DEAD_UPLOAD_MS) await remove(dir)
    return
  }
  const id = name.endsWith(TRASH) ? name.slice(0, -TRASH.length) : name
  if (name === id && !(await isUnused(dir))) return
  await withLock(root, id, () => discard(parent, id), { wait: false })
}

/** Holds the lock. Also finishes or undoes a deletion that was cut off. */
async function discard(parent, id) {
  const dir = path.join(parent, id)
  const trash = `${dir}${TRASH}`
  if (!(await statOf(trash))) {
    if (!(await isUnused(dir))) return
    await fs.rename(dir, trash)
  }
  if (await isUnused(trash)) await remove(trash)
  else await moveFolder(trash, dir)
}

/** Locks of servers that ended while they held one. */
async function sweepLocks(root) {
  for (const name of await foldersIn(lockDir(root))) {
    const lock = path.join(lockDir(root), name)
    const age = Date.now() - ((await statOf(lock))?.mtimeMs ?? Date.now())
    if (isUuid(name) && age > DAY_MS) await fs.rmdir(lock).catch(() => {})
  }
}

/** Only folders this store made are looked at; anything else stays. */
async function sweepFolder(root, parent, isClosed) {
  for (const name of await foldersIn(parent)) {
    if (isClosed()) return
    if (!isUuid(name.replace(/\.(?:part|trash)$/, ''))) continue
    try {
      await sweepEntry(root, parent, name)
    } catch {
      // In use or already taken by another server. The next sweep looks again.
    }
  }
}

export async function sweepStore(root, isClosed = () => false) {
  await sweepLocks(root)
  await sweepFolder(root, stagingDir(root), isClosed)
  for (const sessionId of await sessionIds(root)) {
    if (isClosed()) return
    const dir = sessionDir(root, sessionId)
    await sweepFolder(root, dir, isClosed)
    // Fails, as it should, while anything is left in it.
    await fs.rmdir(dir).catch(() => {})
  }
}
