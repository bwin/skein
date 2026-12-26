import { useLayoutEffect, useRef } from 'react'
import type { FocusEvent, RefObject } from 'react'
import { focusIsLost } from '../../ui/focusable'

/**
 * Keyboard focus in the rows. A row that changes its group takes the focus along.
 * When the focused button goes away or is disabled (its row is sent, fails or is
 * removed), the focus goes to the queue's toggle instead of getting lost.
 */
export function useQueueFocus(toggleRef: RefObject<HTMLElement | null>) {
  const insideRef = useRef(false)
  useLayoutEffect(() => {
    if (!insideRef.current) return
    if (focusIsLost() || document.activeElement?.matches(':disabled')) {
      // A removed element reports no blur, so the rows are left here.
      insideRef.current = false
      toggleRef.current?.focus({ preventScroll: true })
    }
  })
  return {
    onFocus: () => {
      insideRef.current = true
    },
    onBlur: ({ currentTarget, relatedTarget }: FocusEvent) => {
      insideRef.current = currentTarget.contains(relatedTarget as Node | null)
    },
  }
}
