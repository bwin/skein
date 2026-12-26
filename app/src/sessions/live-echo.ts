// A prompt with attachments shows at once as an optimistic row. The server
// later writes its own text-only copy; it takes the row's place and gets the
// attachments back.
import { userEventKey, type TranscriptAttachment } from '../transcript-attachments'
import type { UserEvent } from '../types'
import { patchEvents, withoutEvents } from './history'
import type { LiveEvent, SessionsApi } from './types'

interface PendingEcho {
  sendId: string
  key: string
  attachments: TranscriptAttachment[]
  /** The optimistic or queued row the echo replaces. */
  eventUuid: string
  createdAt: number
}

const pendingEchoes: Record<string, PendingEcho[]> = {}
const PENDING_ECHO_TTL_MS = 2 * 60 * 1000

function prunePendingEchoes(sessionId: string) {
  const list = pendingEchoes[sessionId]
  if (!list) return
  const now = Date.now()
  const kept = list.filter((item) => now - item.createdAt < PENDING_ECHO_TTL_MS)
  if (kept.length === 0) delete pendingEchoes[sessionId]
  else pendingEchoes[sessionId] = kept
}

/** Expect the server's copy of a prompt sent with these attachments. */
export function expectEcho(
  sessionId: string,
  send: {
    sendId: string
    text: string
    attachments: TranscriptAttachment[]
    eventUuid: string
  },
) {
  prunePendingEchoes(sessionId)
  const item: PendingEcho = {
    sendId: send.sendId,
    key: userEventKey({
      type: 'user',
      message: {
        content: send.text.trim() ? [{ type: 'text', text: send.text }] : [],
      },
      skein_attachments: send.attachments,
    }),
    attachments: send.attachments,
    eventUuid: send.eventUuid,
    createdAt: Date.now(),
  }
  pendingEchoes[sessionId] = [...(pendingEchoes[sessionId] ?? []), item]
}

export function dropPendingEcho(sessionId: string, sendId: string) {
  const list = pendingEchoes[sessionId]
  if (!list) return
  const kept = list.filter((item) => item.sendId !== sendId)
  if (kept.length === 0) delete pendingEchoes[sessionId]
  else pendingEchoes[sessionId] = kept
}

function takePendingEcho(sessionId: string, key: string): PendingEcho | null {
  prunePendingEchoes(sessionId)
  const list = pendingEchoes[sessionId]
  if (!list || list.length === 0) return null
  let index = list.findIndex((item) => item.key === key)
  // An attachment-only turn has no text; the server's local echo has an empty
  // content array. Match the oldest attachment-only send.
  if (index < 0 && key === '') {
    index = list.findIndex((item) => item.key.startsWith('#att:'))
  }
  if (index < 0) return null
  const [item] = list.splice(index, 1)
  if (list.length === 0) delete pendingEchoes[sessionId]
  return item ?? null
}

/** The transcript row of a prompt whose send has not been answered yet. */
export function addOptimisticEvent(
  api: SessionsApi,
  sessionId: string,
  prompt: string,
  attachments: TranscriptAttachment[],
  uuid: string,
) {
  const entry: LiveEvent = {
    t: 0,
    event: {
      type: 'user',
      message: {
        role: 'user',
        content: prompt ? [{ type: 'text', text: prompt }] : [],
      },
      parent_tool_use_id: null,
      session_id: sessionId,
      uuid,
      skein_local: true,
      skein_pending: true,
      ...(attachments.length
        ? {
            skein_attachment_count: attachments.length,
            skein_attachments: attachments,
          }
        : {}),
    },
  }
  patchEvents(api, sessionId, (events) => [...events, entry])
}

export function removeEventByUuid(
  api: SessionsApi,
  sessionId: string,
  uuid: string,
) {
  patchEvents(api, sessionId, (events) =>
    withoutEvents(events, (event) => event.uuid === uuid),
  )
}

/** Replace the optimistic/queued row with the server's text-only local echo. */
export function applyServerEcho(
  api: SessionsApi,
  sessionId: string,
  entry: LiveEvent,
) {
  const pending = takePendingEcho(
    sessionId,
    userEventKey(entry.event as UserEvent),
  )
  const enriched: LiveEvent = pending?.attachments.length
    ? {
        ...entry,
        event: { ...entry.event, skein_attachments: pending.attachments },
      }
    : entry

  patchEvents(api, sessionId, (events) => [
    ...events.filter(
      (item) => !(pending && item.event.uuid === pending.eventUuid),
    ),
    enriched,
  ])
}
