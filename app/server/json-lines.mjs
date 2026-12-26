// Line handling for JSONL transcripts and CLI stdout. One definition of how a
// line becomes an object, so a changed rule applies to every reader.

/**
 * @param {string} text
 * @returns {string[]} Lines split on `\n` or `\r\n`; nothing is trimmed.
 */
export function splitLines(text) {
  return text.split(/\r?\n/)
}

/**
 * Parse one line that should hold a JSON object.
 * @param {string} line
 * @returns {Record<string, any> | null} `null` for a blank line, noise, a
 *   partial line, or JSON that is not a plain object.
 */
export function parseJsonLine(line) {
  const trimmed = line.trim()
  if (!trimmed || trimmed[0] !== '{') return null
  try {
    const value = JSON.parse(trimmed)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    return value
  } catch {
    return null
  }
}
