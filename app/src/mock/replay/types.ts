// The shapes of a recorded capture, as the replay study reads it.
import type { ReplayEvent } from '../../types'

export type FixtureName =
  | 'concurrent-2'
  | 'deep-3'
  | 'background-agent'
  | 'long-concurrency'
  | 'baseline-2turns'

export interface Arrival {
  i: number
  t: number
  type: string
  parent: string | null
  uuid: string
}

export interface FixtureData {
  name: FixtureName
  events: ReplayEvent[]
  arrivals: Arrival[]
  /** Arrival time of event 0, subtracted so replay starts at 0. */
  offset: number
  /** Last arrival minus the first, in milliseconds. */
  durationMs: number
}
