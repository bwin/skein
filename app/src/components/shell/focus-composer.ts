/**
 * Focus the prompt without typing anything. A compact card hides the full
 * layer until its own focus handler expands it, so that case hands focus to the
 * compact button first and moves into the textarea once the layer is visible.
 */
export function focusComposerPrompt(): boolean {
  const field = document.querySelector<HTMLTextAreaElement>('.composer-input')
  if (!field || field.disabled || field.readOnly) return false

  const placeCaretAtEnd = () => {
    const end = field.value.length
    field.setSelectionRange(end, end)
  }

  field.focus({ preventScroll: true })
  if (document.activeElement === field) {
    placeCaretAtEnd()
    return true
  }

  const compact = field
    .closest('.composer-card')
    ?.querySelector<HTMLElement>('.composer-mini')
  if (!compact) return false
  compact.focus({ preventScroll: true })
  const focused = document.activeElement === compact
  if (!focused) return false
  requestAnimationFrame(() => {
    field.focus({ preventScroll: true })
    if (document.activeElement === field) placeCaretAtEnd()
  })
  return true
}
