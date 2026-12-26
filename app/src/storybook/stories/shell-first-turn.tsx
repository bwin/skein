import { useState, useMemo, useLayoutEffect } from 'react'
import { buildModel } from '../../model'
import type { LoadedSession, SessionState } from '../../sessions'
import { useSessionsStore } from '../../sessions'
import { SessionView } from '../../components/SessionView'
import { SB_FIRST_TURN_EVENTS } from '../../fixture-kit/specimens/turns'
import { SB_PRIMARY_SESSION, SB_SESSION_SETTINGS } from '../../fixture-kit/specimens/store-records'
import { SB_SESSION_ID } from '../../fixture-kit/specimens/audit-session'
import type { Ordered, Story, StoryContext } from './types'

const FIRST_TURN_STORY_ID = 'sbx-first-turn-lift'
// One object: the lift knows its handoff by identity.
const HANDOFF = { sessionId: FIRST_TURN_STORY_ID, cwd: SB_PRIMARY_SESSION.cwd }

function FirstTurnStory({ variant }: StoryContext) {
  const [run, setRun] = useState(0)
  const [active, setActive] = useState(true)
  const loaded = useMemo<LoadedSession>(
    () => ({
      events: SB_FIRST_TURN_EVENTS.map((event, index) => ({
        t: index * 900,
        event,
      })),
      loaded: true,
      loading: false,
      error: null,
      truncated: false,
      dropped: 0,
      version: SB_FIRST_TURN_EVENTS.length,
    }),
    [],
  )
  const model = useMemo(
    () => buildModel(SB_FIRST_TURN_EVENTS),
    [],
  )
  // A dedicated id keeps the first-turn story free of the queued prompts the
  // shared fixture session carries; its applied settings are seeded locally.
  const session = useMemo(
    () => ({
      ...SB_PRIMARY_SESSION,
      id: FIRST_TURN_STORY_ID,
      title: 'Tighten the watering schedule',
      costUsd: null,
      agents: 0,
      status: 'working' as const,
    }),
    [],
  )
  useLayoutEffect(() => {
    const previous =
      useSessionsStore.getState().sessionSettings[FIRST_TURN_STORY_ID]
    useSessionsStore.setState((state) => ({
      sessionSettings: {
        ...state.sessionSettings,
        [FIRST_TURN_STORY_ID]:
          state.sessionSettings[SB_SESSION_ID] ??
          SB_SESSION_SETTINGS[SB_SESSION_ID],
      },
    }))
    return () => {
      useSessionsStore.setState((state) => {
        const next = { ...state.sessionSettings }
        if (previous) next[FIRST_TURN_STORY_ID] = previous
        else delete next[FIRST_TURN_STORY_ID]
        return { sessionSettings: next }
      })
    }
  }, [])
  const state = useMemo<SessionState>(
    () => ({
      sessionId: FIRST_TURN_STORY_ID,
      status: 'working',
      processStatus: 'requesting',
      revision: 1,
      updatedAt: Date.now(),
      cwd: SB_PRIMARY_SESSION.cwd,
      permissionMode: SB_PRIMARY_SESSION.permissionMode,
      model: SB_PRIMARY_SESSION.model,
      startedAt: Date.now(),
      exitCode: null,
      eventCount: SB_FIRST_TURN_EVENTS.length,
      stopping: false,
      requesting: true,
      perTaskStop: true,
      stderr: [],
    }),
    [],
  )
  const replay = () => {
    setActive(true)
    setRun((value) => value + 1)
  }
  return (
    <div className="sb-first-turn-story">
      <div className="sb-first-turn-bar">
        <div className="sb-first-turn-copy">
          <span className="sb-section-kicker">first turn · 01c</span>
          <span className="sb-first-turn-note">
            960ms shared progress · seam locked · reduced motion is a 360ms crossfade
          </span>
        </div>
        <span className="sb-muted">
          run {run + 1} · {active ? 'playing' : 'landed'}
        </span>
        <button type="button" className="btn" onClick={replay}>
          replay transition
        </button>
      </div>
      <div className="sb-app-frame">
        <SessionView
          key={`first-turn:${variant}:${run}`}
          session={session}
          loaded={loaded}
          state={state}
          model={model}
          firstTurn={active ? HANDOFF : undefined}
          onFirstTurnDone={() => setActive(false)}
        />
      </div>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'first-turn',
    order: 410,
    level: 'views',
    title: 'First turn',
    blurb:
      'The one-shot draft → first-session lift: the real SessionView/Transcript and its real minimap rise together from a full pane below while the inert draft sheet exits at the same rate, sharing one edge for 960ms. The map travels inside the transcript layer; only the draft reserves the rail column. The first composer opens expanded.',
    source: 'app/src/components/FirstTurn.tsx',
    variants: [{ id: 'motion', label: 'motion · 960 ms' }],
    layout: 'app',
    previewHeight: 360,
    canvasHeight: 820,
    notes: [
      'Variant 01c from brand/first-turn.html: one progress value drives both layers for 960ms with cubic-bezier(.4,.05,.35,1); there is no stagger and no crossfade in normal motion.',
      'The draft sheet is inset to the map column’s left in the clipped transcript pane and includes its working-directory bar and empty state. The live transcript and its real map start exactly one pane height below and end at the app’s normal top alignment.',
      'The sheet is the element the draft was showing, made inert and aria-hidden for its exit; it is not a copy. The header, the pane and the composer stay the same elements too. The live side is the real Transcript renderer.',
      'The real minimap is inside `.first-turn-transcript` with the transcript, including its left turn lane, so both enter from below on the same progress value. There is no live waiting state and no swap at landing; the draft shell alone reserves the map column and lane. The sheet stops at that column’s left edge.',
      'The composer is the draft’s own and stays as it was, open or folded. This story starts at the promotion, so it opens expanded.',
      'Only a successful first draft send can set the handoff. Selecting a session, switching, reloading and later sends do not. A failed create or send leaves the draft — including its text and attachment chips — in place and never shows the overlay; after a send failure, retry reuses the already-created session instead of creating a duplicate.',
      'The shell is fixed: header and transcript pane bounds do not change during the motion (the header is one row in the draft too, so nothing of it moves at the first send), and the composer dock is an absolute overlay. The crew rail opens from the draft’s closed state only when the user asks for it, so it cannot narrow the moving transcript mid-flight or snap 300px at the end.',
      'Reduced motion keeps the same progress driver for 360ms but uses opacity only: no travel and no stagger. The OS preference is read when the pane is mounted.',
    ],
    behavior: [
      'Switch to the story and the lift plays once on mount; replay transition remounts the real SessionView and plays it again.',
      'Pause the tab mid-motion and the draft sheet and transcript still share one edge; the live transcript is 0px visible at rest and at the pane top when finished.',
      'At reset the whole live layer, map included, is one pane below the clip; trigger and replay bring both up together. No map appears or swaps at the end, and the sheet never travels over the map column.',
      'The composer remains the real Composer and starts expanded; it is usable immediately, though no prompt is posted from the storybook.',
      'The storybook harness blocks the session API; the fixture events are local and nothing is created.',
    ],
    accessibility: [
      'The exiting sheet carries aria-hidden and the inert attribute, so its working-directory field cannot trap focus.',
      'The live SessionView, transcript and composer remain the real labelled surfaces; the promotion adds no second shell.',
      'Reduced motion is honored from prefers-reduced-motion: reduce and removes all travel.',
    ],
    usedIn: [{ label: 'App shell (first successful draft send)' }],
    render: (context) => <FirstTurnStory {...context} />,
  },
]
