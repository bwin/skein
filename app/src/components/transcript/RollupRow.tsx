import type { ReplayModel, TaskInfo, ToolEntry } from '../../model'
import {
  branchCallCount,
  countAgentSubtree,
  stringField,
  taskStatus,
} from '../../model'
import { StatusBadge } from '../StatusBadge'
import { Tooltip } from '../Tooltip'
import { taskMapStatus } from './task-display'

/** A subagent of a subagent in the viewed pane: one row that opens its branch. */
export function RollupRow({
  entry,
  task,
  model,
  onFocus,
  turn,
}: {
  entry: ToolEntry
  task: TaskInfo
  model: ReplayModel
  onFocus: (taskId: string) => void
  turn?: number
}) {
  const status = taskStatus(task)
  const description =
    task.description || stringField(entry.input, 'description') || 'Nested agent'
  const agents = countAgentSubtree(model.tasks, task.taskId)
  const calls = branchCallCount(model, entry.toolUseId)

  return (
    <Tooltip content={`Open ${description} in the branch view`}>
      <button
        type="button"
        className="rollup-row"
        data-mm-kind="rollup"
        data-mm-status={taskMapStatus(status)}
        data-turn={turn}
        onClick={() => onFocus(task.taskId)}
      >
        <span className="rollup-mark">nested</span>
        <span className="rollup-title">{description}</span>
        <span className="rollup-stats">
          {agents} sub-agent{agents === 1 ? '' : 's'} · {calls} call
          {calls === 1 ? '' : 's'}
        </span>
        <StatusBadge status={status} />
        <span className="rollup-action">open</span>
      </button>
    </Tooltip>
  )
}
