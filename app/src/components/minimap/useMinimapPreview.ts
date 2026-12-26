import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { FOLD_HIT_HEIGHT } from './FoldHits'
import { blockHeight, layoutBand } from './layout'
import { clamp } from './math'
import { readPreview, type MinimapPreview } from './preview'
import type { MinimapMetrics } from './types'
import type { MinimapViewport } from './useMinimapViewport'

/** Pointer slop (map px) that still hits a thin hand-back band. */
const REPORT_SLOP = 2

interface PreviewHit {
  index: number
  /** The hand-back band under the pointer, or null for the half-turn. */
  bandKey: string | null
}

/** The hand-back band under a map y, if any. It wins over its half-turn. */
function reportAt(
  { messages }: MinimapMetrics,
  scale: number,
  mapY: number,
): PreviewHit | null {
  for (const [index, message] of messages.entries()) {
    for (const band of message.bands) {
      if (!band.report) continue
      const box = layoutBand(message, band, scale)
      const top = message.top * scale + box.top
      const height = box.height
      if (mapY >= top - REPORT_SLOP && mapY <= top + height + REPORT_SLOP) {
        return { index, bandKey: band.key }
      }
    }
  }
  return null
}

/** What is under a map y: a hand-back band, else the last block; null in a gap and on a fold line. */
function hitAt(
  metrics: MinimapMetrics,
  scale: number,
  mapY: number,
): PreviewHit | null {
  const { messages, folds } = metrics
  // A fold hit owns this vertical slot, so that its tooltip is the only thing
  // open.
  const onFold = folds.some(
    (fold) => Math.abs(mapY - fold.top * scale) <= FOLD_HIT_HEIGHT / 2,
  )
  if (onFold) return null
  const report = reportAt(metrics, scale, mapY)
  if (report) return report
  const index = messages.reduce((hit, message, at) => {
    const top = message.top * scale
    const bottom = top + blockHeight(message, scale)
    return mapY >= top - 0.5 && mapY <= bottom + 0.5 ? at : hit
  }, -1)
  return index < 0 ? null : { index, bandKey: null }
}

/** The hover card: which half-turn it shows and where it sits. */
export function useMinimapPreview({
  rootRef,
  surfaceRef,
  metrics,
  metricsRef,
  viewport: { geometryRef, windowTopRef },
}: {
  rootRef: RefObject<HTMLElement>
  surfaceRef: RefObject<HTMLElement>
  metrics: MinimapMetrics
  metricsRef: RefObject<MinimapMetrics>
  viewport: MinimapViewport
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const [preview, setPreview] = useState<MinimapPreview | null>(null)
  const hide = useCallback(() => setPreview(null), [])

  /** Hit-testing stays in content space, so scroll and window math is shared. */
  const showAt = useCallback(
    (clientY: number) => {
      const rect = surfaceRef.current?.getBoundingClientRect()
      const current = metricsRef.current
      const { scale } = geometryRef.current
      const inside =
        rect && scale > 0 && clientY >= rect.top && clientY <= rect.bottom
      const hit =
        inside && current
          ? hitAt(current, scale, clientY - rect.top + windowTopRef.current)
          : null
      if (!hit || !current) {
        hide()
        return
      }
      setPreview((shown) =>
        shown?.index === hit.index &&
        (shown.report?.bandKey ?? null) === hit.bandKey
          ? shown
          : readPreview(hit.index, current, hit.bandKey),
      )
    },
    [geometryRef, hide, metricsRef, surfaceRef, windowTopRef],
  )

  // Position the card before paint; it is absolute, so nothing reflows. Its top
  // follows the hovered half-turn top and only the root margin clamps it. The
  // legend side is cursor-owned and never consulted here.
  const { messages } = metrics
  useLayoutEffect(() => {
    const card = cardRef.current
    const root = rootRef.current
    const surface = surfaceRef.current
    const message = preview ? messages[preview.index] : null
    const { scale } = geometryRef.current
    if (!card || !root || !surface || !message || scale <= 0) return
    const rootRect = root.getBoundingClientRect()
    // The card follows the hand-back band when the pointer is on one.
    const band = preview?.report
      ? message.bands.find((item) => item.key === preview.report?.bandKey)
      : undefined
    const blockTop =
      surface.getBoundingClientRect().top -
      rootRect.top +
      (band
        ? message.top * scale + layoutBand(message, band, scale).top
        : message.top * scale) -
      windowTopRef.current
    const minTop = 6
    const maxTop = Math.max(minTop, rootRect.height - card.offsetHeight - 6)
    card.style.top = `${Math.round(clamp(blockTop, minTop, maxTop))}px`
  }, [preview, messages, geometryRef, rootRef, surfaceRef, windowTopRef])

  return { preview, cardRef, showAt, hide }
}
