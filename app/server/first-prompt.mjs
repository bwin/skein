// The first prompt of a session on disk, as far as the session list needs it:
// its text, or, when it only had files, what is known of their names.
import { parseAttachmentNote, replayName } from '../shared/attachments.mjs'
import { attachmentTitle, cleanTitle } from '../shared/session-title.mjs'
import { parseJsonLine } from './json-lines.mjs'

function looksInternal(text) {
  const trimmed = text.trim()
  if (!trimmed) return true
  return (
    trimmed.startsWith('<') ||
    trimmed.startsWith('Caveat:') ||
    trimmed.startsWith('[Request interrupted')
  )
}

/**
 * What a user message says. The typed text is the first text block that is not
 * an attachment note. A note carries a file's name; an image or document block
 * carries none, so it gets the name the transcript view makes up for it.
 * @param {unknown} content A string or an array of blocks.
 * @returns {{ text: string, files: { name: string, known: boolean }[],
 *   toolResult: boolean }}
 */
export function promptParts(content) {
  if (typeof content === 'string') return { text: content, files: [], toolResult: false }
  const parts = { text: '', files: [], toolResult: false }
  if (!Array.isArray(content)) return parts
  let typed = false
  const counts = { image: 0, document: 0 }
  for (const block of content) {
    if (!block || typeof block !== 'object') continue
    if (block.type === 'tool_result') parts.toolResult = true
    if (block.type === 'text' && typeof block.text === 'string') {
      const note = parseAttachmentNote(block.text)
      if (note) parts.files.push({ name: note.name, known: true })
      else if (!typed) {
        typed = true
        parts.text = block.text
      }
    } else if (block.type === 'image' || block.type === 'document') {
      const name = replayName(block.type, counts[block.type]++, block.source?.media_type)
      parts.files.push({ name, known: false })
    }
  }
  return parts
}

/**
 * The first prompt in `lines`. Internal entries, subagent entries and tool
 * results are not prompts.
 *
 * A first prompt with files and no text is `fileOnly`. When every file has a
 * known name, `text` is the title they make. Otherwise `text` is the next
 * prompt that has some (empty when there is none), and `fallback` is the title
 * made of the invented names.
 * @returns {{ text: string, fileOnly: boolean, fallback: string,
 *   timestamp?: string, cwd?: string } | null}
 */
export function firstUserPrompt(lines) {
  let first = null
  for (const line of lines) {
    const entry = parseJsonLine(line)
    if (!entry || entry.type !== 'user') continue
    if (entry.isSidechain === true || entry.isMeta === true) continue
    const message = entry.message
    if (!message || (message.role && message.role !== 'user')) continue
    const { text, files, toolResult } = promptParts(message.content)
    if (toolResult || (!text.trim() && files.length === 0)) continue
    const at = { timestamp: entry.timestamp, cwd: entry.cwd }
    if (text.trim()) {
      if (looksInternal(text)) continue
      return first
        ? { ...first, text: cleanTitle(text) }
        : { text: cleanTitle(text), fileOnly: false, fallback: '', ...at }
    }
    if (first) continue
    const named = files.every((file) => file.known)
    const title = attachmentTitle(files.map((file) => file.name))
    if (named) return { text: title, fileOnly: true, fallback: title, ...at }
    first = { text: '', fileOnly: true, fallback: title, ...at }
  }
  return first
}
