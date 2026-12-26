import { useEffect, useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { focusIsLost } from '../../ui/focusable'

interface PromptCaretOptions {
  textareaRef: RefObject<HTMLTextAreaElement | null>
  text: string
  expanded: boolean
  /** The field is disabled. */
  busy: boolean
}

type Caret = { start: number; end: number } | 'end'

function placeCaret(field: HTMLTextAreaElement, caret: Caret) {
  if (caret !== 'end') {
    field.setSelectionRange(caret.start, caret.end)
    return
  }
  field.setSelectionRange(field.value.length, field.value.length)
  // A long prompt is taller than the field.
  field.scrollTop = field.scrollHeight
}

/** Caret and focus of the prompt when its text changes without typing. */
export function usePromptCaret({
  textareaRef,
  text,
  expanded,
  busy,
}: PromptCaretOptions) {
  // Text that was not typed here (a saved draft, a prompt taken back from the
  // queue) starts with the caret at its end, as soon as the field is shown.
  const caretRef = useRef<Caret | null>(text ? 'end' : null)
  useLayoutEffect(() => {
    if (!expanded || !caretRef.current || !textareaRef.current) return
    placeCaret(textareaRef.current, caretRef.current)
    caretRef.current = null
  }, [expanded, text, textareaRef])

  // A field that is disabled loses the focus (a starting session, the first send
  // of a draft). It comes back with the field, unless it went somewhere else.
  // In the commit that disables it, the field still has the focus.
  const refocusRef = useRef(false)
  useLayoutEffect(() => {
    if (busy && document.activeElement === textareaRef.current) {
      refocusRef.current = true
    }
  }, [busy, textareaRef])
  useEffect(() => {
    if (busy || !refocusRef.current) return
    refocusRef.current = false
    if (focusIsLost()) textareaRef.current?.focus({ preventScroll: true })
  }, [busy, textareaRef])

  return {
    /** The text is being replaced. */
    toEnd: () => {
      caretRef.current = 'end'
    },
    /** `removed` characters leave the start of the text, with the next render. */
    shiftBack: (removed: number) => {
      const field = textareaRef.current
      if (!field || removed <= 0) return
      caretRef.current = {
        start: Math.max(0, field.selectionStart - removed),
        end: Math.max(0, field.selectionEnd - removed),
      }
    },
    /** The focus returns to the field once a message has gone. */
    afterSend: () => {
      // The field may have been disabled until the render that follows.
      requestAnimationFrame(() => {
        textareaRef.current?.focus({ preventScroll: true })
        if (textareaRef.current?.disabled) refocusRef.current = true
      })
    },
  }
}
