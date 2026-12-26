import type { TaskStatus } from '../model'
import { taskWord } from '../status'
import { StatusPill } from './ui/StatusDot'

/** A task's status word in its colours, at the size of the transcript's kickers. */
export function StatusBadge({ status }: { status: TaskStatus }) {
  return (
    <StatusPill word={taskWord(status)} className={`status-badge status-${status}`} />
  )
}
