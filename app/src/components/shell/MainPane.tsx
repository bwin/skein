import { useState } from 'react'
import type { HeaderStats } from '../../selectors/stats'
import { useSessionsStore } from '../../sessions'
import type { SessionStatus } from '../../sessions'
import { useSessionSettings } from '../../sessions/session-settings'
import type { SessionWord } from '../../status'
import { DraftEmpty } from '../DraftEmpty'
import { FirstTurnPane } from '../FirstTurn'
import { SessionMinimapWaiting } from '../SessionMinimap'
import { MainTranscript } from './MainTranscript'
import { SessionComposer } from './SessionComposer'
import type { PromptRef } from './SessionComposer'
import type { SessionIntro, ShownSession } from './shown-session'
import { useCompactionStatus } from './useCompactionStatus'
import type { FirstTurnState } from './useFirstTurn'
import type { SessionStops } from './useSessionStops'

interface MainPaneProps {
  /** The session and what can be done with it. */
  shown: ShownSession
  status: SessionStatus
  /** The status as it is written. */
  word: SessionWord
  stats: HeaderStats
  firstTurn: FirstTurnState
  stops: SessionStops
  promptRef?: PromptRef
  /** A subagent is shown instead. The pane stays mounted and keeps its state. */
  hidden: boolean
  onSelectTask: (taskId: string | null) => void
}

/** The transcript area of the main session with the composer over it. */
export function MainPane({
  shown,
  status,
  word,
  stats,
  firstTurn,
  stops,
  promptRef,
  hidden,
  onSelectTask,
}: MainPaneProps) {
  const { session, loaded, state, model, intro, firstTurn: handoff } = shown
  const wide = useSessionsStore((store) => store.settings.wideMinimap)
  const settings = useSessionSettings(session, state, status, shown.startChoices)
  const compaction = useCompactionStatus(session.id)
  // A view that starts without a transcript reserves the map rail from its
  // first paint, so the first turn cannot narrow the shell. Any other session
  // gets the map once it has entries.
  const [startsEmpty] = useState(Boolean(intro ?? handoff))
  const hasMinimap = startsEmpty || model.entries.length > 0

  // The sheet that leaves in a first turn is the intro that was here before it.
  const sheet: SessionIntro | undefined =
    intro ??
    (firstTurn.active ? { cwd: handoff?.cwd ?? session.cwd } : undefined)

  return (
    <div
      className={`session-view-pane is-main${hasMinimap ? ' has-minimap' : ''}${
        hasMinimap && wide ? ' is-wide-minimap' : ''
      }`}
      hidden={hidden}
    >
      {loaded?.error && loaded.events.length === 0 ? (
        <div className="app-state">
          <div className="state-title is-error">session failed to open</div>
          <div className="state-note">{loaded.error}</div>
        </div>
      ) : (
        <FirstTurnPane
          active={firstTurn.active}
          ready={firstTurn.ready}
          onDone={firstTurn.finish}
          sheet={sheet ? <DraftEmpty {...sheet} /> : null}
          waitingRail={hasMinimap ? <SessionMinimapWaiting wide={wide} /> : null}
          transcript={
            intro ? null : (
              <MainTranscript
                session={session}
                loaded={loaded}
                state={state}
                model={model}
                stats={stats}
                appliedEffort={settings.appliedEffort ?? ''}
                compaction={compaction}
                hasMinimap={hasMinimap}
                wideMinimap={wide}
                onSelectTask={onSelectTask}
              />
            )
          }
        />
      )}
      <SessionComposer
        shown={shown}
        status={status}
        word={word}
        settings={settings}
        compaction={compaction}
        stops={stops}
        promptRef={promptRef}
        startExpanded={startsEmpty}
      />
    </div>
  )
}
