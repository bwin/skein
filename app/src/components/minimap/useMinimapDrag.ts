import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'
import { scrollProgress, type ViewportGeometry } from './geometry'
import { clamp } from './math'
import type { MinimapViewport } from './useMinimapViewport'

type TrackEvent = ReactPointerEvent<HTMLDivElement>

interface DragState {
  pointerId: number
  startY: number
  startScroll: number
  maxScroll: number
  travel: number
  bounds: DOMRect
}

function contains(rect: DOMRect | undefined, { clientX, clientY }: TrackEvent) {
  return (
    rect !== undefined &&
    clientX >= rect.left &&
    clientX <= rect.right &&
    clientY >= rect.top &&
    clientY <= rect.bottom
  )
}

function maxScrollOf(scroller: HTMLElement): number {
  return Math.max(0, scroller.scrollHeight - scroller.clientHeight)
}

/** The scroll position that centres the pressed map point in the viewport. */
function scrollForPress(
  scroller: HTMLElement,
  geo: ViewportGeometry,
  y: number,
): number {
  const windowTop = geo.maxWindowTop * scrollProgress(geo, scroller.scrollTop)
  const contentY = (y + windowTop) / geo.scale
  return clamp(contentY - scroller.clientHeight / 2, 0, maxScrollOf(scroller))
}

/**
 * The body-wide selection lock only matters once the captured pointer leaves
 * the rail; the rail itself is already user-select: none. Toggling it on every
 * press invalidates every element under body (a ~10k-element style recalc), so
 * it is applied on the first out-of-rail move instead.
 */
function useSelectionLock(): (locked: boolean) => void {
  const lockedRef = useRef(false)
  const setLocked = useCallback((locked: boolean) => {
    if (lockedRef.current === locked) return
    lockedRef.current = locked
    document.body.classList.toggle('session-minimap-drag-active', locked)
  }, [])
  useEffect(() => () => setLocked(false), [setLocked])
  return setLocked
}

/** Press the map to jump there, and drag to scroll the transcript. */
export function useMinimapDrag({
  scrollerRef,
  trackRef,
  surfaceRef,
  viewport: { geometryRef, overlayRef, sync, schedule },
  onStart,
}: {
  scrollerRef: RefObject<HTMLElement>
  trackRef: RefObject<HTMLElement>
  surfaceRef: RefObject<HTMLElement>
  viewport: MinimapViewport
  onStart: () => void
}) {
  const dragRef = useRef<DragState | null>(null)
  const [dragging, setDragging] = useState(false)
  const setSelectionLock = useSelectionLock()

  const start = (event: TrackEvent) => {
    const track = trackRef.current
    const scroller = scrollerRef.current
    const geo = geometryRef.current
    const rect = surfaceRef.current?.getBoundingClientRect()
    if (!track || !scroller || !rect || event.button !== 0) return
    if (geo.scale <= 0 || rect.height <= 0) return

    let startScroll = scroller.scrollTop
    if (!contains(overlayRef.current?.getBoundingClientRect(), event)) {
      const y = clamp(event.clientY - rect.top, 0, rect.height)
      startScroll = scrollForPress(scroller, geo, y)
      scroller.scrollTop = startScroll
      // A click is discrete: show its result immediately, then start the drag.
      sync(startScroll)
    }
    onStart()

    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startScroll,
      maxScroll: maxScrollOf(scroller),
      travel: Math.max(1, geo.windowHeight - geo.overlayHeight),
      bounds: track.getBoundingClientRect(),
    }
    track.setPointerCapture(event.pointerId)
    setDragging(true)
    event.preventDefault()
  }

  /** Scrolls while a drag is on. False when there is none. */
  const move = (event: TrackEvent): boolean => {
    const drag = dragRef.current
    if (!drag) return false
    const scroller = scrollerRef.current
    if (!scroller || drag.pointerId !== event.pointerId) return true
    if (!contains(drag.bounds, event)) setSelectionLock(true)
    const delta = ((event.clientY - drag.startY) / drag.travel) * drag.maxScroll
    scroller.scrollTop = drag.startScroll + delta
    schedule()
    return true
  }

  const end = (event: TrackEvent) => {
    const track = trackRef.current
    if (!track || dragRef.current?.pointerId !== event.pointerId) return
    if (track.hasPointerCapture(event.pointerId)) {
      track.releasePointerCapture(event.pointerId)
    }
    dragRef.current = null
    setSelectionLock(false)
    setDragging(false)
  }

  return { dragging, start, move, end }
}
