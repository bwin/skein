import { useCallback, useMemo, useState } from 'react'
import { isActiveStatus, taskStatus } from '../../model'
import type { ReplayModel } from '../../model'
import { useSessionsStore } from '../../sessions'

/** Stopping the main turn, everything, or one subagent, and what to say about it. */
export function useSessionStops(
  sessionId: string,
  model: ReplayModel,
  /** The CLI accepts a stop for one task. */
  perTaskStop: boolean,
) {
  const interrupt = useSessionsStore((store) => store.interrupt)
  const stopAll = useSessionsStore((store) => store.stopAll)
  const stopTask = useSessionsStore((store) => store.stopTask)

  const [notice, setNotice] = useState('')
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null)
  const [taskError, setTaskError] = useState<{
    taskId: string
    message: string
  } | null>(null)

  const clearTaskError = useCallback(() => setTaskError(null), [])

  const running = useMemo(
    () =>
      Object.values(model.tasks).filter(
        (task) =>
          task.taskType === 'local_agent' && isActiveStatus(taskStatus(task)),
      ),
    [model.tasks],
  )

  /**
   * Declaring perTaskStopAffordance makes an interrupt spare background tasks.
   * The composer's stop-turn / stop-all actions therefore end each running task
   * explicitly before the existing turn stop. When the CLI refused the
   * capability, the old whole-turn path already kills the tasks, so say that
   * rather than pretend.
   */
  const stopRunning = async () => {
    setNotice('')
    if (running.length === 0) return
    if (!perTaskStop) {
      setNotice('per-task stop unavailable · stopping the whole turn')
      return
    }
    const results = await Promise.all(
      running.map((task) => stopTask(sessionId, task.taskId)),
    )
    const failed = results.filter((result) => result === null).length
    setNotice(
      failed > 0
        ? `${failed} of ${running.length} subagent stops failed · stopping the whole turn`
        : `stopped ${running.length} running subagent${running.length === 1 ? '' : 's'}`,
    )
  }

  return {
    notice,
    pendingTaskId,
    taskError,
    clearTaskError,
    stopTurn: async () => {
      await stopRunning()
      return interrupt(sessionId)
    },
    stopEverything: async () => {
      await stopRunning()
      return stopAll(sessionId)
    },
    stopOne: async (taskId: string) => {
      setPendingTaskId(taskId)
      setTaskError(null)
      const result = await stopTask(sessionId, taskId)
      setPendingTaskId((current) => (current === taskId ? null : current))
      if (result !== null) return
      setTaskError({
        taskId,
        message:
          useSessionsStore.getState().error ?? 'subagent stop request failed',
      })
    },
  }
}

export type SessionStops = ReturnType<typeof useSessionStops>
