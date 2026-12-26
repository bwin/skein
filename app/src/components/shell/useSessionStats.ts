import { useMemo } from 'react'
import type { ReplayModel } from '../../model'
import {
  countMessages,
  selectSessionStats,
  sumResultTokens,
  type HeaderStats,
} from '../../selectors/stats'
import { summarizeSession } from '../../sessions'
import type { LoadedSession, SessionMeta } from '../../sessions'

/** The header stats of the whole session; also the figures of its crew card. */
export function useSessionStats(
  session: SessionMeta,
  loaded: LoadedSession | undefined,
  model: ReplayModel,
): HeaderStats {
  const input = useMemo(() => {
    const { costUsd, turns } = summarizeSession(session, loaded)
    return {
      cost: costUsd,
      turns,
      messages: countMessages(loaded?.events ?? []),
      resultTokens: sumResultTokens(loaded?.events ?? []),
      indexedAgents: session.agents,
    }
  }, [session, loaded])
  return useMemo(() => selectSessionStats(model, input), [model, input])
}
