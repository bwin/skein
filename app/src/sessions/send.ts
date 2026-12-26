// Sending one prompt, and the one way a process starts: a session without a
// live process is resumed by its first message (decision 39).
import { sessionsApi } from '../../shared/routes.mjs'
import { useKnownFiles } from '../known-files'
import { insertRunnableItem } from '../queue-order'
import {
  dismissCompactionNotice,
  isCompactPrompt,
  requestCompaction,
} from './compaction'
import { ApiError, errorMessage, postJson } from './connection'
import { postWithConsent } from './consent-post'
import { withState } from './history'
import { adoptTitle } from './first-title'
import { optimisticPrompt } from './optimistic'
import { consentGate } from './mcp-consent'
import { normalizeState } from './normalize'
import {
  newQueueItem,
  normalizeAttachmentIds,
  setQueueNotice,
  updateQueue,
} from './queue'
import { addQueuedRow } from './queue-rows'
import { filesOnTheirWay } from './sent-files'
import { nextStartModel, startSettingsBody } from './start-settings'
import type { SettingsPatch } from './start-settings'
import type { SessionsApi, SessionsStore, SessionState } from './types'

/** A process that takes a message directly; anything else starts on send. */
export function liveProcess(state: SessionState | undefined): boolean {
  return (
    state?.status === 'starting' ||
    state?.status === 'active' ||
    state?.status === 'working'
  )
}

/** A turn is running or ending: the next prompt waits for its result. */
function busySession(state: SessionState | undefined): boolean {
  return (
    state?.requesting === true ||
    state?.status === 'working' ||
    state?.stopping === true
  )
}

/**
 * POST one prompt. A live process takes it directly. Without one, this send
 * starts or resumes the process (decision 39): it is consent-gated and carries
 * the start settings chosen while no process ran: the ones the store keeps, or
 * `chosen` for a draft. `approved` runs before the first POST.
 */
export async function postSend(
  api: SessionsApi,
  id: string,
  prompt: { text: string; attachments?: string[] },
  approved?: () => void,
  chosen: SettingsPatch | undefined = api.getState().startSettings[id],
): Promise<Record<string, unknown> | 'cancelled'> {
  const answered = filesOnTheirWay(prompt.attachments)
  try {
    const data = await post(api, id, prompt, approved, chosen)
    answered(data === 'cancelled')
    if (data !== 'cancelled') adoptTitle(api, id, data)
    return data
  } catch (error) {
    const refused = isRefusal(error)
    answered(refused)
    // Perhaps because the server no longer has one of them.
    if (refused) useKnownFiles.getState().lookUp(prompt.attachments ?? [], true)
    throw error
  }
}

/** The server has said no. Without an answer the message may have arrived. */
function isRefusal(error: unknown): boolean {
  return error instanceof ApiError && error.status >= 400 && error.status < 500
}

function post(
  api: SessionsApi,
  id: string,
  prompt: { text: string; attachments?: string[] },
  approved: (() => void) | undefined,
  chosen: SettingsPatch | undefined,
): Promise<Record<string, unknown> | 'cancelled'> {
  const path = sessionsApi.send(id)
  const body = prompt.attachments?.length
    ? { text: prompt.text, attachments: prompt.attachments }
    : { text: prompt.text }
  const { states, sessions } = api.getState()
  if (liveProcess(states[id])) {
    approved?.()
    return postJson(path, body)
  }
  const cwd = sessions.find((item) => item.id === id)?.cwd ?? ''
  const model = nextStartModel(chosen?.model, states[id]?.model).sent
  const start = startSettingsBody({ ...chosen, model })
  return postWithConsent(
    consentGate(api, cwd, 'attach'),
    (mcpConsent) => postJson(path, { ...body, ...start, mcpConsent }),
    approved,
  )
}

/** Show the strip of a `/compact` that waits in the queue. */
export function requestQueuedCompaction(api: SessionsApi, id: string): void {
  const active = api.getState().compactions[id]
  if (!active || active.phase === 'done' || active.phase === 'failed') {
    requestCompaction(api, id, true)
  }
}

function enqueue(
  api: SessionsApi,
  id: string,
  text: string,
  attachments: string[],
): void {
  const item = newQueueItem(text, attachments)
  updateQueue(api, id, (items) => insertRunnableItem(items, item))
  addQueuedRow(api, id, item)
  if (isCompactPrompt(text)) requestQueuedCompaction(api, id)
}

/** Sessions with a typed send not answered yet, the consent sheet included. */
const typing = new Set<string>()

/** A typed send of this session is not answered yet. */
export function typedSendOpen(id: string): boolean {
  return typing.has(id)
}

/**
 * A send of this session is on its way (a queued row or a typed prompt) or a
 * turn runs: nothing else is posted until it is answered or ends.
 */
export function sendInFlight(api: SessionsApi, id: string): boolean {
  return sendOpen(api, id) || busySession(api.getState().states[id])
}

/** A send of this session (a queued row or a typed prompt) is not answered yet. */
function sendOpen(api: SessionsApi, id: string): boolean {
  const sending = (api.getState().queues[id] ?? []).some((entry) => entry.state === 'sending')
  return sending || typedSendOpen(id)
}

/** The drain of a result that came while a send (typed or queued) was unanswered. */
const missed = new Map<string, () => void>()
/** Sessions whose missed result's own state message has not come yet. */
const stateDue = new Set<string>()

/**
 * A result came while a send was unanswered: `drain` waits for its answer and
 * for the state message the server sends right after the result.
 */
export function missResult(id: string, drain: () => void): void {
  missed.set(id, drain)
  stateDue.add(id)
}

/** A newer result is handled: the missed one is covered by it. */
export function forgetMissed(id: string): void {
  missed.delete(id)
  stateDue.delete(id)
}

/**
 * A send is answered: a missed result drains now unless a send or turn runs.
 * A turn the store shows before the result's own state message has come is
 * left to that message.
 */
export function sendAnswered(api: SessionsApi, id: string): void {
  const drain = missed.get(id)
  if (!drain) return
  if (!sendInFlight(api, id)) {
    missed.delete(id)
    drain()
  } else if (!stateDue.has(id)) missed.delete(id)
}

/**
 * A state message is applied. The first one after a missed result is that
 * result's own: with every send answered, it drains if no turn runs and drops
 * the missed result if one does (the send was taken into a new turn).
 */
export function stateApplied(api: SessionsApi, id: string): void {
  if (!stateDue.delete(id) || sendOpen(api, id)) return
  const drain = missed.get(id)
  missed.delete(id)
  if (drain && !sendInFlight(api, id)) drain()
}

async function send(
  api: SessionsApi,
  id: string,
  text: string,
  attachmentIds?: string[],
): Promise<boolean> {
  const prompt = text.trim()
  const attachments = normalizeAttachmentIds(attachmentIds)
  // Something to send is text or at least one file; whitespace alone is no text
  // and goes out as an empty text.
  if (!prompt && attachments.length === 0) return false
  dismissCompactionNotice(api, id)
  setQueueNotice(api, id, '')

  // The CLI accepts a write during a turn but gives no ack and cannot
  // retract one message. Hold it here until the current result instead.
  // A drain POST or a typed send that has not resolved yet still counts as in
  // flight.
  if (sendInFlight(api, id)) {
    enqueue(api, id, prompt ? text : '', attachments)
    return true
  }

  // Without a process this send starts it, so the project sheet is answered
  // first; the optimistic block appears only after that. Cancel posts
  // nothing and leaves the prompt in the composer.
  const { show: showOptimistic, withdraw } = optimisticPrompt(api, id, prompt, attachments)

  typing.add(id)
  try {
    const data = await postSend(
      api,
      id,
      { text: prompt ? text : '', attachments },
      showOptimistic,
    )
    if (data === 'cancelled') {
      withdraw()
      return false
    }
    const state = normalizeState(data.state)
    api.setState((store) => ({
      states: withState(store.states, id, state),
      error: null,
    }))
    if (isCompactPrompt(prompt)) requestCompaction(api, id, false)
    return true
  } catch (error) {
    withdraw()
    api.setState({ error: errorMessage(error) })
    return false
  } finally {
    typing.delete(id)
    sendAnswered(api, id)
  }
}

export function sendActions(api: SessionsApi): Pick<SessionsStore, 'send'> {
  return { send: (id, text, attachments) => send(api, id, text, attachments) }
}
