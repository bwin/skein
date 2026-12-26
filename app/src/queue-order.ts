import type { QueuedMessage } from './sessions'

/**
 * App-side queue ordering. The array is the source of truth and always holds
 * the queued/runnable group first, then failed rows, then the paused group at
 * the bottom. Sending rows stay transiently in the queued group. The drain
 * only ever starts a runnable row, and reorder never crosses a group boundary.
 */
export function isQueueItemPaused(item: QueuedMessage): boolean {
  return item.paused === true
}

/** A row the drain may start. Failed and sending rows are not runnable. */
export function isRunnableQueueItem(item: QueuedMessage): boolean {
  return item.state === 'queued' && !isQueueItemPaused(item)
}

export function isFailedQueueItem(item: QueuedMessage): boolean {
  return !isQueueItemPaused(item) && item.state === 'failed'
}

/** Render/storage rank: queued (and transient sending) → failed → paused. */
export function queueGroupRank(item: QueuedMessage): 0 | 1 | 2 {
  if (isQueueItemPaused(item)) return 2
  if (item.state === 'failed') return 1
  return 0
}

function alreadyGrouped(items: QueuedMessage[]): boolean {
  let rank = 0
  for (const item of items) {
    const next = queueGroupRank(item)
    if (next < rank) return false
    rank = next
  }
  return true
}

/** Stable partition by group rank; order inside each group is preserved. */
export function orderQueueItems(items: QueuedMessage[]): QueuedMessage[] {
  if (alreadyGrouped(items)) return items
  return [
    ...items.filter((item) => queueGroupRank(item) === 0),
    ...items.filter((item) => queueGroupRank(item) === 1),
    ...items.filter((item) => queueGroupRank(item) === 2),
  ]
}

/** Insert a new runnable prompt at the queued bottom, above failed/paused. */
export function insertRunnableItem(
  items: QueuedMessage[],
  item: QueuedMessage,
): QueuedMessage[] {
  const next = [...items]
  const boundary = next.findIndex((entry) => queueGroupRank(entry) > 0)
  next.splice(boundary < 0 ? next.length : boundary, 0, item)
  return next
}

/**
 * Pause a row: clear nothing else, keep its text/attachments and move it to the
 * bottom of the paused group. Sending and failed rows cannot be paused.
 */
export function pauseQueueItem(
  items: QueuedMessage[],
  itemId: string,
): QueuedMessage[] {
  const item = items.find((entry) => entry.id === itemId)
  if (!item || item.state !== 'queued' || isQueueItemPaused(item)) return items
  return [
    ...items.filter((entry) => entry.id !== itemId),
    { ...item, paused: true },
  ]
}

/**
 * Resume a row: clear paused and move it to the bottom of the runnable group,
 * immediately before the paused group.
 */
export function resumeQueueItem(
  items: QueuedMessage[],
  itemId: string,
): QueuedMessage[] {
  const item = items.find((entry) => entry.id === itemId)
  if (!item || item.state !== 'queued' || !isQueueItemPaused(item)) return items
  const resumed: QueuedMessage = { ...item }
  delete resumed.paused
  return insertRunnableItem(
    items.filter((entry) => entry.id !== itemId),
    resumed,
  )
}

/**
 * Reorder a queued row within its own group. Failed rows and failed targets are
 * rejected. A null target means the end of that group, never the array end.
 */
export function reorderQueueItem(
  items: QueuedMessage[],
  itemId: string,
  beforeItemId: string | null,
): QueuedMessage[] {
  const item = items.find((entry) => entry.id === itemId)
  if (!item || item.state !== 'queued' || beforeItemId === itemId) return items
  const paused = isQueueItemPaused(item)
  const sameGroup = (entry: QueuedMessage) =>
    paused
      ? isQueueItemPaused(entry)
      : !isQueueItemPaused(entry) && entry.state !== 'failed'
  const without = items.filter((entry) => entry.id !== itemId)

  if (beforeItemId) {
    const target = without.find((entry) => entry.id === beforeItemId)
    if (!target || target.state !== 'queued' || !sameGroup(target)) return items
    const index = without.findIndex((entry) => entry.id === beforeItemId)
    const next = [...without]
    next.splice(index, 0, item)
    return next
  }

  let index = paused ? without.length : 0
  for (let cursor = without.length - 1; cursor >= 0; cursor -= 1) {
    const entry = without[cursor]
    if (entry && sameGroup(entry)) {
      index = cursor + 1
      break
    }
  }
  const next = [...without]
  next.splice(index, 0, item)
  return next
}

/**
 * Retry a failed row: it runs next, as it was first in line when it failed, so
 * it goes to the front of the queued group, behind a row that is being sent.
 */
export function retryQueueItem(
  items: QueuedMessage[],
  itemId: string,
): QueuedMessage[] {
  const item = items.find((entry) => entry.id === itemId)
  if (!item || !isFailedQueueItem(item)) return items
  const retried: QueuedMessage = { ...item, state: 'queued' }
  delete retried.error
  const next = orderQueueItems(items.filter((entry) => entry.id !== itemId))
  const index = next.findIndex((entry) => entry.state !== 'sending')
  next.splice(index < 0 ? next.length : index, 0, retried)
  return next
}

/** Move a runnable row before the first other runnable row (steer). */
export function steerQueueItem(
  items: QueuedMessage[],
  itemId: string,
): QueuedMessage[] {
  const item = items.find((entry) => entry.id === itemId)
  if (!item || !isRunnableQueueItem(item)) return items
  const first = items.find(
    (entry) => entry.id !== itemId && isRunnableQueueItem(entry),
  )
  if (!first) return items
  return reorderQueueItem(items, itemId, first.id)
}

/** Start a queued edit while keeping the paused flag and group position. */
export function updateQueueItemText(
  items: QueuedMessage[],
  itemId: string,
  text: string,
): QueuedMessage[] {
  const item = items.find((entry) => entry.id === itemId)
  if (!item || item.state === 'sending') return items
  // A prompt of files may have no text; one with neither is nothing.
  const hasFiles = (item.attachments?.length ?? 0) > 0
  if ((!text.trim() && !hasFiles) || item.text === text) return items
  return items.map((entry) =>
    entry.id === itemId ? { ...entry, text } : entry,
  )
}

/**
 * The row the drain may start. Paused rows are skipped entirely; a sending row
 * blocks the rows behind it. A failed row holds the whole queue, wherever it is
 * shown: see `hasFailedQueueItem`.
 */
export function runnableQueueHead(items: QueuedMessage[]): QueuedMessage | null {
  return items.find((item) => !isQueueItemPaused(item)) ?? null
}

/** While a row is failed nothing is sent by itself (decision 93). */
export function hasFailedQueueItem(items: QueuedMessage[]): boolean {
  return items.some(isFailedQueueItem)
}

export function countPausedQueueItems(items: QueuedMessage[]): number {
  return items.reduce(
    (count, item) => (isQueueItemPaused(item) ? count + 1 : count),
    0,
  )
}

export interface QueueCounts {
  total: number
  /** Waiting to run: neither paused, failed nor being sent. */
  runnable: number
  paused: number
}

export function countQueue(items: QueuedMessage[]): QueueCounts {
  return {
    total: items.length,
    runnable: items.filter(isRunnableQueueItem).length,
    paused: countPausedQueueItems(items),
  }
}
