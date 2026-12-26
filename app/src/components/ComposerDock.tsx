import type { CompactionPhase, QueuedMessage } from '../sessions'
import { useSessionsStore } from '../sessions'
import { CompactionStrip } from './CompactionStrip'
import { Composer } from './Composer'
import type { ComposerProps } from './Composer'

export interface ComposerDockProps extends ComposerProps {
  queue: QueuedMessage[]
  queueNotice: string
  onCancelQueued: (itemId: string) => void
  onRetryQueued: (itemId: string) => void
  /** Transient compaction status above the card; never passed to Composer. */
  compaction?: { phase: CompactionPhase; queued: number } | null
}

/**
 * The glass dock: the compaction line and the composer card, which holds the
 * queue. A queue action without a callback goes to the sessions store.
 */
export function ComposerDock({ compaction, ...props }: ComposerDockProps) {
  const { sessionId } = props
  const reorder = useSessionsStore((store) => store.reorderQueued)
  const steer = useSessionsStore((store) => store.steerQueued)
  const edit = useSessionsStore((store) => store.editQueued)
  const pause = useSessionsStore((store) => store.pauseQueued)
  const resume = useSessionsStore((store) => store.resumeQueued)
  const updatePaused = useSessionsStore((store) => store.updatePausedQueued)

  return (
    <div className="composer-dock">
      <div className="composer-dock-tint" aria-hidden="true" />
      <div className="composer-dock-inner">
        {compaction ? <CompactionStrip {...compaction} /> : null}
        <Composer
          {...props}
          onReorderQueued={props.onReorderQueued ?? ((id, before) => reorder(sessionId, id, before))}
          onSteerQueued={props.onSteerQueued ?? ((id) => steer(sessionId, id))}
          onEditQueued={props.onEditQueued ?? ((id) => edit(sessionId, id))}
          onPauseQueued={props.onPauseQueued ?? ((id) => pause(sessionId, id))}
          onResumeQueued={props.onResumeQueued ?? ((id) => resume(sessionId, id))}
          onUpdatePausedQueued={
            props.onUpdatePausedQueued ??
            ((id, text) => updatePaused(sessionId, id, text))
          }
        />
      </div>
    </div>
  )
}
