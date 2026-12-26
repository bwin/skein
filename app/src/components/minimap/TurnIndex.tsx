import { memo, type RefObject } from 'react'
import type { MinimapTurns } from '../../settings'

export interface TurnLabel {
  key: string
  /** Full-turn number, 1-based. User half-turns only. */
  turn: number
  /** Content-space top of the user half-turn block. */
  top: number
}

/**
 * The decorative left index. One label per user half-turn, positioned with the
 * same scale and page transform as the blocks. Hover mode hides only the
 * labels; the lane stays reserved so the map box cannot move.
 */
export const TurnIndex = memo(function TurnIndex({
  labels,
  scale,
  turnMode,
  pageRef,
}: {
  labels: TurnLabel[]
  scale: number
  turnMode: MinimapTurns
  pageRef: RefObject<HTMLDivElement>
}) {
  if (turnMode === 'hidden') return null
  return (
    <div
      className="session-minimap-turn-index"
      data-minimap-turn-index={turnMode}
      aria-hidden="true"
    >
      <div className="session-minimap-turn-page" ref={pageRef}>
        {labels.map((label) => (
          <span
            className="session-minimap-turn-label"
            key={label.key}
            style={{ top: `${label.top * scale}px` }}
            aria-hidden="true"
          >
            {label.turn}
          </span>
        ))}
      </div>
    </div>
  )
})
