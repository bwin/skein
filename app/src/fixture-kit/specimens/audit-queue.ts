// Queued prompts of the primary storybook session, and the live stream with
// their optimistic transcript rows.
import type { LiveEvent, QueuedMessage } from '../../sessions'
import { FIXTURE_NOW } from '../clock'
import { SB_DOC_ATTACHMENT, SB_RAW_EVENTS, SB_SESSION_ID } from './audit-session'

export const SB_QUEUED_ONE: QueuedMessage = {
  id: 'sbx-q1',
  text: 'Also add a test for the unregistered legacy flag.',
  createdAt: FIXTURE_NOW - 45_000,
  state: 'queued',
}

export const SB_QUEUED_TWO: QueuedMessage = {
  id: 'sbx-q2',
  text: 'Then run the docs build and paste the warning line.',
  createdAt: FIXTURE_NOW - 20_000,
  state: 'queued',
  attachments: ['sbx-attach-review-notes'],
}

export const SB_QUEUED_PAUSED: QueuedMessage = {
  id: 'sbx-qp',
  text: 'Hold the release note until the paused chase is resumed.',
  createdAt: FIXTURE_NOW - 10_000,
  state: 'queued',
  paused: true,
}

/**
 * The transcript row of a queued prompt. The store builds its own and names the
 * files by what the server says of them; this fixture names its document itself.
 */
export function queuedRow(item: QueuedMessage): LiveEvent {
  return {
    t: 0,
    event: {
      type: 'user',
      uuid: `queued-${item.id}`,
      parent_tool_use_id: null,
      session_id: SB_SESSION_ID,
      skein_local: true,
      skein_queued: true,
      skein_queue_state: item.state,
      ...(item.paused ? { skein_queue_paused: true } : {}),
      message: {
        role: 'user',
        content: [{ type: 'text', text: item.text }],
      },
      ...(item.attachments?.length
        ? {
            skein_attachment_count: item.attachments.length,
            skein_attachments: [SB_DOC_ATTACHMENT],
          }
        : {}),
    },
  }
}

export const SB_LIVE_EVENTS: LiveEvent[] = [
  ...SB_RAW_EVENTS.map((event, index) => ({ t: index * 900, event })),
  queuedRow(SB_QUEUED_ONE),
  queuedRow(SB_QUEUED_TWO),
]
