// The compaction strip above the composer: requested, working, done, failed.
// The durable record is the boundary in the transcript; this only mirrors it.
import { readCompactionMetadata } from '../model/compaction'
import { isQueueItemPaused } from '../queue-order'
import type { ReplayEvent } from '../types'
import type { CompactionUiState, LiveEvent, SessionsApi } from './types'

const COMPACTION_WORKING_DELAY_MS = 900
const COMPACTION_DONE_HOLD_MS = 12_000
const compactionWorkTimers = new Map<string, ReturnType<typeof setTimeout>>()
const compactionDoneTimers = new Map<string, ReturnType<typeof setTimeout>>()

export function isCompactPrompt(text: string): boolean {
  return text.trim() === '/compact'
}

export function setCompaction(
  api: SessionsApi,
  sessionId: string,
  next: CompactionUiState | null,
): void {
  api.setState((state) => {
    const compactions = { ...state.compactions }
    if (next) compactions[sessionId] = next
    else delete compactions[sessionId]
    return { compactions }
  })
}

function clearCompactionWorkTimer(sessionId: string): void {
  const timer = compactionWorkTimers.get(sessionId)
  if (timer === undefined) return
  clearTimeout(timer)
  compactionWorkTimers.delete(sessionId)
}

function clearCompactionDoneTimer(sessionId: string): void {
  const timer = compactionDoneTimers.get(sessionId)
  if (timer === undefined) return
  clearTimeout(timer)
  compactionDoneTimers.delete(sessionId)
}

export function clearCompaction(api: SessionsApi, sessionId: string): void {
  clearCompactionWorkTimer(sessionId)
  clearCompactionDoneTimer(sessionId)
  setCompaction(api, sessionId, null)
}

/** A done/failed strip is transient; a new prompt dismisses it. */
export function dismissCompactionNotice(api: SessionsApi, sessionId: string): void {
  const current = api.getState().compactions[sessionId]
  if (current && (current.phase === 'done' || current.phase === 'failed')) {
    clearCompaction(api, sessionId)
  }
}

function compactionTurnBusy(api: SessionsApi, sessionId: string): boolean {
  const state = api.getState().states[sessionId]
  return state?.requesting === true || state?.status === 'working'
}

/**
 * Requested becomes working only once the turn is actually alive. The bounded
 * 900ms transition covers a quiet start; the next state/assistant event
 * promotes immediately, and a result always ends the optimistic state.
 */
export function promoteCompaction(api: SessionsApi, sessionId: string): void {
  const current = api.getState().compactions[sessionId]
  if (!current || current.phase !== 'requested' || current.queued) return
  if (!compactionTurnBusy(api, sessionId)) return
  clearCompactionWorkTimer(sessionId)
  setCompaction(api, sessionId, { ...current, phase: 'working' })
}

function scheduleCompactionWorking(api: SessionsApi, sessionId: string): void {
  clearCompactionWorkTimer(sessionId)
  const timer = setTimeout(() => {
    compactionWorkTimers.delete(sessionId)
    promoteCompaction(api, sessionId)
  }, COMPACTION_WORKING_DELAY_MS)
  compactionWorkTimers.set(sessionId, timer)
}

/** An optimistic manual request; auto compaction never uses this path. */
export function requestCompaction(api: SessionsApi, sessionId: string, queued: boolean): void {
  // A boundary can land between the send POST and its response. The durable
  // done state wins; do not overwrite it with a late optimistic request.
  const current = api.getState().compactions[sessionId]
  if (current?.phase === 'done') return
  clearCompactionWorkTimer(sessionId)
  clearCompactionDoneTimer(sessionId)
  setCompaction(api, sessionId, {
    phase: 'requested',
    queued,
    at: Date.now(),
    metadata: null,
  })
  if (!queued) scheduleCompactionWorking(api, sessionId)
}

/** A queued `/compact` has reached the head of the queue and is being written. */
export function beginCompactionRun(api: SessionsApi, sessionId: string): void {
  clearCompactionDoneTimer(sessionId)
  setCompaction(api, sessionId, {
    phase: 'requested',
    queued: false,
    at: Date.now(),
    metadata: null,
  })
  scheduleCompactionWorking(api, sessionId)
}

export function failCompaction(api: SessionsApi, sessionId: string): void {
  const current = api.getState().compactions[sessionId]
  if (!current || current.phase === 'done' || current.phase === 'failed') return
  // A queued `/compact` has not run yet; an unrelated turn's result must not
  // turn it into a failure. Its own POST failure or a queue drop clears it.
  if (current.queued) return
  clearCompactionWorkTimer(sessionId)
  clearCompactionDoneTimer(sessionId)
  setCompaction(api, sessionId, {
    ...current,
    phase: 'failed',
    queued: false,
    metadata: null,
  })
}

function isMainThreadEvent(event: ReplayEvent): boolean {
  const record = event as Record<string, unknown>
  if (record.isSidechain === true) return false
  if (typeof record.parent_tool_use_id === 'string' && record.parent_tool_use_id) {
    return false
  }
  return true
}

export function noteCompactionBoundary(
  api: SessionsApi,
  sessionId: string,
  event: ReplayEvent,
): void {
  if (!isMainThreadEvent(event)) return
  const metadata = readCompactionMetadata(
    (event as Record<string, unknown>).compactMetadata,
  )
  clearCompactionWorkTimer(sessionId)
  clearCompactionDoneTimer(sessionId)
  setCompaction(api, sessionId, {
    phase: 'done',
    queued: false,
    at: Date.now(),
    metadata,
  })
  const timer = setTimeout(() => {
    compactionDoneTimers.delete(sessionId)
    const current = api.getState().compactions[sessionId]
    if (current?.phase === 'done') setCompaction(api, sessionId, null)
  }, COMPACTION_DONE_HOLD_MS)
  compactionDoneTimers.set(sessionId, timer)
}

/** Real turn activity is enough to leave the requested state. */
export function noteCompactionActivity(
  api: SessionsApi,
  sessionId: string,
  event: ReplayEvent,
): void {
  if (!isMainThreadEvent(event)) return
  if (
    event.type === 'assistant' ||
    event.type === 'stream_event' ||
    event.type === 'tool_progress' ||
    (event.type === 'system' && event.subtype === 'status')
  ) {
    promoteCompaction(api, sessionId)
  }
}

function promptTextOf(event: ReplayEvent): string {
  const message = (event as { message?: { content?: unknown } }).message
  const content = message?.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts: string[] = []
  for (const block of content) {
    if (!block || typeof block !== 'object') continue
    const record = block as Record<string, unknown>
    if (record.type === 'text' && typeof record.text === 'string') {
      parts.push(record.text)
    }
  }
  return parts.join('\n')
}

function latestCompactPrompt(events: readonly LiveEvent[]): number {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]?.event
    if (!event || event.type !== 'user') continue
    if (!isMainThreadEvent(event)) continue
    if (isCompactPrompt(promptTextOf(event))) return index
  }
  return -1
}

function latestBoundary(events: readonly LiveEvent[]): number {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]?.event
    if (
      event &&
      event.type === 'system' &&
      event.subtype === 'compact_boundary' &&
      isMainThreadEvent(event)
    ) {
      return index
    }
  }
  return -1
}

export function clearQueuedCompactionIfGone(api: SessionsApi, sessionId: string): void {
  const current = api.getState().compactions[sessionId]
  if (!current?.queued) return
  const items = api.getState().queues[sessionId] ?? []
  const stillQueued = items.some(
    (item) =>
      (item.state === 'queued' || item.state === 'sending') &&
      !isQueueItemPaused(item) &&
      isCompactPrompt(item.text),
  )
  if (!stillQueued) clearCompaction(api, sessionId)
}

/**
 * Load can race the boundary while another session was selected. Reconcile the
 * in-memory notice against the merged transcript: a boundary after the latest
 * `/compact` prompt wins, an idle request without one fails, and a queued
 * command stays requested only while its queue row still exists.
 */
export function reconcileCompaction(api: SessionsApi, sessionId: string): void {
  const current = api.getState().compactions[sessionId]
  if (!current) return
  const events = api.getState().loaded[sessionId]?.events ?? []
  const prompt = latestCompactPrompt(events)
  const boundary = latestBoundary(events)
  if (prompt >= 0 && boundary > prompt) {
    clearCompaction(api, sessionId)
    return
  }
  if (current.queued) {
    clearQueuedCompactionIfGone(api, sessionId)
    return
  }
  if (current.phase === 'done') return
  if (!compactionTurnBusy(api, sessionId)) failCompaction(api, sessionId)
}
