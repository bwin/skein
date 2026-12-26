import type { AttachmentTray } from '../../useAttachmentTray'
import type { Deliver } from './hand-over'
import { editObstacle } from './send-copy'
import type { SendState } from './send-copy'
import type { ComposerProps } from './types'

interface TakeBackOptions {
  props: Pick<ComposerProps, 'queue' | 'onEditQueued' | 'onQueuePaused'>
  sendState: SendState
  tray: AttachmentTray
  /** Hand the prompt over and empty the field; false when it was refused. */
  give: (accept: Deliver) => Promise<boolean>
  isBlank: () => boolean
  replaceText: (text: string) => void
}

/**
 * Editing a queued prompt: it leaves the queue and comes back into the field
 * with its files. What the field holds is first saved as a paused prompt at the
 * end of the queue (decision 61). In this order nothing is ever in neither
 * place: the field is written only after the queue has its prompt, and the
 * edited one leaves the queue only when the field is free for it.
 */
export function useTakeBack({
  props,
  sendState,
  tray,
  give,
  isBlank,
  replaceText,
}: TakeBackOptions) {
  const { queue = [], onEditQueued, onQueuePaused } = props
  const filled = sendState.hasContent
  const obstacle =
    editObstacle(sendState) ??
    (filled && !onQueuePaused ? 'Send or clear the prompt first' : null)

  const takeBack = async (itemId: string) => {
    const item = queue.find((entry) => entry.id === itemId)
    if (obstacle !== null || !item) return
    if (filled && onQueuePaused && !(await give(onQueuePaused))) return
    // Something was added in the meantime: it stays, and so does the row.
    if (!isBlank() || !tray.isEmpty()) return
    const text = onEditQueued?.(itemId)
    if (text === null || text === undefined) return
    replaceText(text)
    tray.putBack(item.attachments ?? [])
  }

  return { editObstacle: obstacle, takeBack: onEditQueued && takeBack }
}
