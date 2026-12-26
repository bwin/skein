import { isActiveStatus, taskStatus } from '../../model'
import type { ReplayModel, TaskInfo } from '../../model'
import { selectBranchStats, type HeaderStats } from '../../selectors/stats'
import type {
  LoadedSession,
  SessionMeta,
  SessionStatus,
} from '../../sessions'
import type { SessionStatusFlags, SessionWord } from '../../status'
import type { CrewItem } from '../CrewRail'
import { DiscardDraftButton, StopTaskButton } from './HeaderActions'
import { SessionBanners } from './SessionBanners'
import { SessionHeader, type PaneToggle } from './SessionHeader'
import { taskFacts } from './task-facts'
import type { SessionStops } from './useSessionStops'

interface SessionTopProps {
  session: SessionMeta
  loaded: LoadedSession | undefined
  status: SessionStatus
  /** The transient flags of the status (stopping, requesting). */
  flags?: SessionStatusFlags
  /** The status as it is written. */
  word: SessionWord
  /** What the title's tooltip says besides the title and the word. */
  titleFacts?: string[]
  model: ReplayModel
  /** The figures of the whole session. */
  stats: HeaderStats
  /** The subagent in view; null for the main session. */
  task: TaskInfo | null
  stops: SessionStops
  rail: PaneToggle
  crew: PaneToggle
  crewItems: CrewItem[]
  onSelectTask: (taskId: string | null) => void
  /** Ends a session that has nothing to keep yet. */
  onDiscard?: () => void
}

/**
 * The top of the session view: one header and the banners, above whichever pane
 * is shown. What a subagent adds is data: its figures, its place and its stop.
 */
export function SessionTop({
  session,
  loaded,
  status,
  flags,
  word,
  titleFacts,
  model,
  stats,
  task,
  stops,
  rail,
  crew,
  crewItems,
  onSelectTask,
  onDiscard,
}: SessionTopProps) {
  const shown = task ? selectBranchStats(model, task) : stats
  // The band has no room for the id, cwd and project; the title's tooltip has.
  const titleHint = (
    task
      ? taskFacts(model, task, shown.calls)
      : [
          session.title,
          word,
          ...(titleFacts ?? [
            session.id,
            session.cwd || session.slug || 'unknown path',
            session.project || 'project',
          ]),
        ]
  )
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="session-head-wrap">
      <SessionHeader
        title={session.title}
        titleHint={titleHint}
        onBack={task ? () => onSelectTask(null) : undefined}
        stats={shown}
        rail={rail}
        crew={crew}
        crewItems={crewItems}
        selectedTaskId={task?.taskId ?? null}
        sessionStatus={status}
        sessionFlags={flags}
        onSelectTask={onSelectTask}
        action={
          task ? (
            <StopTaskButton
              running={isActiveStatus(taskStatus(task))}
              pending={stops.pendingTaskId === task.taskId}
              onStop={() => void stops.stopOne(task.taskId)}
            />
          ) : null
        }
        lead={
          !task && onDiscard ? <DiscardDraftButton onDiscard={onDiscard} /> : null
        }
      />
      <SessionBanners
        stopNotice={stops.notice}
        taskError={
          task && stops.taskError?.taskId === task.taskId
            ? stops.taskError.message
            : ''
        }
        loaded={loaded}
      />
    </div>
  )
}
