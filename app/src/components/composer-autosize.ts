/**
 * Sizes the prompt to its text.
 *
 * The CSS fallback matches `.composer-card .composer-input` (12.5px × 1.55).
 * The height is capped at eight lines; longer prompts scroll inside the card.
 */
const DEFAULT_LINE_HEIGHT = 19.375
const MAX_LINES = 8

export function autosizeComposerInput(
  element: HTMLTextAreaElement | null,
): void {
  if (!element) return
  const cs = getComputedStyle(element)
  const line = parseFloat(cs.lineHeight) || DEFAULT_LINE_HEIGHT
  const max = line * MAX_LINES
  element.style.height = 'auto'
  element.style.overflowY = 'hidden'
  const content = Math.max(element.scrollHeight, line)
  const height = Math.min(content, max)
  element.style.height = `${height}px`
  element.style.overflowY = content > max + 0.5 ? 'auto' : 'hidden'
}
