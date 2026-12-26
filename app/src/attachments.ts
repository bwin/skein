// Browser-side attachment transport and limits.
//
// The renderer never base64-encodes a file: it POSTs raw bytes to the session
// API and keeps the returned id. What is known of the uploaded files is in
// `known-files.ts`, their preview URLs are in `file-previews.ts`.

import {
  MAX_FILE_BYTES,
  MAX_IMAGE_BYTES,
  formatLimit,
  isRasterImageMime,
} from '../shared/attachments.mjs'
import { sessionsApi } from '../shared/routes.mjs'
import { rememberFile, UNKNOWN_FILE, useKnownFiles } from './known-files'
import type { TranscriptAttachment } from './transcript-attachments'

export type AttachmentKind = 'image' | 'file'

export interface UploadedAttachment {
  id: string
  name: string
  mime: string
  size: number
  kind: AttachmentKind
}

/**
 * Display metadata for attachment ids, one entry each. `fileId` lets the chip
 * show the name, the size and the preview once this page knows them.
 */
export function displayAttachments(ids: string[]): TranscriptAttachment[] {
  const { files } = useKnownFiles.getState()
  return ids.map((id) => {
    const file = files[id]
    return {
      id,
      fileId: id,
      kind: file?.kind === 'image' ? 'image' : 'document',
      mime: file?.mime ?? 'application/octet-stream',
      name: file?.name ?? UNKNOWN_FILE,
      size: file?.size ?? null,
    }
  })
}

function isRasterImage(mime: string): boolean {
  return isRasterImageMime(mime)
}

export function attachmentKind(mime: string): AttachmentKind {
  return isRasterImage(mime) ? 'image' : 'file'
}

/**
 * Per-file validation. Count and message-total limits need the current tray, so
 * the composer owns those.
 */
export function fileProblem(file: File): string | null {
  if (file.size === 0) return 'is empty'
  const mime = (file.type || 'application/octet-stream').toLowerCase()
  if (isRasterImage(mime)) {
    if (file.size > MAX_IMAGE_BYTES) {
      return `is larger than ${formatLimit(MAX_IMAGE_BYTES)} (images)`
    }
    return null
  }
  if (file.size > MAX_FILE_BYTES) {
    return `is larger than ${formatLimit(MAX_FILE_BYTES)}`
  }
  return null
}

async function readResponse(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text()
  let parsed: unknown = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = null
  }
  const record =
    parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null

  if (!response.ok) {
    const message =
      record && typeof record.error === 'string'
        ? record.error
        : `attachment upload failed: HTTP ${response.status}`
    throw new Error(message)
  }
  if (!record) throw new Error('attachment upload: response is not JSON')
  return record
}

export async function uploadAttachment(
  file: File,
  signal?: AbortSignal,
): Promise<UploadedAttachment> {
  const response = await fetch(sessionsApi.attachments(), {
    method: 'POST',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      'X-Skein-Filename': encodeURIComponent(file.name || 'attachment'),
    },
    body: file,
    signal,
  })
  const record = await readResponse(response)
  const id = typeof record.id === 'string' ? record.id : ''
  const name = typeof record.name === 'string' ? record.name : file.name
  const mime =
    typeof record.mime === 'string'
      ? record.mime
      : file.type || 'application/octet-stream'
  const size =
    typeof record.size === 'number' && Number.isFinite(record.size)
      ? record.size
      : file.size
  const kind = record.kind === 'image' ? 'image' : 'file'
  if (!id) throw new Error('attachment upload: response carried no id')
  const uploaded: UploadedAttachment = { id, name, mime, size, kind }
  rememberFile(uploaded)
  return uploaded
}
