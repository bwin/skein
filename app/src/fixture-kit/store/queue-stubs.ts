// Queue actions of a fixture page. Each does what the real action does on
// screen and ends where the real one would start the drain: a released row
// stays queued, because sending it is what starts a Claude process.
import { resumeQueueItem, retryQueueItem, steerQueueItem } from '../../queue-order'
import { useSessionsStore, type QueuedMessage } from '../../sessions'
import { dropQueue as dropStoreQueue, setQueueNotice, updateQueue } from '../../sessions/queue'
import { removeQueuedRow, setRowPaused, setRowState } from '../../sessions/queue-rows'
import {
  clearCompaction,
  isCompactPrompt,
  requestCompaction,
  settleCompaction,
} from './compaction'
import { sessionsState, type SessionsState } from './state'

function findItem(sessionId: string, itemId: string): QueuedMessage | undefined {
  return sessionsState().queues[sessionId]?.find((item) => item.id === itemId)
}

function setQueue(sessionId: string, items: QueuedMessage[]): void {
  updateQueue(useSessionsStore, sessionId, () => items)
}

function setNotice(sessionId: string, notice: string): void {
  setQueueNotice(useSessionsStore, sessionId, notice)
}

/** Take a prompt out of the queue and the transcript. */
function removeItem(sessionId: string, itemId: string): void {
  const items = sessionsState().queues[sessionId] ?? []
  setQueue(
    sessionId,
    items.filter((item) => item.id !== itemId),
  )
  removeQueuedRow(useSessionsStore, sessionId, itemId)
  settleCompaction(sessionId)
}

/** Drop every queued prompt and say so, as Stop does. */
export function dropQueue(sessionId: string, how: string): void {
  const count = sessionsState().queues[sessionId]?.length ?? 0
  if (count === 0) return
  dropStoreQueue(
    useSessionsStore,
    sessionId,
    `${count} queued message${count === 1 ? '' : 's'} ${how}`,
  )
}

export const queueStubs = {
  cancelQueued: (id, itemId) => {
    const item = findItem(id, itemId)
    if (!item || item.state === 'sending') return false
    removeItem(id, itemId)
    setNotice(id, 'queued message cancelled')
    return true
  },

  retryQueued: async (id, itemId) => {
    const item = findItem(id, itemId)
    if (item?.state !== 'failed') return
    if (isCompactPrompt(item.text)) clearCompaction(id)
    setQueue(id, retryQueueItem(sessionsState().queues[id] ?? [], itemId))
    setRowState(useSessionsStore, id, itemId, 'queued')
    setNotice(id, '')
  },

  resumeQueued: (id, itemId) => {
    const items = sessionsState().queues[id] ?? []
    const item = findItem(id, itemId)
    const next = resumeQueueItem(items, itemId)
    if (!item || next === items) return false
    setQueue(id, next)
    setRowPaused(useSessionsStore, id, itemId, false)
    if (isCompactPrompt(item.text)) requestCompaction(id, true)
    setNotice(id, '')
    return true
  },

  steerQueued: (id, itemId) => {
    const items = sessionsState().queues[id] ?? []
    const next = steerQueueItem(items, itemId)
    if (next === items) return false
    setQueue(id, next)
    setNotice(id, '')
    return true
  },

  editQueued: (id, itemId) => {
    const item = findItem(id, itemId)
    if (!item || item.state === 'sending' || item.paused) return null
    removeItem(id, itemId)
    setNotice(id, '')
    return item.text
  },
} satisfies Partial<SessionsState>
