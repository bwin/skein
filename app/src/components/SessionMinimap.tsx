import { useCallback, useMemo, useRef, type RefObject } from 'react'
import { useSessionsStore } from '../sessions'
import {
  clampMinimapScale,
  type MinimapMap,
  type MinimapTurns,
} from '../settings'
import { FoldHits } from './minimap/FoldHits'
import { viewportGeometry } from './minimap/geometry'
import { MinimapLegend } from './minimap/MinimapLegend'
import { MinimapPage } from './minimap/MinimapPage'
import { MinimapPreviewCard } from './minimap/MinimapPreviewCard'
import { railAttributes } from './minimap/rail-attributes'
import { TurnIndex } from './minimap/TurnIndex'
import { useMinimapDrag } from './minimap/useMinimapDrag'
import { useMinimapMetrics } from './minimap/useMinimapMetrics'
import { useMinimapPreview } from './minimap/useMinimapPreview'
import {
  useApplyGeometry,
  useMinimapScroll,
  useMinimapViewport,
} from './minimap/useMinimapViewport'

export { SessionMinimapWaiting } from './minimap/SessionMinimapWaiting'

interface SessionMinimapProps {
  scrollerRef: RefObject<HTMLElement>
  /** 132px rail with inline labels on tall child bands. */
  wide?: boolean
  /** Without these three, the saved settings apply. */
  scale?: number
  mapMode?: MinimapMap
  turnMode?: MinimapTurns
}

/**
 * The legend opens on the half of the rail the pointer is not in: below it from
 * the top half, above it from the bottom half. Direct DOM only, so crossing a
 * block gap never commits React or moves the legend on preview changes.
 */
function useLegendSide(trackRef: RefObject<HTMLElement>) {
  const legendRef = useRef<HTMLDivElement>(null)
  const place = useCallback(
    (clientY: number) => {
      const rect = trackRef.current?.getBoundingClientRect()
      if (!rect || rect.height <= 0) return
      legendRef.current?.classList.toggle(
        'is-bottom',
        clientY < rect.top + rect.height / 2,
      )
    },
    [trackRef],
  )
  return { legendRef, place }
}

/**
 * The map rail beside a transcript scroller: one block per half-turn at its
 * measured position, the viewport window, a legend and a hover card.
 */
export function SessionMinimap({
  scrollerRef,
  wide = false,
  scale,
  mapMode: givenMapMode,
  turnMode: givenTurnMode,
}: SessionMinimapProps) {
  const savedScale = useSessionsStore((store) => store.settings.minimapScale)
  const savedMap = useSessionsStore((store) => store.settings.minimapMap)
  const savedTurns = useSessionsStore((store) => store.settings.minimapTurns)
  const targetScale = clampMinimapScale(scale ?? savedScale)
  const mapMode = givenMapMode ?? savedMap
  const turnMode = givenTurnMode ?? savedTurns ?? 'hover'
  const showBands = mapMode !== 'turns'

  const rootRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const surfaceRef = useRef<HTMLDivElement>(null)

  const viewport = useMinimapViewport(scrollerRef)
  const { metrics, metricsRef } = useMinimapMetrics({
    scrollerRef,
    trackRef,
    surfaceRef,
    onUnchanged: viewport.sync,
  })
  const { messages, folds } = metrics
  // Geometry depends on the measured map, never on scroll.
  const geometry = useMemo(
    () => viewportGeometry(metrics, targetScale),
    [metrics, targetScale],
  )
  const preview = useMinimapPreview({
    rootRef,
    surfaceRef,
    metrics,
    metricsRef,
    viewport,
  })
  useApplyGeometry(viewport, geometry, `${turnMode} ${mapMode}`, preview.hide)
  useMinimapScroll({
    scrollerRef,
    trackRef,
    schedule: viewport.schedule,
    onScroll: preview.hide,
  })
  const drag = useMinimapDrag({
    scrollerRef,
    trackRef,
    surfaceRef,
    viewport,
    onStart: preview.hide,
  })
  const legend = useLegendSide(trackRef)

  const turnLabels = useMemo(
    () => messages.filter((message) => message.role === 'user'),
    [messages],
  )
  const attributes = useMemo(
    () => railAttributes({ metrics, geometry, targetScale, wide, mapMode, turnMode }),
    [metrics, geometry, targetScale, wide, mapMode, turnMode],
  )

  return (
    <div
      ref={rootRef}
      className={`session-minimap${wide ? ' is-wide' : ''}`}
      {...attributes}
    >
      <TurnIndex
        labels={turnLabels}
        scale={geometry.scale}
        turnMode={turnMode}
        pageRef={viewport.turnPageRef}
      />
      <div
        className="session-minimap-track"
        ref={trackRef}
        role="presentation"
        onPointerDown={drag.start}
        onPointerEnter={(event) => legend.place(event.clientY)}
        onPointerMove={(event) => {
          legend.place(event.clientY)
          if (drag.move(event) || event.pointerType === 'touch') return
          preview.showAt(event.clientY)
        }}
        onPointerLeave={preview.hide}
        onPointerUp={drag.end}
        onPointerCancel={drag.end}
        onLostPointerCapture={drag.end}
      >
        <div className="session-minimap-surface" ref={surfaceRef}>
          <MinimapPage
            messages={messages}
            folds={folds}
            scale={geometry.scale}
            mapHeight={geometry.mapHeight}
            surfaceWidth={metrics.surfaceWidth}
            wide={wide}
            showBands={showBands}
            pageRef={viewport.pageRef}
          />
          {geometry.windowed ? (
            <div
              className="session-minimap-window"
              ref={viewport.windowRef}
              aria-hidden="true"
            />
          ) : null}
          {geometry.overlayVisible ? (
            <div
              className={`session-minimap-overlay${drag.dragging ? ' is-dragging' : ''}`}
              ref={viewport.overlayRef}
              aria-hidden="true"
            />
          ) : null}
          <FoldHits
            folds={folds}
            scale={geometry.scale}
            layerRef={viewport.foldLayerRef}
            onEnter={preview.hide}
          />
        </div>
      </div>

      {/* Turns-only does not mount the legend panel. The preview is independent
          and still measures the full half-turn in every mode. */}
      {showBands ? (
        <MinimapLegend
          panelRef={legend.legendRef}
          footRef={viewport.legendFootRef}
        />
      ) : null}
      {preview.preview ? (
        <MinimapPreviewCard
          preview={preview.preview}
          cardRef={preview.cardRef}
        />
      ) : null}
    </div>
  )
}
