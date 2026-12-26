import { formatDuration } from '../../format'
import { getTaskElapsedMs, taskAncestors, taskStatus } from '../../model'
import type { ReplayModel, TaskInfo } from '../../model'
import { taskWord } from '../../status'
import { countOf } from '../transcript/count-of'

/**
 * What the title's tooltip says about a subagent: where it sits (the main
 * session, each parent, this agent), its status word and the settings it runs
 * with. Missing data reads as "—".
 */
export function taskFacts(
  model: ReplayModel,
  task: TaskInfo,
  calls: number,
): string[] {
  const place = [
    'main',
    ...taskAncestors(model.tasks, task.taskId).map((step) => step.description),
  ].join(' / ')
  return [
    place,
    taskWord(taskStatus(task)),
    `model ${task.model ?? '—'}`,
    `effort ${task.effort ?? '—'}`,
    countOf(calls, 'call'),
    formatDuration(getTaskElapsedMs(task)),
  ]
}
