// A study of the recorded captures. It lives under `mock/replay/` and is the one
// scenario that is not a seeded session: it keeps its own clock.
import type { MockScenario } from './types'

export const replayScenario: MockScenario = {
  id: 'replay',
  group: 'components',
  kind: 'replay',
  title: 'Replay — recorded captures (study)',
  blurb:
    'A study of five recorded Claude captures (recorded structure and timing, made-up content) played back through the real Transcript, crew rail and minimap. Choose a capture, play, pause, step, change the speed or scrub the clock; open an agent from the crew rail or a task card to read its branch, then go back. It keeps its own clock and is not a view of the app.',
  views: [
    {
      id: 'captures',
      label: 'captures',
      hint: 'five recorded captures · own clock · no requests',
    },
  ],
  notes: [
    'study',
    'real Transcript + crew rail + minimap',
    'play · pause · step · 1–10x · scrub',
    'agent branch view',
    'captures load as modules',
    'no requests',
  ],
}
