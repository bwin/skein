// Small updates of the session store that the stubs share. They only change
// local state; nothing here can reach the server.
import {
  useSessionsStore,
  type SessionState,
} from '../../sessions'
import { patchEvents } from '../../sessions/history'
import type { ReplayEvent } from '../../types'

export type SessionsState = ReturnType<typeof useSessionsStore.getState>

/** The names of the members of a store that are functions. */
export type ActionName<S> = {
  [K in keyof S]: S[K] extends (...args: never[]) => unknown ? K : never
}[keyof S]

export type SessionAction = ActionName<SessionsState>

export const sessionsState = (): SessionsState => useSessionsStore.getState()

/** A record without one of its keys. */
export function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  return Object.fromEntries(
    Object.entries(record).filter(([name]) => name !== key),
  )
}

let sequence = 0

/** Ids of things the page adds while it runs: counted, never random. */
export function localId(prefix: string): string {
  sequence += 1
  return `fixture-${prefix}-${sequence}`
}

/** Restart the counter, so a scenario replays with the same ids. */
export function resetLocalIds(): void {
  sequence = 0
}

/** Append stream events and mark the session as just updated. */
export function appendEvents(sessionId: string, events: ReplayEvent[]): void {
  patchEvents(useSessionsStore, sessionId, (current) =>
    events.length === 0
      ? current
      : [...current, ...events.map((event) => ({ t: 0, event }))],
  )
  useSessionsStore.setState((state) => ({
    sessions: state.sessions.map((session) =>
      session.id === sessionId ? { ...session, updatedAt: Date.now() } : session,
    ),
  }))
}

/** Patch a session's process state and keep its rail row on the same status. */
export function patchState(
  sessionId: string,
  patch: Partial<SessionState>,
): void {
  useSessionsStore.setState((state) => {
    const current = state.states[sessionId]
    const status = patch.status
    return {
      states: current
        ? { ...state.states, [sessionId]: { ...current, ...patch } }
        : state.states,
      sessions: status
        ? state.sessions.map((session) =>
            session.id === sessionId ? { ...session, status } : session,
          )
        : state.sessions,
    }
  })
}
