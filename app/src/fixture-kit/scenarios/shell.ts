// Session shell scenarios: the rail states, the draft, the first-turn lift and
// the two-pane crew.
import type { SessionMeta } from '../../sessions'
import type { ReplayEvent } from '../../types'
import { eventBuilders, text } from '../events'
import { FIRST_TURN_PROMPT, FIRST_TURN_REPLY } from '../shared'
import { sessionMeta } from '../workspace'
import type { MockScenario } from './types'

const { user, assistant, result } = eventBuilders('mock-shell')

/** One rail row per session status. */
export const shellRows: SessionMeta[] = [
  sessionMeta({
    id: 'mock-idle-1024abcd',
    title: 'Make the importer stream large harvests',
    costUsd: 0.842,
    status: 'idle',
    minutesAgo: 4,
  }),
  sessionMeta({
    id: 'mock-active-22f9c0de',
    title: 'Wire the picking queue into the planner',
    costUsd: 1.204,
    agents: 2,
    status: 'active',
    minutesAgo: 9,
  }),
  sessionMeta({
    id: 'mock-work-38b1a7c2',
    title: 'Design the tree row overview',
    costUsd: 0.376,
    agents: 1,
    status: 'working',
    minutesAgo: 14,
  }),
  sessionMeta({
    id: 'mock-exit-49d2e6f1',
    title: 'Spike: record the frost alarm messages',
    costUsd: 0.733,
    agents: 1,
    status: 'exited',
    minutesAgo: 51,
  }),
  sessionMeta({
    id: 'mock-error-5ae3f802',
    title: 'Investigate the harvest export crash',
    costUsd: 0.088,
    status: 'error',
    minutesAgo: 140,
  }),
]

export const statesScenario: MockScenario = {
  id: 'session-states',
  group: 'session shell',
  kind: 'states',
  title: 'Session shell states',
  blurb:
    'The rail at rest: every status dot, an empty index, a filter with no matches and an API that never connected.',
  views: [
    {
      id: 'rows',
      label: 'status rows',
      hint: 'idle · active · working · stopped · error',
      sessions: shellRows,
    },
    {
      id: 'empty',
      label: 'empty list',
      hint: 'zero sessions on disk',
      sessions: [],
    },
    {
      id: 'no-results',
      label: 'no filter results',
      hint: 'filter is set, nothing matches',
      sessions: shellRows,
      filter: 'webhook retry',
    },
    {
      id: 'offline',
      label: 'API offline',
      hint: 'connection failed before the index loaded · try again reconnects',
      sessions: [],
      connection: 'unsupported',
    },
  ],
  notes: [
    'the real titlebar, rail and states',
    'seeded store',
    'below 1100px the rail is a drawer, as in the app',
  ],
}

export const draftScenario: MockScenario = {
  id: 'draft',
  group: 'session shell',
  kind: 'draft',
  title: 'New session draft',
  blurb:
    'The real SessionView over a seeded draft: the session header, the DraftEmpty pane, the reserved waiting minimap rail and the expanded Composer. Everything is local; a send is refused, so no session is created and no model is called.',
  views: [
    {
      id: 'parity',
      label: 'draft parity',
      hint: 'draft empty pane · waiting map rail · expanded Composer',
    },
    {
      id: 'offline',
      label: 'server gone',
      hint: 'the offline message covers the empty state · the composer stays',
      connection: 'unsupported',
    },
  ],
  notes: [
    'real SessionView, draft data',
    'waiting minimap rail',
    'expanded Composer',
    'same shell as live',
    'no create POST',
    'no mic in a browser build',
  ],
}

const firstTurnEvents: ReplayEvent[] = [
  user(FIRST_TURN_PROMPT),
  assistant([text(FIRST_TURN_REPLY)]),
  result({ costUsd: 0.002, turns: 1, durationMs: 900 }),
]

export const firstTurnScenario: MockScenario = {
  id: 'first-turn',
  group: 'session shell',
  kind: 'first-turn',
  title: 'First-turn lift',
  blurb:
    'Variant 01c as the app plays it: the real SessionView holds the draft sheet, and trigger gives that same view the session’s data with the first-turn handoff. The draft sheet exits through the clipped pane while the transcript and its minimap rise together on one 960ms progress value. Reset returns to the held draft; replay plays the lift again. All local; no session exists.',
  meta: sessionMeta({
    id: 'mock-first-turn-01c',
    title: 'Tighten the watering schedule',
    status: 'working',
    costUsd: 0,
  }),
  showCrew: false,
  views: [
    {
      id: 'motion',
      label: 'motion · 960 ms',
      hint: 'reset holds the draft · trigger plays 960 ms · replay restarts · reduced = 360 ms opacity',
      events: firstTurnEvents,
      status: 'working',
      requesting: true,
    },
  ],
  notes: [
    '01c · full-pane lift',
    'real SessionView, draft then session data',
    'map enters from below',
    'first composer expanded',
    'draft sheet + cwd bar exits',
    'one p · no stagger',
    'reset · trigger · replay',
    'reduced = 360 ms crossfade',
  ],
}

export const crewTwoScenario: MockScenario = {
  id: 'crew-two-subagents',
  group: 'session shell',
  kind: 'crew-two',
  title: 'Study — crew with two subagent sessions',
  blurb:
    'A study, not the app: the crew column drawn as a 420–520px workspace instead of the card list the app shows: one completed and one running subagent, stacked 50/50, each with its own header, transcript and footer. The parent keeps its production minimap and main composer; each subagent pane gets the same navigation but no composer.',
  views: [
    {
      id: 'split',
      label: 'two panes',
      hint: 'one done · one running · 3 minimaps · click a pane or FOCUS · widths 420/460/520',
    },
  ],
  notes: [
    'crew 460 default',
    'two panes · equal height',
    '3 production minimaps',
    'parent + pane maps + turn lanes',
    'independent scroll',
    'parent composer · inert',
    'replaces the crew list',
  ],
}
