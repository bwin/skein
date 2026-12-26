import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type RefObject,
} from 'react'
import {
  EMPTY_GEOMETRY,
  scrollProgress,
  type ViewportGeometry,
} from './geometry'
import { clamp } from './math'

function legendFootText(geo: ViewportGeometry, progress: number): string {
  const scrolled = `${Math.round(progress * 100)}% scrolled`
  return geo.windowed
    ? `window ${geo.windowPercent}% · ${scrolled}`
    : `${geo.turnCount} turn${geo.turnCount === 1 ? '' : 's'} · ${scrolled}`
}

/**
 * The scroll path of the map. `sync` writes the page transform, the overlay,
 * the window rail and the legend foot directly: no React state changes and no
 * turn or band is reconciled while scrolling. Every function here is stable.
 */
export function useMinimapViewport(scrollerRef: RefObject<HTMLElement>) {
  const pageRef = useRef<HTMLDivElement>(null)
  const turnPageRef = useRef<HTMLDivElement>(null)
  const foldLayerRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const windowRef = useRef<HTMLDivElement>(null)
  const legendFootRef = useRef<HTMLDivElement>(null)
  const geometryRef = useRef(EMPTY_GEOMETRY)
  const scrollTopRef = useRef(0)
  const windowTopRef = useRef(0)
  const frameRef = useRef(0)

  const sync = useCallback((value: number) => {
    const geo = geometryRef.current
    scrollTopRef.current = value

    const scrollTop = clamp(value, 0, geo.maxScroll)
    const progress = scrollProgress(geo, scrollTop)
    const windowTop = geo.maxWindowTop * progress
    windowTopRef.current = windowTop

    for (const ref of [pageRef, turnPageRef, foldLayerRef]) {
      if (ref.current) ref.current.style.transform = `translateY(${-windowTop}px)`
    }

    const overlay = overlayRef.current
    if (overlay) {
      const top = clamp(scrollTop * geo.scale - windowTop, 0, geo.maxOverlayTop)
      overlay.style.top = `${Math.round(top)}px`
      overlay.style.height = `${geo.overlayHeight}px`
    }

    const rail = windowRef.current
    if (rail && geo.mapHeight > 0) {
      rail.style.top = `${(windowTop / geo.mapHeight) * 100}%`
      rail.style.height = `${(geo.windowHeight / geo.mapHeight) * 100}%`
    }

    const foot = legendFootRef.current
    if (foot) {
      const text = legendFootText(geo, progress)
      if (foot.textContent !== text) foot.textContent = text
    }
  }, [])

  const syncNow = useCallback(() => {
    sync(scrollerRef.current?.scrollTop ?? scrollTopRef.current)
  }, [scrollerRef, sync])

  // One pending frame at most. Native scroll, wheel and pointermove all land
  // here; the frame reads the scroller's latest scrollTop.
  const schedule = useCallback(() => {
    if (frameRef.current) return
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = 0
      syncNow()
    })
  }, [syncNow])

  useEffect(
    () => () => {
      window.cancelAnimationFrame(frameRef.current)
      frameRef.current = 0
    },
    [],
  )

  return {
    pageRef,
    turnPageRef,
    foldLayerRef,
    overlayRef,
    windowRef,
    legendFootRef,
    geometryRef,
    windowTopRef,
    sync,
    syncNow,
    schedule,
  }
}

export type MinimapViewport = ReturnType<typeof useMinimapViewport>

/** Follow the transcript's scroll, and scroll it from a wheel over the map. */
export function useMinimapScroll({
  scrollerRef,
  trackRef,
  schedule,
  onScroll,
}: {
  scrollerRef: RefObject<HTMLElement>
  trackRef: RefObject<HTMLElement>
  schedule: () => void
  /** Runs on every scroll and wheel event. It must be stable. */
  onScroll: () => void
}): void {
  // Scrolling moves the viewport overlay and the map window. Coalescing to a
  // frame keeps wheel, drag and native scrollbar input cheap.
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const handleScroll = () => {
      onScroll()
      schedule()
    }
    scroller.addEventListener('scroll', handleScroll, { passive: true })
    return () => scroller.removeEventListener('scroll', handleScroll)
  }, [onScroll, schedule, scrollerRef])

  // React attaches wheel listeners passively; the minimap sits outside the
  // scroll container, so forward wheel deltas with a non-passive listener.
  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const handleWheel = (event: WheelEvent) => {
      const scroller = scrollerRef.current
      if (!scroller) return
      // Leave browser zoom and horizontal gestures alone; only the vertical
      // wheel belongs to the minimap.
      if (event.ctrlKey || event.metaKey || event.deltaY === 0) return
      event.preventDefault()
      onScroll()
      const unit =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? scroller.clientHeight
            : 1
      scroller.scrollTop += event.deltaY * unit
      schedule()
    }
    track.addEventListener('wheel', handleWheel, { passive: false })
    return () => track.removeEventListener('wheel', handleWheel)
  }, [onScroll, schedule, scrollerRef, trackRef])
}

/** Apply new geometry before paint, and sync once for the new map. */
export function useApplyGeometry(
  { geometryRef, syncNow }: MinimapViewport,
  geometry: ViewportGeometry,
  /** Changes when a synced layer mounts: the turn lane or the legend foot. */
  layers: string,
  /** The hover card belongs to the old map. It must be stable. */
  onApply: () => void,
): void {
  useLayoutEffect(() => {
    geometryRef.current = geometry
    syncNow()
    onApply()
  }, [geometry, geometryRef, syncNow, layers, onApply])
}
