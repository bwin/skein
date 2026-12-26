import { formatScale } from '../../format'
import type { MinimapMap, MinimapTurns } from '../../settings'
import type { ViewportGeometry } from './geometry'
import { countMap } from './layout'
import type { MinimapMetrics } from './types'

/** The rail's `data-minimap-*` readout, for styles and tests. */
export function railAttributes({
  metrics,
  geometry,
  targetScale,
  wide,
  mapMode,
  turnMode,
}: {
  metrics: MinimapMetrics
  geometry: ViewportGeometry
  targetScale: number
  wide: boolean
  mapMode: MinimapMap
  turnMode: MinimapTurns
}) {
  const { messages } = metrics
  const counts = countMap(messages, mapMode !== 'turns')
  return {
    'data-minimap-wide': wide ? 'true' : 'false',
    'data-minimap-mode': geometry.windowed ? 'window' : 'full',
    'data-minimap-map-mode': mapMode,
    'data-minimap-content': Math.round(metrics.content),
    'data-minimap-viewport': Math.round(metrics.viewport),
    'data-minimap-track': Math.round(metrics.track),
    'data-minimap-surface': Math.round(metrics.surfaceWidth),
    'data-minimap-usable': Math.round(geometry.usableHeight),
    'data-minimap-window': Math.round(geometry.windowHeight),
    'data-minimap-overlay': Math.round(geometry.overlayHeight),
    'data-minimap-map': Math.round(geometry.mapHeight),
    'data-minimap-scale': formatScale(geometry.scale),
    'data-minimap-target-scale': formatScale(targetScale),
    'data-minimap-messages': messages.length,
    'data-minimap-bands': counts.bands,
    'data-minimap-ticks': counts.ticks,
    'data-minimap-containers': counts.containerBands,
    'data-minimap-outlines': counts.outlines,
    'data-minimap-gap-edges': counts.gapEdges,
    'data-minimap-folds': metrics.folds.length,
    'data-minimap-turns': turnMode,
    'data-minimap-turn-labels': messages.filter(
      (message) => message.role === 'user',
    ).length,
    'data-minimap-turn-total': metrics.turnTotal,
  }
}
