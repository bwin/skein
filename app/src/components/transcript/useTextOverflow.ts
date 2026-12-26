import { useLayoutEffect, useRef, useState, type RefObject } from 'react'

/**
 * Whether a one-line text is cut by its box, so a narrow transcript counts as
 * truncated even when the text itself was not shortened. `text` is what the
 * element shows. A hidden element has no box: it keeps the last answer.
 */
export function useTextOverflow<T extends HTMLElement>(
  text: string,
): [RefObject<T>, boolean] {
  const ref = useRef<T>(null)
  const [overflows, setOverflows] = useState(false)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    let frame = 0
    const measure = () => {
      frame = 0
      if (element.getClientRects().length === 0) return
      setOverflows(element.scrollWidth > element.clientWidth + 1)
    }
    const schedule = () => {
      if (frame) return
      frame = window.requestAnimationFrame(measure)
    }

    measure()
    const observer = new ResizeObserver(schedule)
    observer.observe(element)
    window.addEventListener('resize', schedule)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', schedule)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [text])

  return [ref, overflows]
}
