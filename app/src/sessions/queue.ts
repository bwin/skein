// The app-side queue of a session: ids, updates, its notice and its drop.
import { clearCompaction, clearQueuedCompactionIfGone } from './compaction'
import { hasFailedQueueItem } from '../queue-order'
import { withoutEvents } from './history'
import { isQueuedEvent } from './queue-rows'
import type { QueuedMessage, SessionsApi, SessionState } from './types'

let queueSequence = 0

/** Id of a queue item or a direct send; unique on this page. */
export function nextQueueId(): string {
  queueSequence += 1
  return `${Date.now().toString(36)}-${queueSequence}`
}

export function normalizeAttachmentIds(value: string[] | undefined): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((id): id is string => typeof id === 'string' && id.length > 0)
}

/** A prompt as the composer hands it over. */
export function newQueueItem(
  text: string,
  attachments: string[],
  paused = false,
): QueuedMessage {
  return {
    id: nextQueueId(),
    text,
    createdAt: Date.now(),
    state: 'queued',
    ...(paused ? { paused: true } : {}),
    ...(attachments.length ? { attachments } : {}),
  }
}

export function setQueueNotice(
  api: SessionsApi,
  sessionId: string,
  notice: string,
) {
  api.setState((state) => ({
    queueNotices: { ...state.queueNotices, [sessionId]: notice },
  }))
}

export function updateQueue(
  api: SessionsApi,
  sessionId: string,
  update: (items: QueuedMessage[]) => QueuedMessage[],
) {
  api.setState((state) => ({
    queues: {
      ...state.queues,
      [sessionId]: update(state.queues[sessionId] ?? []),
    },
  }))
}

/**
 * The row a user's steer, resume or retry put in line while a turn or send ran.
 * It goes out at the next result even if another row is failed.
 */
const askedFor = new Map<string, string>()

export function askForRow(sessionId: string, itemId: string | undefined): void {
  if (itemId) askedFor.set(sessionId, itemId)
}

/** The row asked for, once: it counts for one result only. */
export function takeAskedRow(sessionId: string): string | undefined {
  const itemId = askedFor.get(sessionId)
  askedFor.delete(sessionId)
  return itemId
}

/** The process is gone; nothing that waits is sent until the user acts. */
export function processEnded(state: SessionState | undefined): boolean {
  return state?.status === 'exited' || state?.status === 'error'
}

/** Why the prompts of an ended process are still there; blank when none are. */
export function waitingNotice(items: QueuedMessage[]): string {
  const count = items.length
  if (count === 0) return ''
  const wait = count === 1 ? 'prompt waits' : 'prompts wait'
  // A failed row holds the rest, also after the next message.
  const until = hasFailedQueueItem(items)
    ? 'retry or cancel the failed one'
    : 'send or resume one'
  return `Claude's process ended · ${count} ${wait} until you ${until}`
}

/**
 * A process ended, by itself or by a stop from the menu. Its prompts stay and
 * wait (decision 64): a paused, failed or queued row is untouched, and one that
 * is being sent follows the answer to its POST. A `/compact` among them shows
 * its strip again when it runs.
 */
export function keepQueueWaiting(api: SessionsApi, id: string): void {
  const { compactions, queues } = api.getState()
  askedFor.delete(id)
  if (compactions[id]?.queued) clearCompaction(api, id)
  const notice = waitingNotice(queues[id] ?? [])
  if (notice) setQueueNotice(api, id, notice)
}

/** Drop every app-side pending prompt and its optimistic transcript rows. */
export function dropQueue(api: SessionsApi, sessionId: string, notice: string) {
  api.setState((state) => {
    const current = state.loaded[sessionId]
    let loaded = state.loaded
    if (current) {
      const events = withoutEvents(current.events, isQueuedEvent)
      if (events !== current.events) {
        loaded = {
          ...state.loaded,
          [sessionId]: { ...current, events, version: current.version + 1 },
        }
      }
    }
    return {
      queues: { ...state.queues, [sessionId]: [] },
      queueNotices: { ...state.queueNotices, [sessionId]: notice },
      loaded,
    }
  })
  clearQueuedCompactionIfGone(api, sessionId)
}
