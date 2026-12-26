// Files on their way from a tray to the server. An upload belongs to its item,
// not to the composer on screen: it goes on while another session is shown and
// finds the item again in whichever tray that is in by then.
import {
  admitFiles,
  nextLocalId,
  trayOf,
  updateItems,
  updateTray,
  useAttachmentTrays,
} from './attachment-tray'
import type { AdmittedFile, PendingAttachment } from './attachment-tray'
import { uploadAttachment } from './attachments'
import type { UploadedAttachment } from './attachments'
import { adoptPreview } from './file-previews'
import { useKnownFiles } from './known-files'

/**
 * A page that is being left fails its requests before it is gone. Its uploads
 * are noted as failed only after this pause, so the next page finds them as they
 * were: interrupted.
 */
const LEAVING_TIME = 250

/** The running uploads by the local id of their item. */
const uploads = new Map<string, AbortController>()

function newItem({ file, ...rest }: AdmittedFile): PendingAttachment {
  return {
    ...rest,
    localId: nextLocalId(),
    name: file.name || 'attachment',
    status: 'uploading',
    previewUrl: rest.kind === 'image' ? URL.createObjectURL(file) : undefined,
  }
}

function revokePreview({ previewUrl }: PendingAttachment) {
  if (previewUrl) URL.revokeObjectURL(previewUrl)
}

/** The item as the server stored it; the preview of an image goes on by its id. */
function uploadedItem(
  item: PendingAttachment,
  uploaded: UploadedAttachment,
): PendingAttachment {
  if (uploaded.kind === 'image' && item.previewUrl) {
    adoptPreview(uploaded.id, item.previewUrl)
  } else revokePreview(item)
  return {
    ...item,
    status: 'ready',
    remoteId: uploaded.id,
    name: uploaded.name,
    mime: uploaded.mime,
    size: uploaded.size,
    kind: uploaded.kind,
    error: undefined,
    previewUrl: undefined,
  }
}

function itemOf(localId: string): PendingAttachment | undefined {
  return Object.values(useAttachmentTrays.getState().trays)
    .flatMap((tray) => tray.items)
    .find((item) => item.localId === localId)
}

function replaceItem(localId: string, next: PendingAttachment | null) {
  updateItems((item) => (item.localId === localId ? next : item))
}

async function upload(localId: string, file: File): Promise<void> {
  const controller = new AbortController()
  uploads.set(localId, controller)
  let uploaded: UploadedAttachment | null = null
  let error = ''
  try {
    uploaded = await uploadAttachment(file, controller.signal)
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught)
    const noAnswer = caught instanceof TypeError
    if (noAnswer) await new Promise((resolve) => setTimeout(resolve, LEAVING_TIME))
  }
  const item = itemOf(localId)
  if (!uploads.delete(localId) || !item) {
    // Taken out meanwhile; the server may have the file nevertheless.
    if (uploaded) void useKnownFiles.getState().remove([uploaded.id])
    return
  }
  if (uploaded) replaceItem(localId, uploadedItem(item, uploaded))
  else {
    revokePreview(item)
    replaceItem(localId, { ...item, status: 'error', error, previewUrl: undefined })
  }
}

/** Add files to a tray and upload them; the tray says why one was refused. */
export function addToTray(scope: string, files: File[]): void {
  if (files.length === 0) return
  // A file that goes out with a message now belongs to that one: the same file
  // again is not a duplicate, and the limits count for the next message alone.
  const staying = trayOf(useAttachmentTrays.getState(), scope).items.filter(
    (item) => !item.going,
  )
  const { admitted, problems } = admitFiles(staying, files)
  const added = admitted.map((entry) => ({ item: newItem(entry), file: entry.file }))
  const more = problems.length > 1 ? ` (+${problems.length - 1} more)` : ''
  updateTray(scope, ({ items }) => ({
    items: [...items, ...added.map(({ item }) => item)],
    error: problems.length > 0 ? `${problems[0]}${more}` : null,
  }))
  for (const { item, file } of added) void upload(item.localId, file)
}

/** Take one file out and end its upload. Returns the id the server has it under. */
export function takeFromTray(localId: string): string | null {
  const item = itemOf(localId)
  if (!item) return null
  uploads.get(localId)?.abort()
  uploads.delete(localId)
  revokePreview(item)
  replaceItem(localId, null)
  return item.remoteId ?? null
}

/** Take everything out, like `takeFromTray`. */
export function emptyTray(scope: string): string[] {
  const { items } = trayOf(useAttachmentTrays.getState(), scope)
  const ids = items.map((item) => takeFromTray(item.localId))
  updateTray(scope, () => ({ error: null }))
  return ids.filter((id) => id !== null)
}
