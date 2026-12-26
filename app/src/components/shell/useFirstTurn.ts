import { useEffect, useState } from 'react'
import type { FirstTurnHandoff, LoadedSession } from '../../sessions'
import { FIRST_TURN_WAIT_LIMIT } from '../FirstTurn'

export interface FirstTurnState {
  /** The draft sheet is still on screen. */
  active: boolean
  /** The lift may start: the first event is there, or the wait is over. */
  ready: boolean
  finish: () => void
}

/**
 * The first-turn lift is one-shot: it starts promoted, holds at rest for a
 * bounded moment until the live first event exists, then lands and drops the
 * handoff. The handoff arrives at a view that already shows the draft, so the
 * lift is active in the very render that brings it.
 */
export function useFirstTurn(
  handoff: FirstTurnHandoff | undefined,
  loaded: LoadedSession | undefined,
  onDone: (() => void) | undefined,
): FirstTurnState {
  const [landed, setLanded] = useState<FirstTurnHandoff>()
  const [waitedFor, setWaitedFor] = useState<FirstTurnHandoff>()
  const active = handoff !== undefined && landed !== handoff

  useEffect(() => {
    if (!active) return
    const timer = window.setTimeout(
      () => setWaitedFor(handoff),
      FIRST_TURN_WAIT_LIMIT,
    )
    return () => window.clearTimeout(timer)
  }, [active, handoff])

  return {
    active,
    ready:
      !active ||
      waitedFor === handoff ||
      (loaded?.events.some((entry) => entry.event.type === 'user') ?? false),
    finish: () => {
      setLanded(handoff)
      onDone?.()
    },
  }
}
