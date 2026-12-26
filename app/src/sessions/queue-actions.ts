// What a user does to a queued row. The actions that let a row run end in
// `drainAfterAction`, which decides whether anything is sent.
import {
  isQueueItemPaused,
  orderQueueItems,
  pauseQueueItem,
  reorderQueueItem,
  resumeQueueItem,
  retryQueueItem,
  steerQueueItem,
  updateQueueItemText,
} from '../queue-order'
import {
  clearCompaction,
  clearQueuedCompactionIfGone,
  isCompactPrompt,
} from './compaction'
import { drainAfterAction } from './drain'
import { deleteFiles } from './file-removal'
import {
  newQueueItem,
  normalizeAttachmentIds,
  setQueueNotice,
  updateQueue,
} from './queue'
import {
  addQueuedRow,
  removeQueuedRow,
  setRowPaused,
  setRowState,
  setRowText,
} from './queue-rows'
import { requestQueuedCompaction } from './send'
import type { QueuedMessage, SessionsApi, SessionsStore } from './types'

const itemsOf = (api: SessionsApi, id: string): QueuedMessage[] =>
  api.getState().queues[id] ?? []

const itemOf = (api: SessionsApi, id: string, itemId: string) =>
  itemsOf(api, id).find((entry) => entry.id === itemId)

/** Take a row out of the queue and the transcript. */
function removeItem(
  api: SessionsApi,
  id: string,
  itemId: string,
  notice: string,
): void {
  updateQueue(api, id, (items) => items.filter((entry) => entry.id !== itemId))
  removeQueuedRow(api, id, itemId)
  clearQueuedCompactionIfGone(api, id)
  setQueueNotice(api, id, notice)
}

/** Actions after which a row may be sent. */
export function queueRunActions(
  api: SessionsApi,
): Pick<
  SessionsStore,
  'cancelQueued' | 'editQueued' | 'retryQueued' | 'resumeQueued' | 'steerQueued'
> {
  return {
    cancelQueued: (id, itemId) => {
      const item = itemOf(api, id, itemId)
      if (!item || item.state === 'sending') return false
      removeItem(api, id, itemId, 'queued message cancelled')
      deleteFiles(api, item.attachments)
      // If a failed head was the only blocker and the process is idle, continue
      // with the next queued prompt. A running turn still waits for its result.
      void drainAfterAction(api, id, false)
      return true
    },

    editQueued: (id, itemId) => {
      const item = itemOf(api, id, itemId)
      if (!item || item.state === 'sending' || isQueueItemPaused(item)) {
        return null
      }
      removeItem(api, id, itemId, '')
      // The composer takes the text, and the files of the row it edits (see
      // `useTakeBack`); sending it there starts the process if needed. The rows
      // behind it drain only on a live process.
      void drainAfterAction(api, id, false)
      return item.text
    },

    retryQueued: async (id, itemId) => {
      const item = itemOf(api, id, itemId)
      if (!item || item.state !== 'failed') return
      if (isCompactPrompt(item.text)) clearCompaction(api, id)
      updateQueue(api, id, (items) => retryQueueItem(items, itemId))
      setRowState(api, id, itemId, 'queued')
      setQueueNotice(api, id, '')
      await drainAfterAction(api, id, true)
    },

    resumeQueued: (id, itemId) => {
      const items = itemsOf(api, id)
      const item = itemOf(api, id, itemId)
      const next = resumeQueueItem(items, itemId)
      if (!item || next === items) return false
      updateQueue(api, id, () => next)
      setRowPaused(api, id, itemId, false)
      if (isCompactPrompt(item.text)) requestQueuedCompaction(api, id)
      setQueueNotice(api, id, '')
      // Resuming re-enqueues at the runnable bottom: it sends now when idle and
      // no send is on its way, and waits behind the runnable rows otherwise.
      void drainAfterAction(api, id, true)
      return true
    },

    steerQueued: (id, itemId) => {
      const items = itemsOf(api, id)
      const item = itemOf(api, id, itemId)
      if (!item || item.state !== 'queued' || isQueueItemPaused(item)) {
        return false
      }
      const next = steerQueueItem(items, itemId)
      if (next === items) return false
      updateQueue(api, id, () => next)
      setQueueNotice(api, id, '')
      void drainAfterAction(api, id, true)
      return true
    },
  }
}

/** Actions that only hold, edit or move a row; nothing is sent. */
export function queueHoldActions(
  api: SessionsApi,
): Pick<
  SessionsStore,
  'pauseQueued' | 'queuePaused' | 'updatePausedQueued' | 'reorderQueued'
> {
  return {
    pauseQueued: (id, itemId) => {
      const items = itemsOf(api, id)
      const next = pauseQueueItem(items, itemId)
      if (next === items) return false
      updateQueue(api, id, () => next)
      setRowPaused(api, id, itemId, true)
      // A paused `/compact` is not written; do not leave its strip waiting.
      clearQueuedCompactionIfGone(api, id)
      setQueueNotice(api, id, '')
      return true
    },

    queuePaused: (id, text, attachmentIds) => {
      const attachments = normalizeAttachmentIds(attachmentIds)
      const prompt = text.trim() ? text : ''
      if (!prompt && attachments.length === 0) return false
      const item = newQueueItem(prompt, attachments, true)
      api.setState((store) => ({
        queues: {
          ...store.queues,
          [id]: orderQueueItems([...(store.queues[id] ?? []), item]),
        },
        queueNotices: {
          ...store.queueNotices,
          [id]: 'paused prompt held · not sent until resumed',
        },
      }))
      addQueuedRow(api, id, item)
      return true
    },

    updatePausedQueued: (id, itemId, text) => {
      const items = itemsOf(api, id)
      const item = itemOf(api, id, itemId)
      if (!item || item.state !== 'queued' || !isQueueItemPaused(item)) {
        return false
      }
      const next = updateQueueItemText(items, itemId, text)
      if (next === items) return false
      updateQueue(api, id, () => next)
      setRowText(api, id, itemId, text)
      clearQueuedCompactionIfGone(api, id)
      setQueueNotice(api, id, '')
      return true
    },

    reorderQueued: (id, itemId, beforeItemId) => {
      const items = itemsOf(api, id)
      const next = reorderQueueItem(items, itemId, beforeItemId)
      if (next === items) return false
      updateQueue(api, id, () => next)
      setQueueNotice(api, id, '')
      return true
    },
  }
}
