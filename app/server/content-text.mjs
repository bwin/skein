// Text out of a message `content` value (a string or an array of blocks).

/**
 * Every text block joined with a newline. A string passes through unchanged.
 * Used for transcript text and the live prompt.
 * @param {unknown} content
 * @returns {string}
 */
export function allTextOf(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n')
}
