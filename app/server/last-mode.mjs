// The permission mode a session last ran in, read from its transcript. Claude
// Code writes the mode with every typed prompt; tool results and meta lines
// carry none. A change after which no prompt was sent is not in the transcript,
// so it is not known here.
import { promises as fs } from 'node:fs'
import { parseJsonLine } from './json-lines.mjs'

/** How much is read at a time, from the end of the file backwards. */
export const MODE_CHUNK = 256 * 1024
/**
 * The longest line that is kept to be parsed. The API takes no request above
 * 32 MB, so a longer line is no prompt.
 */
const MAX_LINE = 32 * 1024 * 1024
const NEWLINE = 0x0a
const KEY = 'permissionMode'

/** @param {string} line @returns {string | null} The mode, if it is a main-thread prompt with one. */
function modeOf(line) {
  if (!line.includes(KEY)) return null
  const entry = parseJsonLine(line)
  if (!entry || entry.type !== 'user' || entry.isSidechain === true) return null
  return typeof entry.permissionMode === 'string' && entry.permissionMode ? entry.permissionMode : null
}

/**
 * The mode of the last prompt in lines that are already read.
 * @param {string[]} lines
 * @returns {string | null}
 */
export function lastModeIn(lines) {
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const mode = modeOf(lines[index])
    if (mode) return mode
  }
  return null
}

async function readExactly(handle, start, length) {
  const chunk = Buffer.allocUnsafe(length)
  let filled = 0
  while (filled < length) {
    const { bytesRead } = await handle.read(chunk, filled, length - filled, start + filled)
    if (bytesRead === 0) throw new Error('The file became shorter while it was read.')
    filled += bytesRead
  }
  return chunk
}

/**
 * The mode of the last prompt in the first `size` bytes of a transcript. One
 * turn can write any amount after its prompt, so this reads back until it finds
 * one or reaches the start. Lines are cut as bytes and decoded whole: a
 * character at the border of two chunks stays whole. What is held is one chunk
 * and the line that began before it.
 * @param {string} file
 * @param {number} size
 * @returns {Promise<string | null>} Null when there is none, or a read failed.
 */
export async function lastPromptMode(file, size) {
  let handle
  try {
    handle = await fs.open(file, 'r')
    // The parts of the line whose start is not read yet, in file order.
    let parts = []
    let held = 0
    for (let end = size; end > 0; end -= MODE_CHUNK) {
      const start = Math.max(0, end - MODE_CHUNK)
      const chunk = await readExactly(handle, start, end - start)
      let lineEnd = chunk.length
      while (lineEnd >= 0) {
        const newline = lineEnd === 0 ? -1 : chunk.lastIndexOf(NEWLINE, lineEnd - 1)
        held += lineEnd - newline - 1
        parts = held > MAX_LINE ? [] : [chunk.subarray(newline + 1, lineEnd), ...parts]
        // No newline: the line began before this chunk, or is the first of the file.
        if (newline === -1 && start > 0) break
        const line = Buffer.concat(parts)
        const mode = line.includes(KEY) ? modeOf(line.toString('utf8')) : null
        if (mode) return mode
        parts = []
        held = 0
        lineEnd = newline
      }
    }
    return null
  } catch {
    return null
  } finally {
    await handle?.close().catch(() => {})
  }
}
