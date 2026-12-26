import type { RefObject } from 'react'
import type { QueueCounts } from '../../queue-order'
import { Tooltip } from '../Tooltip'
import { Chevron } from '../ui/Chevron'

interface QueueHeadProps {
  counts: QueueCounts
  /** Failed rows; while there is one, none of the queued rows runs by itself. */
  failed?: number
  /** Rows on their way to the server. */
  sending?: number
  open: boolean
  onToggle: () => void
  toggleRef: RefObject<HTMLButtonElement>
  listId: string
  /** A turn runs or a prompt is on its way, and the process takes the rows after it. */
  drains?: boolean
}

/**
 * What happens to the rows that are not paused, why nothing will run, or that
 * the last ones are being sent.
 */
function outlook(
  { total, runnable, paused }: QueueCounts,
  failed: number,
  sending: number,
  drains: boolean,
): string {
  if (failed > 0 && runnable > 0) {
    return `waits for the failed prompt${failed === 1 ? '' : 's'}`
  }
  if (paused === total) return 'not sent until resumed'
  if (paused > 0 && (runnable > 0 || sending === 0)) return 'paused waits for resume'
  if (runnable === 0) return sending > 0 ? `sending ${sending} now` : 'no runnable prompts'
  return drains ? 'runs after the current turn' : 'waits for your next prompt'
}

export function QueueHead({
  counts,
  failed = 0,
  sending = 0,
  open,
  onToggle,
  toggleRef,
  listId,
  drains = true,
}: QueueHeadProps) {
  const { total, runnable, paused } = counts
  return (
    <div className="composer-queue-head">
      <Tooltip content={open ? 'Hide queued messages' : 'Show queued messages'}>
        <button
          ref={toggleRef}
          type="button"
          className="composer-queue-toggle"
          aria-expanded={open}
          aria-controls={listId}
          onClick={onToggle}
        >
          <Chevron variant="queue" open={open} />
          <span className="composer-queue-label">queue</span>
          <span className="composer-queue-count">{total}</span>
        </button>
      </Tooltip>
      <span className="composer-queue-summary" role="status" aria-live="polite">
        {total === 0 ? (
          'empty · next prompt sends immediately'
        ) : (
          <>
            <span className="composer-queue-summary-count">{runnable} queued</span>
            <span
              className={`composer-queue-summary-${paused > 0 ? 'muted' : 'status'}`}
            >
              {paused > 0 ? ` · ${paused} paused` : ''} · {outlook(counts, failed, sending, drains)}
            </span>
          </>
        )}
      </span>
      <span className="composer-queue-spacer" />
      <span className="composer-queue-hint">held locally</span>
    </div>
  )
}
