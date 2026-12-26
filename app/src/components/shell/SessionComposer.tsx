import type { RefObject } from 'react'
import { useSessionsStore } from '../../sessions'
import type { QueuedMessage, SessionStatus } from '../../sessions'
import type { useSessionSettings } from '../../sessions/session-settings'
import type { SessionWord } from '../../status'
import { ComposerDock } from '../ComposerDock'
import type { ShownSession } from './shown-session'
import type { CompactionStatus } from './useCompactionStatus'
import type { SessionStops } from './useSessionStops'

const EMPTY_QUEUE: QueuedMessage[] = []

/** The prompt field, for a caller that moves the focus there. */
export type PromptRef = RefObject<HTMLTextAreaElement>

interface SessionComposerProps {
  shown: ShownSession
  status: SessionStatus
  word: SessionWord
  settings: ReturnType<typeof useSessionSettings>
  compaction: CompactionStatus
  stops: SessionStops
  promptRef?: PromptRef
  /** Open from the start; read on mount only. */
  startExpanded: boolean
}

/**
 * The main pane's composer, wired to the session on screen. It has no key of
 * its own: `SessionView` is one instance per session, and a draft that becomes
 * a session keeps it, with the prompt, the files and the focus.
 */
export function SessionComposer({
  shown,
  status,
  word,
  settings,
  compaction,
  stops,
  promptRef,
  startExpanded,
}: SessionComposerProps) {
  const { session, loaded, state, model, prompt } = shown
  const { canQueue = true, canStop = true } = shown
  const { id } = session
  const queue = useSessionsStore((store) => store.queues[id]) ?? EMPTY_QUEUE
  const queueNotice = useSessionsStore((store) => store.queueNotices[id]) ?? ''
  const error = useSessionsStore((store) => store.error)
  const send = useSessionsStore((store) => store.send)
  const cancelQueued = useSessionsStore((store) => store.cancelQueued)
  const retryQueued = useSessionsStore((store) => store.retryQueued)
  const queuePaused = useSessionsStore((store) => store.queuePaused)

  return (
    <div className="session-composer-dock">
      <ComposerDock
        sessionId={id}
        sessionTitle={session.title}
        status={status}
        statusWord={word}
        stopping={state?.stopping === true}
        requesting={state?.requesting === true}
        context={model.context}
        compaction={compaction}
        error={loaded?.error ?? error}
        queue={queue}
        queueNotice={queueNotice}
        queueCount={queue.length}
        onCancelQueued={(itemId) => cancelQueued(id, itemId)}
        onRetryQueued={(itemId) => void retryQueued(id, itemId)}
        onQueuePaused={
          canQueue
            ? async (text, attachmentIds) => queuePaused(id, text, attachmentIds)
            : undefined
        }
        onSend={
          prompt?.onSend ?? ((text, attachmentIds) => send(id, text, attachmentIds))
        }
        sendBlocked={Boolean(prompt?.blockedBy)}
        sendBlockedTitle={prompt?.blockedBy ?? null}
        onInterrupt={canStop ? stops.stopTurn : undefined}
        onStopAll={canStop ? stops.stopEverything : undefined}
        appliedModel={settings.appliedModel}
        appliedEffort={settings.appliedEffort}
        settings={settings}
        defaultExpanded={startExpanded}
        textareaRef={promptRef}
      />
    </div>
  )
}
