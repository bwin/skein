// Frames of the global event stream into the store, one function per kind.
import { SSE_KINDS } from '../../shared/sse.mjs'
import { toRecord } from '../model/values'
import type { ReplayEvent } from '../types'
import {
  clearCompaction,
  failCompaction,
  noteCompactionActivity,
  noteCompactionBoundary,
  promoteCompaction,
} from './compaction'
import { drainQueue } from './drain'
import { appendLiveEvent, withState } from './history'
import { applyServerEcho } from './live-echo'
import {
  normalizeEvent,
  normalizeSessionList,
  normalizeState,
  stringValue,
} from './normalize'
import { keepQueueWaiting, processEnded } from './queue'
import { liveProcess, stateApplied } from './send'
import type { SessionsApi, SessionState } from './types'

type Frame = Record<string, unknown>

function onHello(api: SessionsApi, frame: Frame): void {
  const states: Record<string, SessionState> = {}
  for (const item of Array.isArray(frame.sessions) ? frame.sessions : []) {
    const value = normalizeState(item)
    if (value) states[value.sessionId] = value
  }
  const defaultCwd = stringValue(frame.defaultCwd)
  const before = api.getState().states
  api.setState({
    connection: 'open',
    error: null,
    // hello is a full snapshot of the server's attached sessions; replacing
    // also clears stale dots after a dev-server restart.
    states,
    ...(defaultCwd ? { defaultCwd } : {}),
  })
  // The end of a process may have fallen into a connection break.
  for (const id of Object.keys(before)) {
    if (liveProcess(before[id]) && !liveProcess(states[id])) keepQueueWaiting(api, id)
  }
}

function onIndex(api: SessionsApi, frame: Frame): void {
  const defaultCwd = stringValue(frame.defaultCwd)
  api.setState({
    sessions: normalizeSessionList(frame.sessions),
    ...(defaultCwd ? { defaultCwd } : {}),
  })
}

function onState(api: SessionsApi, frame: Frame): void {
  const value = normalizeState(frame.state)
  if (!value) return
  const id = value.sessionId
  const before = api.getState().states[id]
  api.setState((state) => ({
    states: withState(state.states, id, value),
    sessions: state.sessions.map((session) =>
      session.id === id
        ? {
            ...session,
            status: value.status,
            updatedAt: Math.max(session.updatedAt, Date.now()),
          }
        : session,
    ),
  }))
  // The frame can be older than what a POST has answered since.
  if (processEnded(api.getState().states[id])) {
    clearCompaction(api, id)
    // Once, when it ends: a later frame must not talk over what the user did.
    if (!processEnded(before)) keepQueueWaiting(api, id)
  } else if (value.requesting === true || value.status === 'working') {
    // A queued command is promoted only when it reaches the queue head, not
    // because an earlier, unrelated turn happens to be working.
    promoteCompaction(api, id)
  }
  stateApplied(api, id)
}

/** The server's own copy of a prompt this page sent. */
function isServerEcho(event: ReplayEvent): boolean {
  return (
    event.type === 'user' &&
    event.skein_local === true &&
    event.skein_pending !== true
  )
}

function onEvent(api: SessionsApi, frame: Frame): void {
  const sessionId = stringValue(frame.sessionId)
  if (!sessionId) return
  const entry = normalizeEvent(frame)
  if (!entry) return
  const { event } = entry
  const isBoundary =
    event.type === 'system' && event.subtype === 'compact_boundary'
  if (isBoundary) noteCompactionBoundary(api, sessionId, event)
  if (isServerEcho(event)) applyServerEcho(api, sessionId, entry)
  else appendLiveEvent(api, sessionId, entry)

  // A result ends the current turn. The queue is app-side, so this is the
  // only moment the next prompt may be written, and only one at a time.
  if (event.type === 'result') {
    // The boundary is emitted before the turn result in the live stream. A
    // result without one means the manual compaction did not complete; the
    // optimistic seam must not stay stuck in a working state. A boundary
    // that somehow trails the result still overrides this failure.
    failCompaction(api, sessionId)
    void drainQueue(api, sessionId)
  } else if (!isBoundary) {
    noteCompactionActivity(api, sessionId, event)
  }
}

/** One raw frame. What cannot be read, or has an unknown kind, is ignored. */
export function handleMessage(api: SessionsApi, raw: string): void {
  let message: unknown
  try {
    message = JSON.parse(raw)
  } catch {
    return
  }
  const frame = toRecord(message)
  switch (frame?.kind) {
    case SSE_KINDS.hello:
      return onHello(api, frame)
    case SSE_KINDS.index:
      return onIndex(api, frame)
    case SSE_KINDS.state:
      return onState(api, frame)
    case SSE_KINDS.event:
      return onEvent(api, frame)
  }
}
