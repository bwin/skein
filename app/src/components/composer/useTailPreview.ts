import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

/**
 * The longest end of `text` that still fits next to an ellipsis, or null when
 * the whole text fits. Binary search over code points; the text is never
 * reversed.
 */
function fitTail(text: string, width: number, measure: HTMLElement): string | null {
  const widthOf = (value: string) => {
    measure.textContent = value
    return measure.getBoundingClientRect().width
  }
  if (widthOf(text) <= width) return null
  const room = width - widthOf('…') - 1
  if (room <= 0) return ''
  const chars = Array.from(text)
  const last = (count: number) => chars.slice(chars.length - count).join('')
  let low = 0
  let high = chars.length
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (widthOf(last(middle)) <= room) low = middle
    else high = middle - 1
  }
  return last(low)
}

/**
 * The folded bar shows the tail of a long prompt. `text` is null while there is
 * no prompt; `layoutKey` changes when something else takes room in the bar.
 */
export function useTailPreview(
  active: boolean,
  text: string | null,
  layoutKey: string,
) {
  const [tail, setTail] = useState<string | null>(null)
  const hostRef = useRef<HTMLSpanElement | null>(null)
  const measureRef = useRef<HTMLSpanElement | null>(null)

  const update = useCallback(() => {
    const host = hostRef.current
    const measure = measureRef.current
    if (!host || !measure) return
    if (text === null) setTail(null)
    else if (host.clientWidth > 0) setTail(fitTail(text, host.clientWidth, measure))
  }, [text])

  useLayoutEffect(() => {
    if (active) update()
  }, [active, update, layoutKey])

  useEffect(() => {
    const host = hostRef.current
    if (!active || !host) return
    let current = true
    const observer = new ResizeObserver(update)
    observer.observe(host)
    void document.fonts?.ready.then(() => current && update()).catch(() => {})
    return () => {
      current = false
      observer.disconnect()
    }
  }, [active, update])

  return { tail: text === null ? null : tail, hostRef, measureRef }
}
