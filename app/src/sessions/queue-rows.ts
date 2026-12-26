// The optimistic transcript row of each queued prompt. A row's uuid comes from
// the queue item's id, so a state change patches the same row.
import { displayAttachments } from '../attachments'
import type { ReplayEvent } from '../types'
import { patchEvents, withoutEvents } from './history'
import type {
  LiveEvent,
  QueuedMessage,
  QueuedMessageState,
  SessionsApi,
} from './types'

/** A prompt of only files has no text block. */
const textContent = (text: string) =>
  text.trim() ? [{ type: 'text' as const, text }] : []

export const queuedRowUuid = (itemId: string) => `queued-${itemId}`

export function isQueuedEvent(event: ReplayEvent): boolean {
  return (event as { skein_queued?: unknown }).skein_queued === true
}

function queuedEvent(sessionId: string, item: QueuedMessage): LiveEvent {
  const attachments = item.attachments?.length
    ? displayAttachments(item.attachments)
    : []
  const count = attachments.length || item.attachments?.length || 0
  return {
    t: 0,
    event: {
      type: 'user',
      message: {
        role: 'user',
        content: textContent(item.text),
      },
      parent_tool_use_id: null,
      session_id: sessionId,
      uuid: queuedRowUuid(item.id),
      skein_local: true,
      skein_queued: true,
      skein_queue_state: item.state,
      ...(item.paused ? { skein_queue_paused: true } : {}),
      ...(count > 0 ? { skein_attachment_count: count } : {}),
      ...(attachments.length > 0
        ? { skein_attachments: attachments }
        : {}),
    },
  }
}

/** Add the optimistic transcript row for a prompt held in the queue. */
export function addQueuedRow(
  api: SessionsApi,
  sessionId: string,
  item: QueuedMessage,
) {
  patchEvents(api, sessionId, (events) => [
    ...events,
    queuedEvent(sessionId, item),
  ])
}

/** Re-add the optimistic rows for restored prompts after events load. */
export function restoreRows(api: SessionsApi, sessionId: string): void {
  const items = api.getState().queues[sessionId] ?? []
  if (items.length === 0) return
  patchEvents(api, sessionId, (events) => {
    const known = new Set(events.map((entry) => entry.event.uuid))
    const additions = items
      .filter((item) => !known.has(queuedRowUuid(item.id)))
      .map((item) => queuedEvent(sessionId, item))
    return additions.length === 0 ? events : [...events, ...additions]
  })
}

export function removeQueuedRow(
  api: SessionsApi,
  sessionId: string,
  itemId: string,
) {
  const uuid = queuedRowUuid(itemId)
  patchEvents(api, sessionId, (events) =>
    withoutEvents(events, (event) => isQueuedEvent(event) && event.uuid === uuid),
  )
}

/** Keep a prompt's row in step with its queue item. */
function patchRow(
  api: SessionsApi,
  sessionId: string,
  itemId: string,
  patch: (event: ReplayEvent) => ReplayEvent,
) {
  const uuid = queuedRowUuid(itemId)
  patchEvents(api, sessionId, (events) =>
    events.some((entry) => entry.event.uuid === uuid)
      ? events.map((entry) =>
          entry.event.uuid === uuid
            ? { ...entry, event: patch(entry.event) }
            : entry,
        )
      : events,
  )
}

export function setRowState(
  api: SessionsApi,
  sessionId: string,
  itemId: string,
  queueState: QueuedMessageState,
) {
  patchRow(api, sessionId, itemId, (event) => ({
    ...event,
    skein_queue_state: queueState,
  }))
}

export function setRowPaused(
  api: SessionsApi,
  sessionId: string,
  itemId: string,
  paused: boolean,
) {
  patchRow(api, sessionId, itemId, (event) => ({
    ...event,
    skein_queue_paused: paused,
  }))
}

export function setRowText(
  api: SessionsApi,
  sessionId: string,
  itemId: string,
  text: string,
) {
  patchRow(api, sessionId, itemId, (event) => ({
    ...event,
    message: {
      ...(event as { message?: Record<string, unknown> }).message,
      content: textContent(text),
    },
  }))
}
