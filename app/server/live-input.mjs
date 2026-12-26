// What may be written to a session's stdin: user turns and task ids.
import { LiveError } from './live-error.mjs'
import { RASTER_IMAGE_MIMES } from '../shared/attachments.mjs'

const MAX_TASK_ID = 200

/**
 * The CLI silently drops a malformed user frame, so every block is checked
 * before anything is written to stdin. Only the shapes Skein emits (text and
 * inline-base64 raster images) are accepted.
 * @param {unknown} content
 */
export function validateUserContent(content) {
  if (!Array.isArray(content) || content.length === 0) {
    throw new LiveError('Turn content is empty.')
  }
  for (const block of content) {
    if (!block || typeof block !== 'object' || Array.isArray(block)) {
      throw new LiveError('Turn content block is malformed.')
    }
    if (block.type === 'text') {
      if (typeof block.text !== 'string') {
        throw new LiveError('Text content block is malformed.')
      }
      continue
    }
    if (block.type === 'image') {
      const source = block.source
      if (
        !source ||
        typeof source !== 'object' ||
        source.type !== 'base64' ||
        !RASTER_IMAGE_MIMES.has(source.media_type) ||
        typeof source.data !== 'string' ||
        !source.data
      ) {
        throw new LiveError('Image content block is malformed.')
      }
      continue
    }
    throw new LiveError(`Unsupported content block: ${String(block.type)}`)
  }
}

/**
 * Stop task ids are opaque to us. The CLI only requires a string; the URL
 * route additionally needs one path segment, so reject empty, oversized and
 * control/separator characters rather than guessing an id format.
 * @param {unknown} value
 */
export function normalizeTaskId(value) {
  if (typeof value !== 'string') {
    throw new LiveError('Task id must be a string.')
  }
  const taskId = value.trim()
  if (!taskId) throw new LiveError('Task id is empty.')
  if (taskId.length > MAX_TASK_ID) {
    throw new LiveError(`Task id is longer than ${MAX_TASK_ID} characters.`)
  }
  if (/[\u0000-\u001f\u007f/\\]/.test(taskId)) {
    throw new LiveError('Task id is malformed.')
  }
  return taskId
}
