import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'
import { followEnd } from './follow-end'

export interface StickToBottom {
  /** Attach to the scroll container. It needs no `onScroll`. */
  ref: (scroller: HTMLElement | null) => void
  /** The same element as a ref object, for the minimap. */
  scrollerRef: RefObject<HTMLElement>
}

/**
 * The one scroll-follow of a transcript, for the main pane and the subagent pane.
 * The scroller may mount late or be replaced; each one starts at its end.
 *
 * @param contentKey the domain id of what is shown (session or task). When it
 *   changes, the view goes to the end and follows again.
 */
export function useStickToBottom(contentKey: string | null): StickToBottom {
  const scrollerRef = useRef<HTMLElement | null>(null)
  const follower = useRef<ReturnType<typeof followEnd> | null>(null)

  const ref = useCallback((scroller: HTMLElement | null) => {
    follower.current?.stop()
    follower.current = scroller ? followEnd(scroller) : null
    scrollerRef.current = scroller
  }, [])

  useLayoutEffect(() => {
    follower.current?.restart()
  }, [contentKey])

  return { ref, scrollerRef }
}
