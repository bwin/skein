import type { AttachmentTray } from '../../useAttachmentTray'

/** Resolves true once the prompt is accepted. */
export type Deliver = (text: string, attachmentIds: string[]) => Promise<boolean>

interface HandOverOptions {
  text: string
  /** Takes the text out of the field. */
  removeSent: (sent: string) => void
  tray: AttachmentTray
  setSending: (sending: boolean) => void
}

/**
 * Hand the prompt over; once it is accepted, remove what was handed over.
 * Resolves false when the prompt was refused and stays.
 */
export async function handOver(
  { text, removeSent, tray, setSending }: HandOverOptions,
  accept: Deliver,
): Promise<boolean> {
  const { readyIds, attachmentError } = tray
  setSending(true)
  tray.setGoing(readyIds, true)
  const accepted = await accept(text, readyIds)
  tray.setGoing(readyIds, false)
  setSending(false)
  if (!accepted) return false
  removeSent(text)
  tray.removeSent(readyIds, attachmentError)
  return true
}
