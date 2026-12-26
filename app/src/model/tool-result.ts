// Message content: its blocks, and the view of one tool result.
import {
  attachmentFromBlock,
  type TranscriptAttachment,
} from '../transcript-attachments'
import type { ApiMessage, ContentBlock, ToolResultBlock } from '../types'
import type { ToolResultView } from './types'
import { toRecord } from './values'

export function contentBlocks(message: ApiMessage | undefined): ContentBlock[] {
  const content = message?.content
  if (Array.isArray(content)) return content
  if (typeof content === 'string') {
    return [{ type: 'text', text: content }]
  }
  return []
}

/**
 * Text only: image blocks are rendered as previews, so they must not leak a
 * `[image]` placeholder into the clamped text body. A string `content` or a
 * raw string summary is kept verbatim.
 */
function toolResultText(block: ToolResultBlock, raw: unknown): string {
  const content = block.content
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((item) =>
        item.type === 'text' && typeof item.text === 'string' ? item.text : '',
      )
      .filter(Boolean)
      .join('\n')
  }
  if (typeof raw === 'string') return raw
  return ''
}

/**
 * The CLI records a tool-result summary as `toolUseResult`; SDK-shaped
 * events carry it as `tool_use_result`. A Read of an image wraps the bytes as
 * `{ type: 'image', file: { base64, type } }`; an inline content block has
 * `{ type: 'image', source: { type: 'base64', media_type, data } }`. Only
 * those two observed shapes are accepted.
 */
function imageBlockFromResultMeta(value: unknown): unknown | null {
  const record = toRecord(value)
  if (!record || record.type !== 'image') return null
  const file = toRecord(record.file)
  if (file) {
    if (typeof file.base64 !== 'string' || !file.base64) return null
    const mime =
      typeof file.type === 'string' && file.type ? file.type : 'image/jpeg'
    return {
      type: 'image',
      source: { type: 'base64', media_type: mime, data: file.base64 },
    }
  }
  return toRecord(record.source) ? record : null
}

/**
 * Image blocks of one tool result. `attachmentFromBlock` registers each
 * preview under a tool-use-scoped id, so the row reads it back through the
 * shared `inlinePreviewFor` map and the model never holds the base64.
 */
function toolResultImages(
  block: ToolResultBlock,
  raw: unknown,
): TranscriptAttachment[] {
  const toolUseId =
    typeof block.tool_use_id === 'string' && block.tool_use_id
      ? block.tool_use_id
      : 'tool-result'
  const images: TranscriptAttachment[] = []
  const content = block.content
  if (Array.isArray(content)) {
    for (const item of content) {
      const record = toRecord(item)
      if (!record || record.type !== 'image') continue
      const image = attachmentFromBlock(
        item,
        `${toolUseId}-result-${images.length}`,
        images.length,
      )
      if (image) images.push(image)
    }
  }

  // The result content is authoritative. The summary object repeats the same
  // bytes, so it is only read when the content carried no image at all.
  if (images.length > 0) return images

  const candidates = Array.isArray(raw) ? raw : [raw]
  for (const candidate of candidates) {
    const imageBlock = imageBlockFromResultMeta(candidate)
    if (!imageBlock) continue
    const image = attachmentFromBlock(
      imageBlock,
      `${toolUseId}-meta-${images.length}`,
      images.length,
    )
    if (image) images.push(image)
  }
  return images
}

export function toolResultView(
  block: ToolResultBlock,
  raw: unknown,
  imageMeta?: unknown,
): ToolResultView {
  const rawRecord = toRecord(raw)
  const status = typeof rawRecord?.status === 'string' ? rawRecord.status : null
  return {
    text: toolResultText(block, raw),
    images: toolResultImages(block, raw ?? imageMeta),
    isError: block.is_error === true,
    status,
    asyncLaunched: status === 'async_launched',
  }
}
