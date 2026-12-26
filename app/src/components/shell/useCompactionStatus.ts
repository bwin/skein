import { useMemo } from 'react'
import { useSessionsStore } from '../../sessions'

/**
 * A session's manual compaction and how many prompts wait behind it; null for
 * none. Only prompts that actually wait count: a `sending` /compact is the turn
 * itself, and the queue panel reports failed rows.
 */
export function useCompactionStatus(sessionId: string) {
  const compaction = useSessionsStore((store) => store.compactions[sessionId])
  const queue = useSessionsStore((store) => store.queues[sessionId])
  return useMemo(() => {
    if (!compaction) return null
    const queued = (queue ?? []).filter(
      (item) => item.state === 'queued' && item.paused !== true,
    ).length
    return { phase: compaction.phase, queued }
  }, [compaction, queue])
}

export type CompactionStatus = ReturnType<typeof useCompactionStatus>
