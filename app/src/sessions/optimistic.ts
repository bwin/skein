// The transcript row of a prompt with files, shown before the server answers.
// A prompt without files has none: the server's own copy is all there is.
import { displayAttachments } from '../attachments'
import {
  addOptimisticEvent,
  dropPendingEcho,
  expectEcho,
  removeEventByUuid,
} from './live-echo'
import { nextQueueId } from './queue'
import type { SessionsApi } from './types'

/**
 * `show` adds the row and expects the server's copy to take its place;
 * `withdraw` takes both back when the prompt was not accepted. Both do nothing
 * for a prompt without files. `text` is the prompt as typed, trimmed.
 */
export function optimisticPrompt(
  api: SessionsApi,
  sessionId: string,
  text: string,
  attachmentIds: string[],
) {
  const attachments = displayAttachments(attachmentIds)
  const sendId = nextQueueId()
  const eventUuid = attachments.length > 0 ? `optimistic-${sendId}` : null
  return {
    show: () => {
      if (!eventUuid) return
      addOptimisticEvent(api, sessionId, text, attachments, eventUuid)
      expectEcho(sessionId, { sendId, text, attachments, eventUuid })
    },
    withdraw: () => {
      if (eventUuid) removeEventByUuid(api, sessionId, eventUuid)
      dropPendingEcho(sessionId, sendId)
    },
  }
}
