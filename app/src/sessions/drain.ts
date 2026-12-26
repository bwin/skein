// Writing queued prompts to the process, one at a time.
import { displayAttachments } from '../attachments'
import { hasFailedQueueItem, orderQueueItems, runnableQueueHead } from '../queue-order'
import {
  beginCompactionRun,
  failCompaction,
  isCompactPrompt,
  promoteCompaction,
  requestCompaction,
} from './compaction'
import { errorMessage } from './connection'
import { withState } from './history'
import { dropPendingEcho, expectEcho } from './live-echo'
import { normalizeState } from './normalize'
import {
  askForRow,
  keepQueueWaiting,
  processEnded,
  takeAskedRow,
  updateQueue,
  waitingNotice,
} from './queue'
import { queuedRowUuid, removeQueuedRow, setRowState } from './queue-rows'
import {
  forgetMissed,
  liveProcess,
  missResult,
  postSend,
  sendAnswered,
  sendInFlight,
  typedSendOpen,
} from './send'
import type { QueuedMessage, SessionsApi, SessionState } from './types'

const draining = new Set<string>()
const held = new Set<string>()

/**
 * Nothing is written on its own until the returned function is called. A stop
 * holds the queue until its answer says that the process is stopping or gone.
 */
export function holdDrain(sessionId: string): () => void {
  held.add(sessionId)
  return () => void held.delete(sessionId)
}

/** Patch one queue item and the state of its transcript row. */
function markItem(
  api: SessionsApi,
  sessionId: string,
  itemId: string,
  patch: Pick<QueuedMessage, 'state'> & { error?: string },
): void {
  updateQueue(api, sessionId, (items) => {
    const next = items.map((entry) =>
      entry.id === itemId ? { ...entry, ...patch } : entry,
    )
    // Only a failed row changes its group.
    return patch.state === 'failed' ? orderQueueItems(next) : next
  })
  setRowState(api, sessionId, itemId, patch.state)
}

/**
 * The POST was accepted: the row leaves the queue and the transcript. If the
 * process has ended meanwhile, the rows behind it still wait.
 */
function finishItem(
  api: SessionsApi,
  sessionId: string,
  itemId: string,
  state: SessionState | null,
): void {
  api.setState((current) => {
    const left = (current.queues[sessionId] ?? []).filter(
      (entry) => entry.id !== itemId,
    )
    const states = withState(current.states, sessionId, state)
    const notice = processEnded(states[sessionId]) ? waitingNotice(left) : ''
    return {
      queues: { ...current.queues, [sessionId]: left },
      queueNotices: { ...current.queueNotices, [sessionId]: notice },
      states,
      error: null,
    }
  })
  // The server writes its own local user event for the prompt; remove the
  // optimistic one so the transcript has exactly one copy.
  removeQueuedRow(api, sessionId, itemId)
}

async function sendItem(
  api: SessionsApi,
  sessionId: string,
  item: QueuedMessage,
): Promise<void> {
  const compactRun = isCompactPrompt(item.text)
  markItem(api, sessionId, item.id, { state: 'sending' })

  const display = displayAttachments(item.attachments ?? [])
  if (display.length > 0) {
    expectEcho(sessionId, {
      sendId: item.id,
      text: item.text,
      attachments: display,
      eventUuid: queuedRowUuid(item.id),
    })
  }

  let state: SessionState | null
  try {
    const data = await postSend(api, sessionId, item)
    if (data === 'cancelled') {
      // The consent sheet was cancelled: nothing was sent, keep the row.
      dropPendingEcho(sessionId, item.id)
      markItem(api, sessionId, item.id, { state: 'queued' })
      if (compactRun) requestCompaction(api, sessionId, true)
      return
    }
    state = normalizeState(data.state)
  } catch (caught) {
    const error = errorMessage(caught)
    dropPendingEcho(sessionId, item.id)
    markItem(api, sessionId, item.id, { state: 'failed', error })
    api.setState({ error })
    // Its notice was written while this row was still on its way.
    const { queueNotices, states } = api.getState()
    if (queueNotices[sessionId] && processEnded(states[sessionId])) {
      keepQueueWaiting(api, sessionId)
    }
    if (compactRun) failCompaction(api, sessionId)
    return
  }
  finishItem(api, sessionId, item.id, state)
  if (compactRun) promoteCompaction(api, sessionId)
}

/**
 * Send exactly one queued prompt. Called when a result arrives, so the
 * previous turn is over; a second queued prompt waits for its own result. While
 * a row is failed a result sends nothing but a row the user asked for during the
 * turn: the failed one is retried, edited or cancelled first (decision 93).
 * `fromAction` marks a user's queue action: on a session without a process it
 * resumes the session through the same gated send as the composer. While a
 * typed send or a queued row's send is unanswered nothing is sent, and a row
 * asked for stays asked for; a result in that window drains when the send is
 * answered, or at the result's own state message if the store still showed a
 * turn at the answer. A newer result replaces a missed one.
 */
export async function drainQueue(
  api: SessionsApi,
  sessionId: string,
  fromAction = false,
): Promise<void> {
  if (!fromAction) forgetMissed(sessionId)
  if (!fromAction && held.has(sessionId)) return
  if (draining.has(sessionId) || typedSendOpen(sessionId)) {
    if (!fromAction) missResult(sessionId, () => void drainQueue(api, sessionId))
    return
  }
  const { queues, states } = api.getState()
  const queue = queues[sessionId] ?? []
  // Paused rows at the bottom are skipped. A row that is being sent still blocks
  // everything behind it.
  const item = runnableQueueHead(queue)
  const asked = fromAction || takeAskedRow(sessionId) === item?.id
  if (!item || item.state !== 'queued') return
  if (!asked && hasFailedQueueItem(queue)) return

  // Without a process nothing is sent by itself: the rows wait for the user's
  // next message or action (decisions 59 and 64). A process that is being
  // stopped takes no input any more, but may still end its turn with a result.
  const state = states[sessionId]
  if (!fromAction && (!liveProcess(state) || state?.stopping)) return

  if (isCompactPrompt(item.text)) beginCompactionRun(api, sessionId)
  draining.add(sessionId)
  try {
    await sendItem(api, sessionId, item)
  } finally {
    draining.delete(sessionId)
    sendAnswered(api, sessionId)
  }
}

/**
 * Drain after a queue action when nothing is in flight. Actions that ask a
 * row to run (resume, retry, steer) may start the process through the gated
 * send, also while another row is failed; cancel and edit never start one, and
 * leave the rows waiting until no failed row is left. During a turn, or while a
 * send is on its way, the row asked for waits for the next result.
 */
export function drainAfterAction(
  api: SessionsApi,
  id: string,
  start: boolean,
): Promise<void> {
  const { queues, states } = api.getState()
  const queue = queues[id] ?? []
  if (sendInFlight(api, id)) {
    const next = queue.find((entry) => entry.state === 'queued' && !entry.paused)
    if (start) askForRow(id, next?.id)
    return Promise.resolve()
  }
  if (!start && (!liveProcess(states[id]) || hasFailedQueueItem(queue))) {
    return Promise.resolve()
  }
  return drainQueue(api, id, true)
}
