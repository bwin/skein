import type { RefObject } from 'react'
import type { ReplayModel } from '../../model'
import type {
  FirstTurnHandoff,
  LoadedSession,
  SessionMeta,
  SessionState,
} from '../../sessions'
import type { StartChoices } from '../../sessions/session-settings'
import type { SessionWord } from '../../status'
import type { OfflineNotice } from './useOfflineNotice'

/** The working directory and the empty state that stand where the transcript will be. */
export interface SessionIntro {
  cwd: string
  cwdRef?: RefObject<HTMLInputElement>
  onCwdChange?: (cwd: string) => void
  /** The server cannot be reached; its message takes the empty state's place. */
  offline?: OfflineNotice | null
}

/** What the prompt can do. Without it, a prompt goes to the open session. */
export interface PromptOptions {
  onSend: (text: string, attachmentIds: string[]) => Promise<boolean>
  /** Why no prompt can go out yet; null when one can. */
  blockedBy: string | null
}

/**
 * A session as the shell shows it: its data, and what can be done with it. What
 * is left out falls back to an open session, which can do everything.
 */
export interface ShownSession {
  session: SessionMeta
  loaded: LoadedSession | undefined
  state: SessionState | undefined
  model: ReplayModel
  /** The word to show when the status alone does not tell. */
  statusWord?: SessionWord
  /**
   * What the title's tooltip says after the title and the status word. Omit
   * for the session's id, path and project; a session lists only what it knows.
   */
  titleFacts?: string[]
  /** Ends it without a trace; omit when there is something to keep. */
  onDiscard?: () => void
  /** False keeps the crew pane closed and its toggle disabled. */
  hasCrew?: boolean
  /** Stands in for the transcript until there is one. */
  intro?: SessionIntro
  prompt?: PromptOptions
  /** False when there is no queue to hold a prompt in. */
  canQueue?: boolean
  /** False when there can be no turn to stop; the stop items stay, disabled. */
  canStop?: boolean
  /** What is chosen before a process runs; omit for the session's own. */
  startChoices?: StartChoices
  /** One-shot promotion handoff; absent for every normal selection and turn. */
  firstTurn?: FirstTurnHandoff
  onFirstTurnDone?: () => void
}
