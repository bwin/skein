import { clamp } from './math'
import type { MinimapMetrics } from './types'

/** Must match the surface inset in session-minimap.css. */
const MAP_PAD_Y = 5

/** Everything the scroll path needs, recomputed only when metrics change. */
export interface ViewportGeometry {
  scale: number
  mapHeight: number
  usableHeight: number
  windowHeight: number
  maxScroll: number
  maxWindowTop: number
  overlayHeight: number
  overlayVisible: boolean
  maxOverlayTop: number
  windowed: boolean
  windowPercent: number
  turnCount: number
}

export const EMPTY_GEOMETRY: ViewportGeometry = {
  scale: 0,
  mapHeight: 0,
  usableHeight: 0,
  windowHeight: 0,
  maxScroll: 0,
  maxWindowTop: 0,
  overlayHeight: 0,
  overlayVisible: false,
  maxOverlayTop: 0,
  windowed: false,
  windowPercent: 100,
  turnCount: 0,
}

/**
 * The map and its viewport window. The target scale applies while the scaled
 * content is taller than the rail; a shorter map fills the rail.
 */
export function viewportGeometry(
  metrics: MinimapMetrics,
  targetScale: number,
): ViewportGeometry {
  const usableHeight = Math.max(0, metrics.track - MAP_PAD_Y * 2)
  const windowed = metrics.content * targetScale > usableHeight + 0.5
  const fitScale =
    metrics.content > 0 && usableHeight > 0 ? usableHeight / metrics.content : 0
  const scale = fitScale > 0 && windowed ? targetScale : fitScale
  const mapHeight = metrics.content * scale
  const windowHeight = Math.min(usableHeight, mapHeight)
  const maxOverlay = Math.max(1, windowHeight - 2)
  const overlayHeight =
    windowHeight > 0
      ? Math.round(
          clamp(
            metrics.viewport * scale,
            Math.min(20, maxOverlay),
            maxOverlay,
          ),
        )
      : 0

  return {
    scale,
    mapHeight,
    usableHeight,
    windowHeight,
    maxScroll: Math.max(0, metrics.content - metrics.viewport),
    maxWindowTop: Math.max(0, mapHeight - windowHeight),
    overlayHeight,
    overlayVisible: overlayHeight > 0 && metrics.track > MAP_PAD_Y * 2 + 2,
    maxOverlayTop: Math.max(0, windowHeight - overlayHeight),
    windowed,
    windowPercent:
      mapHeight > 0 ? Math.round((windowHeight / mapHeight) * 100) : 100,
    turnCount: metrics.turnTotal,
  }
}

/** How far the transcript is scrolled, 0..1. */
export function scrollProgress(geo: ViewportGeometry, scrollTop: number): number {
  return geo.maxScroll > 0 ? clamp(scrollTop / geo.maxScroll, 0, 1) : 0
}
