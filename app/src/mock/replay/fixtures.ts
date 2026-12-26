// The captures the replay study offers. Each one is a module that loads on
// demand, so the gallery never fetches a file and a build holds no capture
// outside a script chunk.
import type { FixtureName } from './types'

export interface FixtureOption {
  name: FixtureName
  note: string
}

export const FIXTURES: readonly FixtureOption[] = [
  { name: 'concurrent-2', note: 'two agents, 5.2s overlap' },
  { name: 'deep-3', note: 'nested spawn, depth 2' },
  { name: 'background-agent', note: 'async across turns' },
  { name: 'long-concurrency', note: 'two agents, heartbeats' },
  { name: 'baseline-2turns', note: 'no subagents' },
]

export const DEFAULT_FIXTURE: FixtureName = 'concurrent-2'

/** The event stream and the arrival times of one capture, as text. */
export interface CaptureText {
  events: string
  arrivals: string
}

type Module = Promise<{ default: string }>

const both = (events: Module, arrivals: Module): Promise<CaptureText> =>
  Promise.all([events, arrivals]).then(([e, a]) => ({ events: e.default, arrivals: a.default }))

const CAPTURES: Record<FixtureName, () => Promise<CaptureText>> = {
  'concurrent-2': () =>
    both(
      import('../../../../fixtures/concurrent-2.jsonl?raw'),
      import('../../../../fixtures/concurrent-2.arrivals.jsonl?raw'),
    ),
  'deep-3': () =>
    both(
      import('../../../../fixtures/deep-3.jsonl?raw'),
      import('../../../../fixtures/deep-3.arrivals.jsonl?raw'),
    ),
  'background-agent': () =>
    both(
      import('../../../../fixtures/background-agent.jsonl?raw'),
      import('../../../../fixtures/background-agent.arrivals.jsonl?raw'),
    ),
  'long-concurrency': () =>
    both(
      import('../../../../fixtures/long-concurrency.jsonl?raw'),
      import('../../../../fixtures/long-concurrency.arrivals.jsonl?raw'),
    ),
  'baseline-2turns': () =>
    both(
      import('../../../../fixtures/baseline-2turns.jsonl?raw'),
      import('../../../../fixtures/baseline-2turns.arrivals.jsonl?raw'),
    ),
}

export function loadCaptureText(name: FixtureName): Promise<CaptureText> {
  return CAPTURES[name]()
}
