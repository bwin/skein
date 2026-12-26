import type { QueuedMessage } from '../../sessions'
import { reorderQueueItem, steerQueueItem } from '../../queue-order'

export const TASK_STATUSES = ['queued', 'running', 'completed', 'failed', 'async-launched'] as const

/** Story-local mirror of the queue reorder fallback; no store, no network. */
export function moveQueuedItem(
  items: QueuedMessage[],
  itemId: string,
  beforeItemId: string | null,
): QueuedMessage[] {
  return reorderQueueItem(items, itemId, beforeItemId)
}

export function steerQueuedItem(
  items: QueuedMessage[],
  itemId: string,
): QueuedMessage[] {
  return steerQueueItem(items, itemId)
}

export function editQueuedItem(
  items: QueuedMessage[],
  itemId: string,
): { items: QueuedMessage[]; text: string | null } {
  const item = items.find((entry) => entry.id === itemId)
  if (!item || item.state === 'sending' || item.paused) {
    return { items, text: null }
  }
  return {
    items: items.filter((entry) => entry.id !== itemId),
    text: item.text,
  }
}

export function SendGlyph() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        d="M3 8h10M9 4l4 4-4 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Run a callback after a chain of animation frames without leaking ids. */
export function afterFrames(count: number, callback: () => void): () => void {
  let cancelled = false
  const frames: number[] = []
  const step = (remaining: number) => {
    if (cancelled) return
    if (remaining <= 0) {
      callback()
      return
    }
    frames.push(requestAnimationFrame(() => step(remaining - 1)))
  }
  step(count)
  return () => {
    cancelled = true
    for (const frame of frames) cancelAnimationFrame(frame)
  }
}
