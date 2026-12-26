import { useCallback, useLayoutEffect, useRef } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { tabbableIn } from '../../ui/focusable'

interface ContextRingOptions {
  /** False when the usage is not tracked: no ring and no slots. */
  shown: boolean
  expanded: boolean
  /** The prompt takes no focus, so the ring may be the card's first stop. */
  promptDisabled: boolean
  compactLayerRef: RefObject<HTMLElement | null>
  fullLayerRef: RefObject<HTMLElement | null>
}

/** The controls of the open card right before and right after the ring's slot. */
function slotNeighbours(layer: HTMLElement, slot: HTMLElement) {
  const stops = tabbableIn(layer)
  const next = stops.findIndex(
    (stop) =>
      slot.compareDocumentPosition(stop) & Node.DOCUMENT_POSITION_FOLLOWING,
  )
  return next < 0
    ? { before: stops.at(-1), after: undefined }
    : { before: stops[next - 1], after: stops[next] }
}

/**
 * The context ring is one node beside the two layers. It lies over the empty
 * slot of the layer that shows; CSS slides it there while the card folds.
 */
export function useContextRing({
  shown,
  expanded,
  promptDisabled,
  compactLayerRef,
  fullLayerRef,
}: ContextRingOptions) {
  const ringRef = useRef<HTMLDivElement>(null)
  const barSlotRef = useRef<HTMLSpanElement>(null)
  const rowSlotRef = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const layer = (expanded ? fullLayerRef : compactLayerRef).current
    const slot = (expanded ? rowSlotRef : barSlotRef).current
    const host = slot?.parentElement
    if (!shown || !layer || !slot || !host) return
    // Relative to the layer, which shares its bottom edge with the card: so a
    // changing card height or the layer's own transition does not matter.
    const place = () => {
      const ring = ringRef.current
      if (!ring) return
      const from = layer.getBoundingClientRect()
      const to = slot.getBoundingClientRect()
      ring.style.left = `${to.left - from.left}px`
      ring.style.bottom = `${from.bottom - to.bottom}px`
    }
    place()
    // The action row can wrap, and paddings depend on the width.
    const observer = new ResizeObserver(place)
    observer.observe(host)
    return () => observer.disconnect()
  }, [shown, expanded, compactLayerRef, fullLayerRef])

  // Tab follows what is seen. In the document the ring comes first, which is
  // right for the bar. In the open card it sits between two controls of the
  // layer: it leaves the tab order there, and those two lead to it. After every
  // render, because anything in the card can be the stop before it.
  useLayoutEffect(() => {
    const ring = ringRef.current?.querySelector('button')
    const layer = fullLayerRef.current
    const slot = rowSlotRef.current
    if (!ring || !layer || !slot) return
    const first = promptDisabled && slotNeighbours(layer, slot).before === undefined
    ring.tabIndex = expanded && !first ? -1 : 0
  })

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return
      const ring = ringRef.current?.querySelector('button')
      if (!expanded || !ring || !fullLayerRef.current || !rowSlotRef.current) return
      const { before, after } = slotNeighbours(fullLayerRef.current, rowSlotRef.current)
      const [previous, next] = event.shiftKey ? [after, before] : [before, after]
      const target =
        event.target === ring ? next : event.target === previous ? ring : undefined
      if (!target) return
      event.preventDefault()
      target.focus()
    },
    [expanded, fullLayerRef],
  )

  return {
    ringRef,
    barSlotRef: shown ? barSlotRef : null,
    rowSlotRef: shown ? rowSlotRef : null,
    onKeyDown,
  }
}
