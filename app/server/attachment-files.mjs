// One stored attachment is one folder named by its id, with two files in it:
// the bytes (`<id>.<ext>`) and `record.json`. Several servers may share the
// store, so the disk is the only truth:
//
//  - where the folder lies says whether and to which session it was sent;
//  - it moves and goes as a whole, under its lock (attachment-lock.mjs);
//  - the record's modification time is the last use.
//
// A record is data, not trusted: it never names a path, and one that does not
// fit its folder and its file is treated as absent.
import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  MAX_FILE_BYTES,
  STORED_EXTENSIONS,
  isRasterImageMime,
} from '../shared/attachments.mjs'
import { isPlainName, sniffImageMime } from './attachment-checks.mjs'
import { isUuid } from './attachment-root.mjs'

export const RECORD = 'record.json'
const MAX_RECORD_BYTES = 4096
const RENAME_WAITS_MS = [0, 20, 50, 100, 200, 400, 800]
const BUSY = new Set(['EPERM', 'EBUSY', 'EACCES'])

/**
 * @typedef {{ id: string, name: string, mime: string, size: number,
 *   kind: 'image' | 'file', sessionId: string | null, path: string }} StoredFile
 */

export const sessionDir = (root, sessionId) => path.join(root, 'sessions', sessionId)
export const stagingDir = (root) => path.join(root, 'staging')
export const entryDir = (root, sessionId, id) =>
  path.join(sessionId ? sessionDir(root, sessionId) : stagingDir(root), id)
export const storedName = (id, mime) => `${id}${STORED_EXTENSIONS.get(mime) ?? '.bin'}`

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** lstat, so a link or junction is neither a file nor a folder here. */
export async function statOf(file) {
  try {
    return await fs.lstat(file)
  } catch {
    return null
  }
}

const isFolder = async (dir) => (await statOf(dir))?.isDirectory() === true

function validRecord(value, id) {
  if (!value || typeof value !== 'object') return false
  const { name, mime, size, kind } = value
  return (
    value.id === id &&
    isPlainName(name) &&
    typeof mime === 'string' &&
    mime.length <= 200 &&
    Number.isInteger(size) &&
    size > 0 &&
    size <= MAX_FILE_BYTES &&
    kind === (isRasterImageMime(mime) ? 'image' : 'file')
  )
}

/**
 * The entry at one place, or null when it is not there or not sound.
 * @returns {Promise<StoredFile | null>}
 */
export async function readEntry(root, sessionId, id) {
  const dir = entryDir(root, sessionId, id)
  if (sessionId && !(await isFolder(sessionDir(root, sessionId)))) return null
  if (!(await isFolder(dir))) return null
  const recordPath = path.join(dir, RECORD)
  const recordStat = await statOf(recordPath)
  if (!recordStat?.isFile() || recordStat.size > MAX_RECORD_BYTES) return null
  let record
  try {
    record = JSON.parse(await fs.readFile(recordPath, 'utf8'))
  } catch {
    return null
  }
  if (!validRecord(record, id)) return null
  const { name, mime, size, kind } = record
  const file = path.join(dir, storedName(id, mime))
  const stat = await statOf(file)
  if (!stat?.isFile() || stat.size !== size) return null
  return { id, name, mime, size, kind, sessionId, path: file }
}

/** The names of real folders in `dir`; none when it does not exist. */
export async function foldersIn(dir) {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true })
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  } catch {
    return []
  }
}

export const sessionIds = async (root) =>
  (await foldersIn(path.join(root, 'sessions'))).filter(isUuid)

/**
 * Find entries by id wherever they lie. Unknown and malformed ids are absent.
 * @param {string} root
 * @param {unknown[]} ids
 * @param {string | null} [likelySession] Looked at first.
 * @returns {Promise<Map<string, StoredFile>>}
 */
export async function findEntries(root, ids, likelySession = null) {
  const found = new Map()
  const missing = new Set()
  for (const id of new Set(ids)) {
    if (!isUuid(id)) continue
    const entry =
      (likelySession && (await readEntry(root, likelySession, id))) ||
      (await readEntry(root, null, id))
    if (entry) found.set(id, entry)
    else missing.add(id)
  }
  if (missing.size === 0) return found
  const search = async (sessionId) => {
    for (const id of await foldersIn(sessionDir(root, sessionId))) {
      const entry = missing.has(id) ? await readEntry(root, sessionId, id) : null
      if (entry) found.set(id, entry)
    }
  }
  await Promise.all((await sessionIds(root)).map(search))
  return found
}

/** Mark an entry as used now. An entry that just moved or went is no error. */
export async function touchEntry(root, sessionId, id) {
  const now = new Date()
  await fs.utimes(path.join(entryDir(root, sessionId, id), RECORD), now, now).catch(() => {})
}

/**
 * Rename a folder. Windows refuses while anyone has a file in it open (another
 * server's read, a virus scanner), so that is waited out for a moment.
 */
export async function moveFolder(from, to) {
  for (const [attempt, wait] of RENAME_WAITS_MS.entries()) {
    if (wait) await sleep(wait)
    try {
      await fs.rename(from, to)
      return
    } catch (error) {
      if (!BUSY.has(error?.code) || attempt === RENAME_WAITS_MS.length - 1) throw error
    }
  }
}

/** The bytes of an image entry, or null when they are not that image type. */
export async function readImage(entry) {
  try {
    const bytes = await fs.readFile(entry.path)
    return sniffImageMime(bytes.subarray(0, 16)) === entry.mime ? bytes : null
  } catch {
    return null
  }
}
