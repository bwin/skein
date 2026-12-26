// A session's transcript in the store: disk history merged with the live
// buffer, and the few ways to change it.
import { userEventKey } from '../transcript-attachments'
import type {
  LiveEvent,
  LoadedSession,
  SessionMeta,
  SessionsApi,
  SessionsConnection,
  SessionState,
} from './types'

export function emptyLoaded(): LoadedSession {
  return {
    events: [],
    loaded: false,
    loading: false,
    error: null,
    truncated: false,
    dropped: 0,
    version: 0,
  }
}

/** Disk history plus a live buffer, deduped by uuid (and local prompts by text). */
export function mergeEvents(imported: LiveEvent[], live: LiveEvent[]): LiveEvent[] {
  const output: LiveEvent[] = []
  const seen = new Set<string>()
  const importedPromptCounts = new Map<string, number>()

  for (const entry of imported) {
    const uuid = typeof entry.event.uuid === 'string' ? entry.event.uuid : ''
    if (uuid) {
      if (seen.has(uuid)) continue
      seen.add(uuid)
    }
    if (entry.event.type === 'user') {
      const key = userEventKey(entry.event)
      if (key) importedPromptCounts.set(key, (importedPromptCounts.get(key) ?? 0) + 1)
    }
    output.push(entry)
  }

  for (const entry of live) {
    const uuid = typeof entry.event.uuid === 'string' ? entry.event.uuid : ''
    if (uuid && seen.has(uuid)) continue
    if (uuid) seen.add(uuid)
    if (entry.event.skein_local === true && entry.event.type === 'user') {
      const key = userEventKey(entry.event)
      const count = importedPromptCounts.get(key) ?? 0
      if (count > 0) {
        importedPromptCounts.set(key, count - 1)
        continue
      }
    }
    output.push(entry)
  }

  return output
}

export function upsertSession(list: SessionMeta[], session: SessionMeta): SessionMeta[] {
  const index = list.findIndex((item) => item.id === session.id)
  if (index < 0) return [...list, session]
  const next = list.slice()
  next[index] = { ...next[index], ...session }
  return next
}

export function updateLoaded(
  loaded: Record<string, LoadedSession>,
  id: string,
  update: (current: LoadedSession) => LoadedSession,
): Record<string, LoadedSession> {
  const current = loaded[id] ?? emptyLoaded()
  return { ...loaded, [id]: update(current) }
}

/**
 * Command responses are snapshots taken before an SSE state may have arrived.
 * The server stamps every state; keep the newest one.
 */
function mergeState(
  previous: SessionState | undefined,
  next: SessionState,
): SessionState {
  if (!previous) return next
  if (next.revision !== previous.revision) {
    return next.revision > previous.revision ? next : previous
  }
  return next.updatedAt > previous.updatedAt ? next : previous
}

/** The state map with a server answer merged in; null leaves it as it is. */
export function withState(
  states: Record<string, SessionState>,
  id: string,
  next: SessionState | null,
): Record<string, SessionState> {
  return next ? { ...states, [id]: mergeState(states[id], next) } : states
}

/**
 * Change the transcript rows of a loaded session. Returning the same array
 * means nothing changed: the version, and with it the model, stays.
 */
export function patchEvents(
  api: SessionsApi,
  sessionId: string,
  update: (events: LiveEvent[]) => LiveEvent[],
): void {
  api.setState((state) => {
    const current = state.loaded[sessionId]
    if (!current) return {}
    const events = update(current.events)
    if (events === current.events) return {}
    return {
      loaded: {
        ...state.loaded,
        [sessionId]: { ...current, events, version: current.version + 1 },
      },
    }
  })
}

/** The list without the events `drop` picks; the same array if it picks none. */
export function withoutEvents(
  events: LiveEvent[],
  drop: (event: LiveEvent['event']) => boolean,
): LiveEvent[] {
  const kept = events.filter((entry) => !drop(entry.event))
  return kept.length === events.length ? events : kept
}

/** A partial message does not change the transcript model. */
function isModelEvent(event: LiveEvent['event']): boolean {
  return event.type !== 'stream_event'
}

/** Append one live event; a session that is not loaded takes none. */
export function appendLiveEvent(
  api: SessionsApi,
  sessionId: string,
  entry: LiveEvent,
): void {
  const { loaded } = api.getState()
  if (!loaded[sessionId]) return
  api.setState({
    loaded: updateLoaded(loaded, sessionId, (current) => ({
      ...current,
      events: [...current.events, entry],
      version: isModelEvent(entry.event) ? current.version + 1 : current.version,
    })),
  })
}

/**
 * How many sessions the list holds; null when nothing could be read: the server
 * cannot be reached and no list was read before the break.
 */
export function listedCount(state: {
  connection: SessionsConnection
  sessions: readonly SessionMeta[]
}): number | null {
  if (state.sessions.length === 0 && state.connection === 'unsupported') return null
  return state.sessions.length
}
