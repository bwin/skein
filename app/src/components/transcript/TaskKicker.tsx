import { Fragment, type ReactNode } from 'react'
import type { TaskInfo, TaskStatus, ToolEntry } from '../../model'
import { getTaskElapsedMs, getTaskUsage, isActiveStatus } from '../../model'
import { formatCount, formatDuration, formatTokens } from '../../format'
import { StatusBadge } from '../StatusBadge'
import { Tooltip } from '../Tooltip'

function Stat({ children }: { children: ReactNode }) {
  return <span className="task-kicker-stat">{children}</span>
}

interface TaskKickerProps {
  entry: ToolEntry
  task: TaskInfo | undefined
  status: TaskStatus
  /** The agent runs in the background; its result arrives later. */
  background: boolean
  /** Launched, and its report has not arrived. */
  unreported: boolean
  /** Why the call was denied, or undefined. */
  denied: string | undefined
  onOpen: (taskId: string) => void
}

/** The parts of the line that apply, each with a stable key. */
function kickerItems({
  entry,
  task,
  status,
  background,
  unreported,
  denied,
}: TaskKickerProps): Array<[string, ReactNode]> {
  const usage = getTaskUsage(task, entry)
  const elapsed = getTaskElapsedMs(task, entry)
  const items: Array<[string, ReactNode]> = [
    ['agent', <span className="task-agent">agent</span>],
    ['status', <StatusBadge status={status} />],
  ]
  if (denied !== undefined) {
    items.push([
      'denied',
      <Tooltip content={denied}>
        <span className="deny-badge">denied</span>
      </Tooltip>,
    ])
  }
  items.push(['depth', <span className="tag">depth {task?.spawnDepth ?? 1}</span>])
  if (background) {
    items.push(['background', <span className="tag tag-async">async</span>])
  }
  items.push([
    'type',
    <span className="task-type">{task?.subagentType ?? 'agent'}</span>,
  ])
  if (task) {
    items.push(['id', <span className="task-id">{task.taskId.slice(0, 7)}</span>])
  }
  if (usage?.total_tokens !== undefined) {
    items.push(['tokens', <Stat>{formatTokens(usage.total_tokens)} tok</Stat>])
  }
  if (usage?.tool_uses !== undefined) {
    items.push([
      'calls',
      <Stat>
        {formatCount(usage.tool_uses)} call{usage.tool_uses === 1 ? '' : 's'}
      </Stat>,
    ])
  }
  if (elapsed !== null) {
    items.push(['elapsed', <Stat>{formatDuration(elapsed)}</Stat>])
  }
  if (isActiveStatus(status) && task?.lastToolName) {
    items.push(['last', <Stat>last {task.lastToolName}</Stat>])
  }
  if (background && unreported) {
    items.push([
      'ack',
      <span className="task-kicker-stat task-ack">ack · launched</span>,
    ])
  }
  return items
}

/** The first line of a task card: what runs, its state and its live counters. */
export function TaskKicker(props: TaskKickerProps) {
  const { task, onOpen } = props
  return (
    <div className="task-kicker">
      {kickerItems(props).map(([key, item], index) => (
        <Fragment key={key}>
          {index > 0 ? (
            <span className="task-kicker-sep" aria-hidden="true">
              ·
            </span>
          ) : null}
          {item}
        </Fragment>
      ))}
      <span className="task-kicker-spacer" />
      <button
        type="button"
        className="text-button"
        onClick={() => task && onOpen(task.taskId)}
        disabled={!task}
      >
        open
      </button>
    </div>
  )
}
