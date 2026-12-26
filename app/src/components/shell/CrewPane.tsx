import type { ReplayModel } from '../../model'
import type { HeaderStats } from '../../selectors/stats'
import type { SessionMeta, SessionStatus } from '../../sessions'
import type { SessionStatusFlags } from '../../status'
import { CrewRail } from '../CrewRail'
import { PaneResizer } from '../PaneResizer'
import { CREW_WIDTH, type CrewPaneState } from './useCrewPane'

interface CrewPaneProps {
  crew: CrewPaneState
  session: SessionMeta
  status: SessionStatus
  /** The transient flags of the status, so the card prints the header's word. */
  flags?: SessionStatusFlags
  model: ReplayModel
  /** The figures of the whole session, for its own card. */
  stats: HeaderStats
  selectedTaskId: string | null
  onSelectTask: (taskId: string | null) => void
}

/** The crew rail of an open session, with its resize handle and picker numbers. */
export function CrewPane({
  crew,
  session,
  status,
  flags,
  model,
  stats,
  selectedTaskId,
  onSelectTask,
}: CrewPaneProps) {
  return (
    <CrewRail
      model={model}
      session={session}
      status={status}
      statusFlags={flags}
      costUsd={stats.cost}
      messages={stats.messages}
      turns={stats.turns}
      agents={stats.agents}
      selectedTaskId={selectedTaskId}
      onSelectTask={onSelectTask}
      hotkeys={crew.hold}
      resizer={
        <PaneResizer
          edge="left"
          value={crew.width}
          min={CREW_WIDTH.min}
          max={CREW_WIDTH.max}
          label="Resize crew pane"
          onChange={crew.setWidth}
          onReset={crew.resetWidth}
        />
      }
    />
  )
}
