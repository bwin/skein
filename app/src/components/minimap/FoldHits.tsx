import type { RefObject } from 'react'
import { formatDuration, formatTokens } from '../../format'
import { Tooltip } from '../Tooltip'
import type { MeasuredFold } from './types'

/** Vertical hit height for a compaction boundary line, in map px. */
export const FOLD_HIT_HEIGHT = 11

/** Real metadata only; missing fields are omitted, never filled in. */
function foldDetail(fold: MeasuredFold): string {
  const parts: string[] = []
  if (fold.postTokens !== null) {
    parts.push(`summary ${formatTokens(fold.postTokens)} tokens`)
  }
  if (fold.trigger !== null) parts.push(fold.trigger)
  if (fold.preTokens !== null && fold.postTokens !== null) {
    parts.push(
      `${formatTokens(fold.preTokens)} in → ${formatTokens(fold.postTokens)} out`,
    )
  }
  if (fold.durationMs !== null) parts.push(formatDuration(fold.durationMs))
  return parts.join(' · ')
}

/** The invisible, focusable hit areas over the compaction lines. */
export function FoldHits({
  folds,
  scale,
  layerRef,
  onEnter,
}: {
  folds: MeasuredFold[]
  scale: number
  layerRef: RefObject<HTMLDivElement>
  onEnter: () => void
}) {
  if (folds.length === 0) return null
  return (
    <div className="session-minimap-fold-hits" ref={layerRef}>
      {folds.map((fold) => {
        const detail = foldDetail(fold)
        return (
          <Tooltip key={fold.key} content={detail}>
            <div
              className="session-minimap-fold-hit"
              tabIndex={0}
              aria-label={
                detail ? `Compaction boundary: ${detail}` : 'Compaction boundary'
              }
              data-fold-hit={fold.key}
              style={{ top: `${fold.top * scale - FOLD_HIT_HEIGHT / 2}px` }}
              onPointerEnter={onEnter}
              onFocus={onEnter}
            />
          </Tooltip>
        )
      })}
    </div>
  )
}
