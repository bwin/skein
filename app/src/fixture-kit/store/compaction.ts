// The compaction strip of a fixture page: requested when `/compact` is sent or
// queued, gone with its queue row. Nothing here finishes a compaction; a
// scenario step shows the boundary. The rest of the strip's changes are the
// store's own functions, bound to the store.
import { useSessionsStore } from '../../sessions'
import {
  clearCompaction as clearStripOf,
  clearQueuedCompactionIfGone,
  dismissCompactionNotice,
  failCompaction as failStripOf,
  isCompactPrompt,
  setCompaction,
} from '../../sessions/compaction'
import { sessionsState } from './state'

export { isCompactPrompt }

/**
 * The strip of a request: no timer promotes it. The store's own request waits
 * 900 ms to show `working`; a fixture page shows `working` through a step.
 */
export function requestCompaction(sessionId: string, queued: boolean): void {
  const phase = sessionsState().compactions[sessionId]?.phase
  if (phase === 'requested' || phase === 'working') return
  setCompaction(useSessionsStore, sessionId, {
    phase: 'requested',
    queued,
    at: Date.now(),
    metadata: null,
  })
}

/** Remove the strip of a queued `/compact` whose queue row is gone. */
export function settleCompaction(sessionId: string): void {
  clearQueuedCompactionIfGone(useSessionsStore, sessionId)
}

/** The turn was stopped: a compaction that did not finish has failed. */
export function failCompaction(sessionId: string): void {
  failStripOf(useSessionsStore, sessionId)
}

/** The next prompt dismisses the note of a compaction that is over. */
export function dismissCompaction(sessionId: string): void {
  dismissCompactionNotice(useSessionsStore, sessionId)
}

export function clearCompaction(sessionId: string): void {
  clearStripOf(useSessionsStore, sessionId)
}
