// One session of the store, read the way the production session view reads it.
import { useMemo } from 'react'
import { buildModel, buildTurnFooters } from '../model'
import { useSessionsStore } from '../sessions'

export function useLiveSession(sessionId: string) {
  const loaded = useSessionsStore((store) => store.loaded[sessionId])
  const state = useSessionsStore((store) => store.states[sessionId])
  const effort = useSessionsStore(
    (store) => store.sessionSettings[sessionId]?.applied?.effort ?? '',
  )
  const session = useSessionsStore(
    (store) => store.sessions.find((item) => item.id === sessionId) ?? null,
  )
  const events = loaded?.events
  const startedAt = state?.startedAt ?? null
  const model = useMemo(
    () => buildModel((events ?? []).map((entry) => entry.event)),
    [events],
  )
  const footers = useMemo(
    () => buildTurnFooters(model, events ?? [], { effort, startedAt }),
    [model, events, effort, startedAt],
  )
  return { session, loaded, state, model, footers }
}
