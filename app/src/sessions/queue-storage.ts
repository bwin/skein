// Queues across a reload: read once while the store is created, written back
// whenever one changes. Nothing is posted on reload.
import { numberValue, toRecord } from '../model/values'
import { countPausedQueueItems, isFailedQueueItem, orderQueueItems } from '../queue-order'
import {
  listKeys,
  queueKey,
  readItem,
  removeItem,
  STORAGE_PREFIXES,
  writeItem,
} from '../storage'
import { stringList, stringValue } from './normalize'
import { mayHaveBeenSent, noteMaybeSent } from './sent-files'
import type {
  QueuedMessage,
  QueuedMessageState,
  SessionsApi,
  SessionsStore,
} from './types'

/** Why a prompt that was being sent when the page went away is not sent again. */
export const SENT_BEFORE_RELOAD =
  'May have been sent before the reload · check the transcript before you retry'

function storedQueueItem(value: unknown): QueuedMessage | null {
  const record = toRecord(value)
  if (!record || typeof record.id !== 'string' || !record.id) return null
  if (typeof record.text !== 'string') return null
  // Nobody knows whether a prompt that was on its way has arrived. It must not
  // go out a second time by itself, so the user decides.
  const wasSending = record.state === 'sending'
  const state: QueuedMessageState =
    wasSending || record.state === 'failed' ? 'failed' : 'queued'
  const item: QueuedMessage = {
    id: record.id,
    text: record.text,
    createdAt: numberValue(record.createdAt) ?? Date.now(),
    state,
  }
  const attachments = stringList(record.attachments)
  if (!item.text.trim() && attachments.length === 0) return null
  if (attachments.length > 0) item.attachments = attachments
  if (state === 'queued' && record.paused === true) item.paused = true
  if (state === 'failed') {
    const error = wasSending ? SENT_BEFORE_RELOAD : stringValue(record.error)
    if (error) item.error = error
  }
  return item
}

/**
 * The queues of all sessions. `noteSent` gets the files of prompts whose message
 * may have arrived: one that was being sent, or whose send got no clear answer.
 */
export function readStoredQueues(
  noteSent?: (ids: string[]) => void,
): Record<string, QueuedMessage[]> {
  const queues: Record<string, QueuedMessage[]> = {}
  for (const key of listKeys(STORAGE_PREFIXES.queues)) {
    const sessionId = key.slice(STORAGE_PREFIXES.queues.length)
    if (!sessionId) continue
    const raw = readItem(key)
    if (!raw) continue
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      continue
    }
    if (!Array.isArray(parsed)) continue
    const seen = new Set<string>()
    const items: QueuedMessage[] = []
    for (const entry of parsed) {
      const item = storedQueueItem(entry)
      if (!item || seen.has(item.id)) continue
      seen.add(item.id)
      items.push(item)
      const { state, maybeSent } = toRecord(entry) ?? {}
      if (state === 'sending' || maybeSent === true) noteSent?.(item.attachments ?? [])
    }
    if (items.length > 0) queues[sessionId] = orderQueueItems(items)
  }
  return queues
}

function serializableQueue(items: QueuedMessage[]) {
  return items.map((item) => ({
    id: item.id,
    text: item.text,
    createdAt: item.createdAt,
    state: item.state,
    ...(item.paused ? { paused: true } : {}),
    ...(item.error ? { error: item.error } : {}),
    ...(item.attachments?.length ? { attachments: item.attachments } : {}),
    ...(item.attachments?.some(mayHaveBeenSent) ? { maybeSent: true } : {}),
  }))
}

function writeStoredQueue(sessionId: string, items: QueuedMessage[]) {
  if (!sessionId) return
  // A failed write is fine: the in-memory queue still drains.
  if (items.length === 0) removeItem(queueKey(sessionId))
  else writeItem(queueKey(sessionId), JSON.stringify(serializableQueue(items)))
}

/** The stored queues, with a notice for each that says what came back. */
export function restoredQueues(): Pick<SessionsStore, 'queues' | 'queueNotices'> {
  const queues = readStoredQueues(noteMaybeSent)
  const queueNotices: Record<string, string> = {}
  for (const [sessionId, items] of Object.entries(queues)) {
    const count = items.length
    const failed = items.filter(isFailedQueueItem).length
    const paused = countPausedQueueItems(items)
    const held = [
      ...(failed > 0 ? [`${failed} failed`] : []),
      ...(paused > 0 ? [`${paused} paused`] : []),
    ].join(', ')
    queueNotices[sessionId] = `${count} queued message${
      count === 1 ? '' : 's'
    }${held ? ` (${held})` : ''} restored after reload`
  }
  return { queues, queueNotices }
}

/**
 * Persist app-side queues per session. Restored queues wait for the next
 * result or an explicit user action.
 */
export function persistQueues(api: SessionsApi): void {
  api.subscribe((state, previous) => {
    if (state.queues === previous.queues) return
    const ids = new Set([
      ...Object.keys(previous.queues),
      ...Object.keys(state.queues),
    ])
    for (const sessionId of ids) {
      if (state.queues[sessionId] === previous.queues[sessionId]) continue
      writeStoredQueue(sessionId, state.queues[sessionId] ?? [])
    }
  })
}
