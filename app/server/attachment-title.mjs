// The title of a session whose first prompt had files and no text, kept in that
// session's attachment folder:
//
//   <root>/sessions/<session id>/title.json
//
// The transcript names a file sent as a path note but not an image, and the
// store forgets a file after 30 days, so neither can carry the title. This
// file does: written once before the message goes to the process, removed again
// when the send fails, left alone by the sweep. Its name is not a UUID, so
// nothing that walks the folders takes it for a file.
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { cleanTitle } from '../shared/session-title.mjs'
import { sessionDir, statOf } from './attachment-files.mjs'
import { isUuid } from './attachment-root.mjs'

export const TITLE_FILE = 'title.json'
const MAX_TITLE_BYTES = 8192

const titlePath = (root, sessionId) => path.join(sessionDir(root, sessionId), TITLE_FILE)

/** The stored title; empty when there is none, or it is not sound. */
export async function readTitle(root, sessionId) {
  if (!isUuid(sessionId)) return ''
  const file = titlePath(root, sessionId)
  const stat = await statOf(file)
  if (!stat?.isFile() || stat.size > MAX_TITLE_BYTES) return ''
  try {
    const { title } = JSON.parse(await fs.readFile(file, 'utf8'))
    return typeof title === 'string' ? cleanTitle(title) : ''
  } catch {
    return ''
  }
}

/** Write the title unless one is there. True when this call wrote it. */
export async function writeTitle(root, sessionId, title) {
  if (!isUuid(sessionId) || !title) return false
  try {
    await fs.mkdir(sessionDir(root, sessionId), { recursive: true, mode: 0o700 })
    const options = { flag: 'wx', mode: 0o600, flush: true }
    await fs.writeFile(titlePath(root, sessionId), JSON.stringify({ title }), options)
    return true
  } catch {
    return false
  }
}

/** Remove the title, and the session folder when nothing else is in it. */
export async function removeTitle(root, sessionId) {
  if (!isUuid(sessionId)) return
  await fs.rm(titlePath(root, sessionId), { force: true }).catch(() => {})
  await fs.rmdir(sessionDir(root, sessionId)).catch(() => {})
}
