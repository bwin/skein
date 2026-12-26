// What is attached to each unsent prompt, and which files may join it.
//
// The trays are a store, keyed like the composer's text (a session id, or
// `__new__`), so a fixture page can seed one without a prop in the composer. A
// tray belongs to its prompt, not to the composer on screen: it stays when
// another session is shown, and it is stored with the prompt, so it is there
// again after a reload.
import { create } from 'zustand'
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  MAX_FILE_BYTES,
  MAX_INLINE_IMAGE_BYTES,
  MAX_MESSAGE_TOTAL_BYTES,
  formatLimit,
} from '../shared/attachments.mjs'
import { attachmentKind, displayAttachments, fileProblem } from './attachments'
import type { AttachmentKind } from './attachments'
import { mayHaveBeenSent, noteMaybeSent } from './sessions/sent-files'
import { patchUnsent, readUnsent, type StoredFile } from './sessions/unsent-record'

export type UploadStatus = 'uploading' | 'ready' | 'error'

export interface PendingAttachment {
  localId: string
  dedupeKey: string
  name: string
  mime: string
  /** Null when this page does not know it yet (see `uploadedBefore`). */
  size: number | null
  kind: AttachmentKind
  status: UploadStatus
  remoteId?: string
  error?: string
  /** Of an image that is uploading; later `file-previews.ts` has it. */
  previewUrl?: string
  /** A message that is on its way takes this file with it. */
  going?: true
}

export interface Tray {
  items: PendingAttachment[]
  error: string | null
}

const EMPTY_TRAY: Tray = { items: [], error: null }

export const useAttachmentTrays = create<{ trays: Record<string, Tray> }>(() => ({
  trays: {},
}))

export function trayOf(
  state: { trays: Record<string, Tray> },
  scope: string,
): Tray {
  return state.trays[scope] ?? EMPTY_TRAY
}

export function updateTray(scope: string, change: (tray: Tray) => Partial<Tray>) {
  useAttachmentTrays.setState((state) => {
    const tray = trayOf(state, scope)
    return { trays: { ...state.trays, [scope]: { ...tray, ...change(tray) } } }
  })
}

/**
 * Change items by what they are, wherever they are now: a draft that becomes a
 * session takes its tray along. `null` takes an item out.
 */
export function updateItems(
  change: (item: PendingAttachment) => PendingAttachment | null,
) {
  useAttachmentTrays.setState(({ trays }) => {
    const changed: Record<string, Tray> = {}
    for (const [scope, tray] of Object.entries(trays)) {
      const items = tray.items.map(change)
      if (items.every((item, index) => item === tray.items[index])) continue
      changed[scope] = { ...tray, items: items.filter((item) => item !== null) }
    }
    return { trays: { ...trays, ...changed } }
  })
}

/** The files of `from` go on in `to`: a draft became a session. */
export function moveTray(from: string, to: string) {
  useAttachmentTrays.setState(({ trays }) => {
    const { [from]: moved = EMPTY_TRAY, ...rest } = trays
    const { items, error } = rest[to] ?? EMPTY_TRAY
    const tray = { items: [...items, ...moved.items], error: moved.error ?? error }
    return { trays: { ...rest, [to]: tray } }
  })
}

let attachmentSequence = 0

export function nextLocalId(): string {
  attachmentSequence += 1
  return `att-${Date.now().toString(36)}-${attachmentSequence}`
}

/**
 * A file the server already has, back from a queued prompt or a stored tray. Its
 * chip finds the description and the preview by this id.
 */
export function uploadedBefore(id: string): PendingAttachment {
  const [known] = displayAttachments([id])
  return {
    localId: id,
    dedupeKey: id,
    remoteId: id,
    status: 'ready',
    name: known.name,
    mime: known.mime,
    size: known.size,
    kind: known.kind === 'image' ? 'image' : 'file',
  }
}

const INTERRUPTED = 'upload interrupted by the reload, attach it again'

function restoredItem({ id, error, maybeSent, ...file }: StoredFile): PendingAttachment {
  if (id) {
    if (maybeSent) noteMaybeSent([id])
    return { ...uploadedBefore(id), ...file }
  }
  const localId = nextLocalId()
  return { ...file, localId, dedupeKey: localId, status: 'error', error: error ?? INTERRUPTED }
}

function storedFiles({ items }: Tray): StoredFile[] {
  return items.map(({ remoteId, name, mime, size, kind, error, going }) => ({
    ...(remoteId ? { id: remoteId } : {}),
    name,
    mime,
    size,
    kind,
    ...(error ? { error } : {}),
    ...(remoteId && (going || mayHaveBeenSent(remoteId)) ? { maybeSent: true } : {}),
  }))
}

/** The files of a scope as storage had them when this page last looked. */
const seen = new Map<string, string>()
const inStorage = (scope: string) => JSON.stringify(readUnsent(scope).files ?? [])

// On every change and at once: nothing runs after a reload has begun.
useAttachmentTrays.subscribe(({ trays }, { trays: previous }) => {
  for (const scope of new Set([...Object.keys(previous), ...Object.keys(trays)])) {
    if (trays[scope] === previous[scope]) continue
    patchUnsent(scope, { files: storedFiles(trays[scope] ?? EMPTY_TRAY) })
    seen.set(scope, inStorage(scope))
  }
})

/**
 * Bring the stored files of a scope into its tray when its composer opens. A
 * tray this page already has is kept, unless another tab has changed the stored
 * one since and nothing is under way here.
 */
export function loadTray(scope: string): void {
  const tray = useAttachmentTrays.getState().trays[scope]
  if (tray?.items.some((item) => item.status === 'uploading' || item.going)) return
  if (tray && seen.get(scope) === inStorage(scope)) return
  const files = readUnsent(scope).files ?? []
  if (files.length === 0 && !tray?.items.length) return
  updateTray(scope, () => ({ items: files.map(restoredItem), error: null }))
}

/** The attach button's tooltip: the limits a message really has. */
export const ATTACH_HINT =
  `Attach files: ${MAX_ATTACHMENTS_PER_MESSAGE} per message, ` +
  `${formatLimit(MAX_MESSAGE_TOTAL_BYTES)} in total; ` +
  `images together ${formatLimit(MAX_INLINE_IMAGE_BYTES)}, ` +
  `any other file ${formatLimit(MAX_FILE_BYTES)}`

type SizedItem = Pick<PendingAttachment, 'dedupeKey' | 'kind' | 'size'>

export interface AdmittedFile extends SizedItem {
  file: File
  size: number
  mime: string
}

const sizeOf = (items: SizedItem[]) =>
  items.reduce((sum, item) => sum + (item.size ?? 0), 0)

/**
 * Sort out which files may join `items`, and why the others may not. Every
 * raster image travels inline in the message, and the server rejects a message
 * whose images exceed the inline limit (decision 46). So such an image is
 * refused here, where the reason can still be acted on.
 */
export function admitFiles(
  items: SizedItem[],
  files: File[],
): { admitted: AdmittedFile[]; problems: string[] } {
  const admitted: AdmittedFile[] = []
  const problems: string[] = []

  for (const file of files) {
    const present = [...items, ...admitted]
    const dedupeKey = `${file.name}\u0000${file.size}\u0000${file.lastModified}`
    if (present.some((item) => item.dedupeKey === dedupeKey)) continue
    if (present.length >= MAX_ATTACHMENTS_PER_MESSAGE) {
      problems.push(
        `a message can carry at most ${MAX_ATTACHMENTS_PER_MESSAGE} files`,
      )
      break
    }
    const mime = file.type || 'application/octet-stream'
    const kind = attachmentKind(mime)
    const images = present.filter((item) => item.kind === 'image')
    if (kind === 'image' && sizeOf(images) + file.size > MAX_INLINE_IMAGE_BYTES) {
      const limit = formatLimit(MAX_INLINE_IMAGE_BYTES)
      problems.push(
        `${file.name} was not attached: the images of one message are limited to ${limit} together`,
      )
      continue
    }
    const problem = fileProblem(file)
    if (problem) {
      problems.push(`${file.name} ${problem}`)
      continue
    }
    if (sizeOf(present) + file.size > MAX_MESSAGE_TOTAL_BYTES) {
      problems.push(
        `attachments are limited to ${formatLimit(MAX_MESSAGE_TOTAL_BYTES)} per message`,
      )
      break
    }
    admitted.push({ file, dedupeKey, mime, kind, size: file.size })
  }
  return { admitted, problems }
}
