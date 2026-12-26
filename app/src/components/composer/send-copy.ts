import type { SessionStatus } from '../../sessions'

const s = (count: number) => (count === 1 ? '' : 's')

/** What keeps the prompt from being sent, in the order it is explained. */
export interface SendState {
  status: SessionStatus
  stopping: boolean
  requesting: boolean
  sending: boolean
  uploading: boolean
  /** An attachment failed to upload. */
  uploadFailed: boolean
  dictating: boolean
  /** There is something to send: text, or at least one attached file. */
  hasContent: boolean
  /** Set when the caller does not accept a prompt yet, with the reason. */
  blockedBy: string | null
}

/** Why the prompt can neither be sent nor held; null when it can be held. */
function unsettledReason(state: SendState): string | null {
  if (state.blockedBy) return state.blockedBy
  if (state.sending) return 'Sending…'
  if (state.uploading) return 'Wait for uploads to finish'
  if (state.uploadFailed) return 'Remove the failed attachment first'
  if (state.dictating) return 'Dictation is running'
  return null
}

/** Holding a prompt posts nothing, so a starting or stopping turn is no obstacle. */
export function canHold(state: SendState): boolean {
  return unsettledReason(state) === null && state.hasContent
}

/**
 * Why a queued prompt cannot come back into the field now; null when it can.
 * What is in the field is held first, so nothing may be under way there.
 */
export function editObstacle(state: SendState): string | null {
  const reason = unsettledReason({ ...state, blockedBy: null })
  return reason && `Not editable yet · ${reason}`
}

/** Why the main send button is disabled; null when it can send. */
export function sendObstacle(state: SendState): string | null {
  const unsettled = unsettledReason(state)
  if (unsettled) return unsettled
  if (state.stopping) return 'Stopping the turn…'
  if (state.status === 'starting') return 'Starting Claude…'
  return state.hasContent ? null : 'Type a prompt or attach a file to send'
}

/** Tooltip of an enabled send button. `shortcut` is the key as it is written. */
export function sendHint(
  state: SendState,
  shortcut: string,
  enterSends: boolean,
): string {
  if (state.status === 'exited') {
    return `Resume this session with the prompt (${shortcut})`
  }
  if (state.requesting || state.status === 'working') {
    return `Send — queues while the turn runs (${shortcut})`
  }
  return enterSends
    ? 'Send prompt (Enter) · Shift+Enter adds a line'
    : `Send prompt (${shortcut}) · Enter adds a line`
}

export function stopAllDescription(queued: number, paused: number): string {
  if (queued === 0) return 'Stop the running turn and drop any queued messages.'
  const held = paused > 0 ? ` (${paused} paused)` : ''
  return `Stop the turn and drop ${queued} queued message${s(queued)}${held}. They will not run.`
}

export function stopAllHint(queued: number, paused: number): string | undefined {
  if (queued === 0) return undefined
  return `${queued} queued${paused > 0 ? ` · ${paused} paused` : ''}`
}

export function holdDescription(paused: number): string {
  return paused > 0
    ? `Hold this prompt at the paused bottom (${paused} already paused); it is not sent until resumed.`
    : 'Hold this prompt at the paused bottom; it is not sent until you resume it.'
}
