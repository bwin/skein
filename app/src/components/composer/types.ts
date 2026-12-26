import type { RefObject } from 'react'
import type { ContextMeter } from '../../model'
import type { QueuedMessage, SessionStatus } from '../../sessions'
import type { SessionWord } from '../../status'
import type { ComposerSettings } from './ActionRow'

export interface ComposerProps {
  sessionId: string
  status: SessionStatus
  stopping: boolean
  requesting: boolean
  /** The word to show when the status alone does not tell, e.g. before a start. */
  statusWord?: SessionWord
  queueCount: number
  /** Optional queue rendered inside the glass card (ComposerDock supplies it). */
  queue?: QueuedMessage[]
  queueNotice?: string
  onCancelQueued?: (itemId: string) => void
  onRetryQueued?: (itemId: string) => void
  onReorderQueued?: (itemId: string, beforeItemId: string | null) => void
  onSteerQueued?: (itemId: string) => void
  onEditQueued?: (itemId: string) => string | null
  onPauseQueued?: (itemId: string) => void
  onResumeQueued?: (itemId: string) => void
  onUpdatePausedQueued?: (itemId: string, text: string) => boolean
  /** Hold the current prompt in the paused group; resolves false on refusal. */
  onQueuePaused?: (text: string, attachmentIds: string[]) => Promise<boolean>
  error: string | null
  /** Resolves true once the prompt is accepted; only then it leaves the field. */
  onSend: (text: string, attachmentIds: string[]) => Promise<boolean>
  /** Stop the running turn. Omit it when there is nothing to stop here. */
  onInterrupt?: () => Promise<boolean>
  /** Stop the turn and drop the queue. Omit it when there is nothing to stop here. */
  onStopAll?: () => Promise<boolean>
  /** What the process applied, for the context popover; null is not known. */
  appliedModel?: string | null
  /** `''` is the CLI default; null is not known. */
  appliedEffort?: string | null
  /** Supplying this renders model, effort and permission mode. */
  settings?: ComposerSettings
  /** Context usage ring around the status dot; absent keeps the plain dot. */
  context?: ContextMeter
  /** Session title shown in the context popover. */
  sessionTitle?: string
  /** Run /compact directly; absent inserts /compact into the composer. */
  onCompact?: () => void
  /** Start expanded; the live composer omits this and starts compact. */
  defaultExpanded?: boolean
  /** A draft gate such as a missing working directory; never changes chrome. */
  sendBlocked?: boolean
  /** Why send is blocked, shown in the send button tooltip. */
  sendBlockedTitle?: string | null
  /** Filled with the prompt field, so the shell can focus it. */
  textareaRef?: RefObject<HTMLTextAreaElement>
}
