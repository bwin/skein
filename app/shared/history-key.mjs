// The key a user turn is matched by when disk history is merged with the live
// buffer (decision 12): a locally echoed prompt has a `local-` uuid while the
// disk log stores the same prompt under a real one. The rule is the client's:
// the prompt text without attachment notes, whitespace collapsed; an
// attachment-only turn falls back to `#att:<count>`.
//
// The one implementation: the client (`src/transcript-attachments.ts`) and the
// server (`server/session-registry.mjs`) both import it.
import { ATTACHMENT_NOTE_RE } from './attachments.mjs'

/**
 * @param {unknown} value
 * @returns {Record<string, unknown> | null}
 */
function asRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? /** @type {Record<string, unknown>} */ (value)
    : null
}

/**
 * @param {unknown} text
 * @returns {boolean} True when the text block is a generated file note.
 */
export function isAttachmentNoteText(text) {
  return typeof text === 'string' && ATTACHMENT_NOTE_RE.test(text.trim())
}

/**
 * Prompt text only: attachment notes are metadata, not user words.
 * @param {unknown} content A string or an array of content blocks.
 * @returns {string}
 */
export function promptTextFromContent(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const texts = []
  for (const block of content) {
    const record = asRecord(block)
    if (!record || record.type !== 'text' || typeof record.text !== 'string') continue
    if (isAttachmentNoteText(record.text)) continue
    texts.push(record.text)
  }
  return texts.join('\n')
}

/**
 * @param {unknown} content
 * @returns {number} Image and document blocks plus generated file notes.
 */
export function attachmentCountFromContent(content) {
  if (!Array.isArray(content)) return 0
  let count = 0
  for (const block of content) {
    const record = asRecord(block)
    if (!record) continue
    if (record.type === 'image' || record.type === 'document') count += 1
    else if (record.type === 'text' && isAttachmentNoteText(record.text)) count += 1
  }
  return count
}

/**
 * @param {{ type?: string, message?: { content?: unknown }, skein_attachments?: unknown } | null | undefined} event
 * @returns {string} `''` when the event is not a user turn or has nothing to match on.
 */
export function userEventKey(event) {
  if (!event || event.type !== 'user') return ''
  const text = promptTextFromContent(event.message?.content).trim()
  if (text) return text.replace(/\s+/g, ' ').trim()
  const inlineCount = attachmentCountFromContent(event.message?.content)
  const metaCount = Array.isArray(event.skein_attachments)
    ? event.skein_attachments.length
    : 0
  const count = Math.max(inlineCount, metaCount)
  return count > 0 ? `#att:${count}` : ''
}

/**
 * Which prompt a user line belongs to. The CLI gives every line of one prompt
 * (the prompt, its image line, its tool results) the same `promptId`; two
 * prompts differ. A line of this app's own echo is never part of another one.
 * Old logs have no id: all such lines share `null`.
 * @param {{ promptId?: unknown, skein_local?: unknown, uuid?: unknown } | null | undefined} event
 * @returns {string | null}
 */
export function promptKeyOf(event) {
  if (event?.skein_local === true) return `local:${String(event.uuid ?? '')}`
  return typeof event?.promptId === 'string' && event.promptId ? event.promptId : null
}

/** A separate attachment-only line joins the prompt before it only if it is the same prompt. */
export const samePrompt = (previous, next) => promptKeyOf(previous) === promptKeyOf(next)
