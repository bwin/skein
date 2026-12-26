import { memo } from 'react'
import type { TurnFooter } from '../../model'
import {
  formatClockTime,
  formatCost,
  formatDateTimeLong,
  formatDuration,
  formatTokensPerSecond,
} from '../../format'
import { Tooltip } from '../Tooltip'
import { sameData } from './same-data'

/** The finish time as a machine-readable date, or null when there is none. */
function finishedIso(epoch: number | null): string | null {
  if (epoch === null || !Number.isFinite(epoch)) return null
  const date = new Date(epoch)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export const TurnFooterView = memo(function TurnFooterView({
  footer,
}: {
  footer: TurnFooter
}) {
  const finished = finishedIso(footer.finishedAt)
  const hasRate =
    footer.tokensPerSecond !== null && Number.isFinite(footer.tokensPerSecond)
  return (
    <footer
      className="turn-footer"
      data-mm-kind="footer"
      data-turn={footer.turn}
      data-revealed="false"
    >
      <span className="turn-footer-group is-left">
        <span className="turn-footer-provider">{footer.provider}</span>
        <span className="turn-footer-sep">·</span>
        <span className="turn-footer-model">{footer.model ?? '—'}</span>
        <span className="turn-footer-sep">·</span>
        <span className="turn-footer-effort">{footer.effort ?? '—'}</span>
      </span>
      <span className="turn-footer-group is-right">
        <span className="turn-footer-duration">
          {formatDuration(footer.durationMs)}
        </span>
        <span className="turn-footer-sep">·</span>
        <Tooltip
          content={
            hasRate
              ? "Output tokens per second from the turn's API request time."
              : 'No API token rate recorded for this turn.'
          }
        >
          <span className="turn-footer-tps">
            {formatTokensPerSecond(footer.tokensPerSecond)}
          </span>
        </Tooltip>
        <span className="turn-footer-sep">·</span>
        <span className="turn-footer-cost">{formatCost(footer.costUsd)}</span>
        <span className="turn-footer-sep">·</span>
        {finished ? (
          <Tooltip content={formatDateTimeLong(footer.finishedAt)}>
            <time className="turn-footer-finish" dateTime={finished}>
              {formatClockTime(footer.finishedAt)}
            </time>
          </Tooltip>
        ) : (
          <span className="turn-footer-finish">—</span>
        )}
      </span>
    </footer>
  )
}, sameData)
