import {
  useLayoutEffect,
  useRef,
  useState,
  type MutableRefObject,
  type RefObject,
} from 'react'
import { HOOK } from './classify'
import { findEntryList, readMetrics } from './measure'
import { sameMetrics } from './same-metrics'
import { EMPTY_METRICS, type MinimapMetrics } from './types'

/**
 * Attribute changes that can move or recolour a block. `data-revealed` on a turn
 * footer is left out on purpose: the hover reveal changes no geometry.
 */
const WATCHED_ATTRIBUTES = [
  'class',
  'style',
  'aria-expanded',
  'data-mm-status',
  'data-block-open',
  'data-compaction-post',
  'data-compaction-pre',
  'data-compaction-trigger',
  'data-compaction-duration',
  'hidden',
]

/** Every transcript box whose own resize can move the map. */
function measuredBoxes(transcript: HTMLElement): Element[] {
  const list = findEntryList(transcript)
  // The half-turn body has no box of its own; its children need their own
  // ResizeObserver coverage.
  const turnBodies = list ? Array.from(list.querySelectorAll(HOOK.turnBody)) : []
  return [
    transcript,
    ...(list ? [list, ...Array.from(list.children)] : []),
    ...turnBodies.flatMap((body) => Array.from(body.children)),
    ...Array.from(
      transcript.querySelectorAll(
        `${HOOK.taskBody}, ${HOOK.groupBoxes}, ${HOOK.attachment}, ${HOOK.handback}`,
      ),
    ),
  ]
}

/**
 * Measure the real transcript blocks. A branch or tool-result disclosure
 * changes the DOM without a model change, so every top-level block, every task
 * body and every attachment chip is size-observed, and the transcript subtree
 * is watched for insertions and for the attributes above.
 *
 * `onUnchanged` runs when a measurement would draw the same map: a scroll may
 * still have moved the viewport. It must be stable.
 */
export function useMinimapMetrics({
  scrollerRef,
  trackRef,
  surfaceRef,
  onUnchanged,
}: {
  scrollerRef: RefObject<HTMLElement>
  trackRef: RefObject<HTMLElement>
  surfaceRef: RefObject<HTMLElement>
  onUnchanged: (scrollTop: number) => void
}): { metrics: MinimapMetrics; metricsRef: MutableRefObject<MinimapMetrics> } {
  const metricsRef = useRef(EMPTY_METRICS)
  const [metrics, setMetrics] = useState(EMPTY_METRICS)

  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    const track = trackRef.current
    if (!scroller || !track) return

    let cancelled = false
    const observed = new Set<Element>()
    const measure = () => {
      if (cancelled) return
      syncObserved()
      const next = readMetrics(scroller, track, surfaceRef.current)
      if (sameMetrics(metricsRef.current, next)) {
        onUnchanged(scroller.scrollTop)
        return
      }
      metricsRef.current = next
      setMetrics(next)
    }
    const observer = new ResizeObserver(measure)
    const observe = (element: Element) => {
      if (observed.has(element)) return
      observed.add(element)
      observer.observe(element)
    }
    const syncObserved = () => {
      for (const element of observed) {
        if (element.isConnected) continue
        observer.unobserve(element)
        observed.delete(element)
      }
      const transcript = scroller.querySelector<HTMLElement>(HOOK.transcript)
      if (transcript) measuredBoxes(transcript).forEach(observe)
    }

    observe(scroller)
    observe(track)
    measure()

    // A font swap can re-wrap assistant prose and change the tick rects.
    void document.fonts?.ready.then(measure)

    const mutation = new MutationObserver(measure)
    mutation.observe(scroller, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: WATCHED_ATTRIBUTES,
    })

    return () => {
      cancelled = true
      observer.disconnect()
      mutation.disconnect()
      observed.clear()
    }
  }, [scrollerRef, trackRef, surfaceRef, onUnchanged])

  return { metrics, metricsRef }
}
