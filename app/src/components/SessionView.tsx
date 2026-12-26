import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { sessionWord } from '../status'
import { crewOrder } from './CrewRail'
import { CrewPane } from './shell/CrewPane'
import { MainPane } from './shell/MainPane'
import type { PromptRef } from './shell/SessionComposer'
import { SessionTop } from './shell/SessionTop'
import type { ShownSession } from './shell/shown-session'
import { TaskPane } from './shell/TaskPane'
import { useCrewPane } from './shell/useCrewPane'
import { useFirstTurn } from './shell/useFirstTurn'
import { useSessionStats } from './shell/useSessionStats'
import { useSessionStops } from './shell/useSessionStops'

interface SessionViewProps extends ShownSession {
  /** App-owned rail state; omit for stories and standalone renders. */
  railVisible?: boolean
  onToggleRail?: () => void
  promptRef?: PromptRef
}

/**
 * One session: header, banners, the main pane or one subagent's, and the crew
 * rail. The panes share the header, so selecting a subagent changes its data.
 * Render it with the session's `instanceKey`: a draft and the session it
 * becomes are one instance, any other session is another.
 */
export function SessionView({
  railVisible = false,
  onToggleRail,
  promptRef,
  ...shown
}: SessionViewProps) {
  const { session, loaded, state, model, hasCrew = true } = shown
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const firstTurn = useFirstTurn(shown.firstTurn, loaded, shown.onFirstTurnDone)
  const stops = useSessionStops(session.id, model, state?.perTaskStop === true)
  const { clearTaskError } = stops
  const selectTask = useCallback(
    (taskId: string | null) => {
      setSelectedTaskId(taskId)
      clearTaskError()
    },
    [clearTaskError],
  )

  // A selected task that disappears from the model falls back to main instead
  // of leaving the center pane empty.
  const task = selectedTaskId ? (model.tasks[selectedTaskId] ?? null) : null
  useEffect(() => {
    if (selectedTaskId && !model.tasks[selectedTaskId]) setSelectedTaskId(null)
  }, [model.tasks, selectedTaskId])

  // The picker and the rail share one order: main is position 1, then these.
  const crewItems = useMemo(() => crewOrder(model), [model])
  const crew = useCrewPane({
    items: crewItems,
    selectedTaskId,
    onSelectTask: selectTask,
    available: hasCrew,
    startClosed: !hasCrew || shown.firstTurn !== undefined,
  })
  const showsCrew = hasCrew && !firstTurn.active

  const status = state?.status ?? session.status
  const word = shown.statusWord ?? sessionWord(status, state)
  const stats = useSessionStats(session, loaded, model)

  return (
    <div className="session-view">
      <SessionTop
        session={session}
        loaded={loaded}
        status={status}
        flags={state}
        word={word}
        titleFacts={shown.titleFacts}
        model={model}
        stats={stats}
        task={task}
        stops={stops}
        rail={{ open: railVisible, onToggle: onToggleRail }}
        crew={{ open: crew.open, onToggle: hasCrew ? crew.toggle : undefined }}
        crewItems={crewItems}
        onSelectTask={selectTask}
        onDiscard={shown.onDiscard}
      />

      <div
        className={`session-workspace${
          showsCrew && crew.open ? '' : ' is-crew-closed'
        }${crew.peeking ? ' is-crew-peek' : ''}`}
        style={{ '--crew-w': `${crew.width}px` } as CSSProperties}
      >
        <div className="session-main">
          <MainPane
            shown={shown}
            status={status}
            word={word}
            stats={stats}
            firstTurn={firstTurn}
            stops={stops}
            promptRef={promptRef}
            hidden={task !== null}
            onSelectTask={selectTask}
          />
          {task ? (
            <TaskPane
              model={model}
              task={task}
              loaded={loaded}
              onSelectTask={selectTask}
            />
          ) : null}
        </div>

        {showsCrew && crew.visible ? (
          <CrewPane
            crew={crew}
            session={session}
            status={status}
            flags={state}
            model={model}
            stats={stats}
            selectedTaskId={task?.taskId ?? null}
            onSelectTask={selectTask}
          />
        ) : null}
      </div>
    </div>
  )
}
