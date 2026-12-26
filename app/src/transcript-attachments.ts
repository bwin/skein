// Shared attachment view model for the transcript and composer.
//
// Imported JSONL is normalized by session-loader.mjs into `skein_attachments`
// on the user event; the live optimistic path writes the same shape. This
// module is the single parser for raw content blocks, so the model, the
// optimistic echo and the strip agree on names, sizes and preview sources.
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  MAX_INLINE_PREVIEW_BASE64,
  PREVIEW_URL_RE,
  RASTER_REPLAY_MIME_RE,
  mimeForName,
  parseAttachmentNote,
  replayName,
} from '../shared/attachments.mjs'
import { toRecord as asRecord } from './model/values'

// The key that matches a user turn between disk history and the live buffer is
// shared with the server (decision 12). An attachment note is a text block the
// server writes so the agent can read the file; it is not a user's words.
export {
  attachmentCountFromContent,
  isAttachmentNoteText,
  promptTextFromContent,
  userEventKey,
} from '../shared/history-key.mjs'
export { asRecord }

export type TranscriptAttachmentKind = 'image' | 'document' | 'other'

export interface TranscriptAttachment {
  id: string
  kind: TranscriptAttachmentKind
  mime: string
  name: string
  size: number | null
  width?: number | null
  height?: number | null
  /** The id on the server, on files this page uploaded or keeps in a queue. */
  fileId?: string
  previewUrl?: string
  /** Generic-file note: the absolute path the agent's Read tool will open. */
  path?: string
}

/** Above `MAX_INLINE_PREVIEW_BASE64`, keep the chip but skip the thumbnail. */
const MAX_INLINE_PREVIEWS = 500

// Reload previews stay out of the model: the loader's base64 is registered by
// id and the attachment carries only the compact metadata. The map holds the
// same string the event already references, not a decoded copy.
const inlinePreviews = new Map<string, { mime: string; base64: string }>()

function registerInlinePreview(
  id: string,
  mime: string,
  base64: string,
): void {
  if (!id || !base64 || !RASTER_REPLAY_MIME_RE.test(mime)) return
  if (base64.length > MAX_INLINE_PREVIEW_BASE64) return
  if (!inlinePreviews.has(id) && inlinePreviews.size >= MAX_INLINE_PREVIEWS) {
    const oldest = inlinePreviews.keys().next().value
    if (oldest) inlinePreviews.delete(oldest)
  }
  inlinePreviews.set(id, { mime, base64 })
}

export function inlinePreviewFor(id: string): string | undefined {
  const entry = inlinePreviews.get(id)
  return entry ? `data:${entry.mime};base64,${entry.base64}` : undefined
}

function base64ByteLength(value: string): number {
  const clean = value.replace(/\s+/g, '')
  if (!clean) return 0
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding)
}

function utf8ByteLength(value: string): number {
  let bytes = 0
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4
  }
  return bytes
}

export function attachmentFromNote(
  value: string,
  id: string,
): TranscriptAttachment | null {
  const parsed = parseAttachmentNote(value)
  if (!parsed) return null
  const { name, path: filePath } = parsed
  if (!name || !filePath) return null
  const byName = mimeForName(name)
  return {
    id: `${id}-note`,
    kind: 'document',
    mime:
      byName !== 'application/octet-stream'
        ? byName
        : mimeForName(filePath),
    name,
    size: null,
    path: filePath,
  }
}

export function attachmentFromBlock(
  block: unknown,
  id: string,
  ordinal: number,
): TranscriptAttachment | null {
  const record = asRecord(block)
  if (!record) return null

  if (record.type === 'image') {
    const source = asRecord(record.source)
    if (
      !source ||
      source.type !== 'base64' ||
      typeof source.data !== 'string' ||
      !source.data
    ) {
      return null
    }
    const mime =
      typeof source.media_type === 'string'
        ? source.media_type.toLowerCase()
        : 'image/png'
    if (!RASTER_REPLAY_MIME_RE.test(mime)) return null
    const attachmentId = `${id}-image`
    registerInlinePreview(attachmentId, mime, source.data)
    return {
      id: attachmentId,
      kind: 'image',
      mime,
      name: replayName('image', ordinal, mime),
      size: base64ByteLength(source.data),
    }
  }

  if (record.type === 'document') {
    const source = asRecord(record.source)
    if (!source) return null
    const mime =
      typeof source.media_type === 'string' && source.media_type
        ? source.media_type
        : 'application/octet-stream'
    const name = replayName('document', ordinal, mime)
    if (source.type === 'base64' && typeof source.data === 'string') {
      return {
        id: `${id}-document`,
        kind: 'document',
        mime,
        name,
        size: base64ByteLength(source.data),
      }
    }
    if (source.type === 'text' && typeof source.data === 'string') {
      return {
        id: `${id}-document`,
        kind: 'document',
        mime,
        name,
        size: utf8ByteLength(source.data),
      }
    }
    if (source.type === 'url' && typeof source.url === 'string') {
      const base = source.url.split(/[?#]/)[0]?.split('/').pop() ?? ''
      return {
        id: `${id}-document`,
        kind: 'document',
        mime,
        name: base || name,
        size: null,
      }
    }
  }

  return null
}

/** Validate `skein_attachments` from the loader or the optimistic event. */
export function normalizeAttachmentMeta(
  value: unknown,
  fallbackPrefix = 'attachment',
): TranscriptAttachment[] {
  if (!Array.isArray(value)) return []
  const out: TranscriptAttachment[] = []
  const seen = new Set<string>()

  for (let index = 0; index < value.length; index += 1) {
    if (out.length >= MAX_ATTACHMENTS_PER_MESSAGE) break
    const record = asRecord(value[index])
    if (!record) continue

    const rawKind = typeof record.kind === 'string' ? record.kind : ''
    const kind: TranscriptAttachmentKind =
      rawKind === 'image'
        ? 'image'
        : rawKind === 'document' || rawKind === 'file'
          ? 'document'
          : 'other'
    const mime =
      typeof record.mime === 'string' && record.mime
        ? record.mime
        : kind === 'image'
          ? 'image/png'
          : 'application/octet-stream'
    const name =
      typeof record.name === 'string' && record.name
        ? record.name
        : `${kind}-${index + 1}`
    const id =
      typeof record.id === 'string' && record.id
        ? record.id
        : `${fallbackPrefix}-${index}`
    if (seen.has(id)) continue
    seen.add(id)

    const size =
      typeof record.size === 'number' &&
      Number.isFinite(record.size) &&
      record.size >= 0
        ? record.size
        : null
    const width =
      typeof record.width === 'number' &&
      Number.isFinite(record.width) &&
      record.width > 0
        ? record.width
        : null
    const height =
      typeof record.height === 'number' &&
      Number.isFinite(record.height) &&
      record.height > 0
        ? record.height
        : null
    const previewUrl =
      typeof record.previewUrl === 'string' &&
      PREVIEW_URL_RE.test(record.previewUrl)
        ? record.previewUrl
        : undefined
    const inlineBase64 =
      typeof record.inlineBase64 === 'string' && record.inlineBase64
        ? record.inlineBase64
        : undefined
    const path =
      typeof record.path === 'string' && record.path ? record.path : undefined

    const fileId = typeof record.fileId === 'string' ? record.fileId : undefined

    if (inlineBase64) registerInlinePreview(id, mime, inlineBase64)

    out.push({
      id,
      kind,
      mime,
      name,
      size,
      width,
      height,
      ...(previewUrl ? { previewUrl } : {}),
      ...(path ? { path } : {}),
      ...(fileId ? { fileId } : {}),
    })
  }

  return out
}
