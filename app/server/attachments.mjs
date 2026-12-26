// The attachment store of the loopback session API.
//
// Raw bytes arrive on POST /api/sessions/attachments and are kept in the
// user's application data folder (attachment-root.mjs) until they are removed
// or nobody used them for 30 days. The browser only keeps an opaque id. At send
// time the ids become CLI content blocks: verified raster images travel inline
// as base64, everything else stays on disk and is named by absolute path so the
// agent's Read tool can open it.
//
// Several servers may share the folder, so nothing is cached here: every answer
// is read from disk (attachment-files.mjs).
import { randomUUID } from 'node:crypto'
import { createWriteStream, promises as fs } from 'node:fs'
import { once } from 'node:events'
import path from 'node:path'
import { finished } from 'node:stream/promises'
import { LiveError } from './live-error.mjs'
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  MAX_FILE_BYTES,
  MAX_IMAGE_BYTES,
  MAX_INLINE_IMAGE_BYTES,
  RASTER_IMAGES,
  formatAttachmentNote,
  formatLimit,
  isRasterImageMime,
} from '../shared/attachments.mjs'
import { normalizeMime, sanitizeFilename, sniffImageMime } from './attachment-checks.mjs'
import {
  RECORD,
  entryDir,
  findEntries,
  foldersIn,
  moveFolder,
  readEntry,
  readImage,
  sessionDir,
  stagingDir,
  storedName,
  touchEntry,
} from './attachment-files.mjs'
import { withLock } from './attachment-lock.mjs'
import { attachmentsRoot, isUuid, readRuleArgs, realRoot } from './attachment-root.mjs'
import { SWEEP_EVERY_MS, sweepStore } from './attachment-sweep.mjs'
import { readTitle, removeTitle, writeTitle } from './attachment-title.mjs'

export { filenameFromHeader, sanitizeFilename, sniffImageMime } from './attachment-checks.mjs'

const HEAD_BYTES = 16

export class AttachmentError extends LiveError {
  constructor(message, statusCode, code) {
    super(message, statusCode)
    this.name = 'AttachmentError'
    this.code = code
  }
}

const unknownAttachment = (id) =>
  new AttachmentError(`Unknown attachment: ${id}`, 400, 'attachment_unknown')
const otherSession = (name) =>
  new AttachmentError(
    `"${name}" was already sent to another session. Attach it again here.`,
    409,
    'attachment_other_session',
  )

/** Open a new file and wait for it, so an open failure comes before the body. */
async function openNew(file) {
  const out = createWriteStream(file, { flags: 'wx', mode: 0o600, flush: true })
  // Keep a write error from becoming an unhandled stream error before
  // finished() attaches its own listener.
  out.on('error', () => {})
  await once(out, 'open')
  return out
}

/**
 * Stream a body into `out` with a hard byte cap. The body is consumed to the
 * end even when the cap is passed, so the client can read the 413 instead of
 * seeing a connection reset.
 */
async function writeCapped(req, out, limit) {
  let head = Buffer.alloc(0)
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) continue
    if (head.length < HEAD_BYTES) {
      head = Buffer.concat([head, chunk.subarray(0, HEAD_BYTES - head.length)])
    }
    if (!out.write(chunk)) await once(out, 'drain')
  }
  return { head, size }
}

function checkBody({ head, size }, limit, imageMime) {
  if (size > limit) {
    const what = imageMime ? 'Images' : 'Files'
    throw new LiveError(`${what} are limited to ${formatLimit(limit)}.`, 413)
  }
  if (size === 0) throw new LiveError('Attachment is empty.')
  if (imageMime && sniffImageMime(head) !== imageMime) {
    const label = RASTER_IMAGES.find((item) => item.mime === imageMime)?.label ?? 'image'
    throw new LiveError(`The bytes are not a valid ${label} image.`)
  }
}

export class AttachmentStore {
  /** @param {{ root?: string }} [options] */
  constructor(options = {}) {
    this.root = path.resolve(options.root || attachmentsRoot())
    this.closed = false
    /** The sweep that runs now or ran last. */
    this.sweeping = this.sweep()
    this.timer = setInterval(() => {
      this.sweeping = this.sweep()
    }, SWEEP_EVERY_MS)
    this.timer.unref()
  }

  /** Delete what was unused for 30 days. Never rejects. */
  sweep() {
    return sweepStore(realRoot(this.root), () => this.closed).catch((error) => {
      console.error('[attachments] cleaning up failed', error)
    })
  }

  /**
   * Keep one request body. It becomes visible, record and all, with a rename.
   * @param {import('node:stream').Readable} req
   * @param {{ mime?: string, filename?: string }} [options]
   */
  async add(req, { mime, filename } = {}) {
    if (this.closed) throw new LiveError('The attachment store is closed.', 500)
    const declared = normalizeMime(mime)
    const imageMime = isRasterImageMime(declared) ? declared : null
    const limit = imageMime ? MAX_IMAGE_BYTES : MAX_FILE_BYTES
    const id = randomUUID()
    const root = realRoot(this.root)
    const part = path.join(stagingDir(root), `${id}.part`)
    try {
      await fs.mkdir(part, { recursive: true, mode: 0o700 })
    } catch {
      throw new LiveError('Could not prepare the attachment store.', 500)
    }

    let out = null
    try {
      out = await openNew(path.join(part, storedName(id, declared)))
      const body = await writeCapped(req, out, limit)
      checkBody(body, limit, imageMime)
      out.end()
      await finished(out)
      const record = {
        id,
        name: sanitizeFilename(filename),
        mime: declared,
        size: body.size,
        kind: imageMime ? 'image' : 'file',
      }
      const options = { flag: 'wx', mode: 0o600, flush: true }
      await fs.writeFile(path.join(part, RECORD), JSON.stringify(record), options)
      await moveFolder(part, entryDir(root, null, id))
      const entry = await readEntry(root, null, id)
      if (!entry) throw new Error('the stored file cannot be read back')
      return entry
    } catch (error) {
      if (out && !out.closed) {
        out.destroy()
        await once(out, 'close').catch(() => {})
      }
      await fs.rm(part, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
      if (error instanceof LiveError) throw error
      // The folder vanished, the disk is full, or the client went away. Report
      // the condition, not the path.
      throw new LiveError('Could not save the attachment. Try again.', 500)
    }
  }

  /** Entries by id, marked as used now. Unknown ids are absent. */
  async find(ids, likelySession = null) {
    const root = realRoot(this.root)
    const found = await findEntries(root, ids, likelySession)
    await Promise.all([...found.values()].map((e) => touchEntry(root, e.sessionId, e.id)))
    return found
  }

  /** What the page may know about these ids, in their order; never a path. */
  async lookup(ids) {
    const found = await this.find(ids)
    return [...new Set(ids)].flatMap((id) => {
      const entry = found.get(id)
      if (!entry) return []
      const { name, mime, size, kind, sessionId } = entry
      return [{ id, name, mime, size, kind, sessionId }]
    })
  }

  /** The bytes of a raster image, or null for anything else. */
  async image(id) {
    const entry = (await this.find([id])).get(id)
    const bytes = entry?.kind === 'image' ? await readImage(entry) : null
    return entry && bytes ? { mime: entry.mime, bytes } : null
  }

  /** Delete one file, sent or not. */
  async remove(id) {
    const root = realRoot(this.root)
    if (!(await findEntries(root, [id])).has(id)) return false
    return withLock(root, id, async () => {
      const entry = (await findEntries(root, [id])).get(id)
      if (!entry) return false
      const dir = entryDir(root, entry.sessionId, id)
      // Without its record the entry is gone for everyone, whatever follows.
      await fs.rm(path.join(dir, RECORD), { force: true })
      await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
      return true
    })
  }

  /** The place a file has once `sessionId` owns it. */
  pathIn(sessionId, entry) {
    return path.join(
      entryDir(realRoot(this.root), sessionId, entry.id),
      storedName(entry.id, entry.mime),
    )
  }

  /**
   * Make one file the session's own. Returns whether this call moved it: a
   * second send in the same session finds it there.
   */
  async claim(id, sessionId) {
    const root = realRoot(this.root)
    return withLock(root, id, async () => {
      const entry = (await this.find([id], sessionId)).get(id)
      if (!entry) throw unknownAttachment(id)
      if (entry.sessionId === sessionId) return false
      if (entry.sessionId) throw otherSession(entry.name)
      const move = async () => {
        await fs.mkdir(sessionDir(root, sessionId), { recursive: true, mode: 0o700 })
        await moveFolder(entryDir(root, null, id), entryDir(root, sessionId, id))
      }
      try {
        // Once more when a sweep removed the still empty session folder.
        await move().catch((error) => (error?.code === 'ENOENT' ? move() : Promise.reject(error)))
      } catch {
        throw new LiveError(`Could not hand over "${entry.name}". Try again.`, 500)
      }
      return true
    })
  }

  /** Undo a claim: the message never reached Claude. Never rejects. */
  async release(id, sessionId) {
    const root = realRoot(this.root)
    await withLock(root, id, () =>
      moveFolder(entryDir(root, sessionId, id), entryDir(root, null, id)),
    ).catch(() => {})
    await fs.rmdir(sessionDir(root, sessionId)).catch(() => {})
  }

  /** A message to a session is a use of every file it was ever sent. */
  async touchSession(sessionId) {
    if (!isUuid(sessionId)) return
    const root = realRoot(this.root)
    const ids = (await foldersIn(sessionDir(root, sessionId))).filter(isUuid)
    await Promise.all(ids.map((id) => touchEntry(root, sessionId, id)))
  }

  /** The title of a session whose first prompt had only files; see attachment-title.mjs. */
  readTitle(sessionId) {
    return readTitle(realRoot(this.root), sessionId)
  }

  /** Write it unless it is there. True when this call wrote it. */
  writeTitle(sessionId, title) {
    return writeTitle(realRoot(this.root), sessionId, title)
  }

  removeTitle(sessionId) {
    return removeTitle(realRoot(this.root), sessionId)
  }

  /** CLI arguments that let one process read its own session's files. */
  readRuleArgs(sessionId) {
    return readRuleArgs(realRoot(this.root), sessionId)
  }

  /** Stop cleaning up and refuse uploads. The files stay. */
  close() {
    this.closed = true
    clearInterval(this.timer)
  }
}

function checkIds(ids) {
  if (!Array.isArray(ids)) {
    throw new LiveError('attachments must be an array of ids.')
  }
  if (ids.length > MAX_ATTACHMENTS_PER_MESSAGE) {
    throw new LiveError(
      `A message can carry at most ${MAX_ATTACHMENTS_PER_MESSAGE} attachments.`,
    )
  }
  for (const id of ids) {
    if (typeof id !== 'string' || !id || id.length > 100) {
      throw new LiveError('Attachment ids must be strings.')
    }
  }
}

async function imageBlock(entry) {
  const bytes = await readImage(entry)
  if (!bytes) throw new LiveError(`Attachment is no longer available: ${entry.id}`)
  return {
    type: 'image',
    source: { type: 'base64', media_type: entry.mime, data: bytes.toString('base64') },
  }
}

/**
 * Prepare the files of a message to one session. Images become inline image
 * blocks (total decoded bytes capped before base64); generic files become a
 * text note with the absolute path they have once the session owns them. Order
 * is preserved. Null without files.
 *
 * `names` are the files' names in order, for a title.
 *
 * Throws on a bad id, a file of another session, an oversized image set or a
 * file that disappeared, before anything is moved or started. The caller calls
 * `claim()` right before the message is written, and `release()` when it was
 * not: then a retry, here or in another session, finds the files unsent.
 *
 * @param {AttachmentStore} store
 * @param {unknown} ids
 * @param {string} sessionId
 */
export async function buildAttachmentContent(store, ids, sessionId) {
  if (ids === undefined || ids === null) return null
  checkIds(ids)
  const list = /** @type {string[]} */ (ids)
  if (list.length === 0) return null
  if (!isUuid(sessionId)) {
    throw new LiveError('This session cannot take attachments: its id is not a UUID.')
  }

  const found = await store.find(list, sessionId)
  const entries = list.map((id) => {
    const entry = found.get(id)
    if (!entry) throw unknownAttachment(id)
    if (entry.sessionId && entry.sessionId !== sessionId) throw otherSession(entry.name)
    return entry
  })
  const imageBytes = entries.reduce((sum, e) => sum + (e.kind === 'image' ? e.size : 0), 0)
  if (imageBytes > MAX_INLINE_IMAGE_BYTES) {
    throw new LiveError(
      `Inline images are limited to ${formatLimit(MAX_INLINE_IMAGE_BYTES)} per message.`,
      413,
    )
  }

  // No generic file block exists on the CLI wire. The path note is the uniform
  // route for every type the agent's Read tool can open.
  const blocks = []
  for (const entry of entries) {
    blocks.push(
      entry.kind === 'image'
        ? await imageBlock(entry)
        : { type: 'text', text: formatAttachmentNote(entry.name, store.pathIn(sessionId, entry)) },
    )
  }

  const moved = []
  const release = async () => {
    for (const id of moved.splice(0)) await store.release(id, sessionId)
  }
  const claim = async () => {
    try {
      for (const id of new Set(list)) {
        if (await store.claim(id, sessionId)) moved.push(id)
      }
    } catch (error) {
      await release()
      throw error
    }
  }
  return { blocks, names: entries.map((entry) => entry.name), claim, release }
}
