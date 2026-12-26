// The attachment routes under /api/sessions/attachments, and the part of the
// send route that hands files to a session. The caller has already checked that
// the request comes from the app's own page (local-guard.mjs) and turns a
// thrown LiveError into JSON.
import { LiveError } from './live-error.mjs'
import { MAX_LOOKUP_IDS } from '../shared/attachments.mjs'
import { attachmentTitle } from '../shared/session-title.mjs'
import { buildAttachmentContent, filenameFromHeader } from './attachments.mjs'
import { readJson, sendJson } from './http-json.mjs'
import { SESSION_SEGMENTS as SEG } from '../shared/routes.mjs'

const BASE = `/${SEG.attachments}`

function decoded(segment) {
  try {
    return decodeURIComponent(segment)
  } catch {
    // Keep the raw id; the lookup will fail cleanly.
    return segment
  }
}

/**
 * Raw-body upload. Exempt from the JSON content-type rule: the body is file
 * bytes.
 */
async function upload(store, req, res) {
  const entry = await store.add(req, {
    mime: req.headers['content-type'] ?? 'application/octet-stream',
    filename: filenameFromHeader(req.headers['x-skein-filename']),
  })
  const { id, name, mime, size, kind } = entry
  sendJson(res, 200, { id, name, mime, size, kind })
}

async function lookup(store, req, res) {
  const { ids } = await readJson(req)
  if (!Array.isArray(ids)) throw new LiveError('ids must be an array.')
  if (ids.length > MAX_LOOKUP_IDS) {
    throw new LiveError(`At most ${MAX_LOOKUP_IDS} ids per request.`)
  }
  sendJson(res, 200, { attachments: await store.lookup(ids) })
}

/** The only bytes ever served back: an image whose content is that image type. */
async function image(store, id, res) {
  const found = await store.image(id)
  if (!found) throw new LiveError('Unknown image.', 404)
  res.writeHead(200, {
    'Content-Type': found.mime,
    'Content-Length': found.bytes.length,
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
  })
  res.end(found.bytes)
}

async function remove(store, id, res) {
  if (!(await store.remove(id))) throw new LiveError('Unknown attachment.', 404)
  sendJson(res, 200, { ok: true, id })
}

/**
 * Answer an attachment route. False when `pathname` is none.
 * @param {import('./attachments.mjs').AttachmentStore} store
 * @param {string} pathname Below /api/sessions.
 */
export async function handleAttachments(store, req, res, pathname, method) {
  if (pathname !== BASE && !pathname.startsWith(`${BASE}/`)) return false
  const [id, action, ...rest] = pathname.slice(BASE.length + 1).split('/')
  const only = (allowed, what) => {
    if (method === allowed) return true
    sendJson(res, 405, { error: `Use ${allowed} for ${what}.` })
    return false
  }

  if (!id) {
    if (only('POST', BASE)) await upload(store, req, res)
  } else if (action === undefined && id === SEG.lookup) {
    if (only('POST', `${BASE}/${SEG.lookup}`)) await lookup(store, req, res)
  } else if (action === undefined) {
    if (only('DELETE', 'an attachment')) await remove(store, decoded(id), res)
  } else if (action === SEG.image && rest.length === 0) {
    if (only('GET', 'an image')) await image(store, decoded(id), res)
  } else {
    return false
  }
  return true
}

/**
 * Send a message with its files. Bad files are refused before the registry
 * starts anything. The files become the session's own only when its process
 * runs, and go back when the message could not be written, so a refused send
 * can be repeated, here or in another session.
 *
 * A first prompt of files and no text names the session after them. The title
 * is written before the message goes to the process and taken back with the
 * files when the message is refused.
 * @param {import('./attachments.mjs').AttachmentStore} store
 * @param {import('./session-registry.mjs').SessionRegistry} registry
 * @returns {Promise<{ state: object, title?: string }>} `title` is set when this
 *   send named the session.
 */
export async function sendMessage(store, registry, sessionId, { text, attachments }, options) {
  const files = await buildAttachmentContent(store, attachments, sessionId)
  let title = ''
  if (files) {
    await registry.attach(sessionId, options)
    await files.claim()
    const typed = typeof text === 'string' && text.trim() !== ''
    const named = !typed && registry.isFirstPrompt(sessionId) ? attachmentTitle(files.names) : ''
    if (named && (await store.writeTitle(sessionId, named))) title = named
  }
  try {
    const state = await registry.send(sessionId, text, files?.blocks ?? null, options)
    if (title) registry.nameByFiles(sessionId, title)
    void store.touchSession(sessionId).catch(() => {})
    return title ? { state, title } : { state }
  } catch (error) {
    // A LiveError is a refusal from before the write.
    if (error instanceof LiveError) {
      if (title) await store.removeTitle(sessionId)
      await files?.release()
    }
    throw error
  }
}
