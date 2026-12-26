// The composer's attachment tray: a file uploads as soon as it is added. The
// tray and its uploads outlive this hook (`attachment-tray.ts`,
// `tray-uploads.ts`). Removing an item also deletes the server copy;
// `removeSent` leaves the copies alone, because the turn still needs them.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ClipboardEvent, DragEvent, RefObject } from 'react'
import {
  loadTray,
  trayOf,
  updateItems,
  updateTray,
  uploadedBefore,
  useAttachmentTrays,
} from './attachment-tray'
import type { PendingAttachment, Tray } from './attachment-tray'
import type { AttachmentDisplay } from './components/AttachmentStrip'
import { useKnownFiles } from './known-files'
import { useSessionsStore } from './sessions'
import { deleteFiles } from './sessions/file-removal'
import { addToTray, takeFromTray } from './tray-uploads'

/**
 * Private MIME for queue-row drags. The composer's attachment target must
 * ignore these: an internal reorder carries no files and is not a folder.
 */
export const QUEUE_DRAG_TYPE = 'application/x-skein-queue'

export function isInternalQueueDrag(data: DataTransfer | null): boolean {
  if (!data) return false
  return Array.from(data.types).includes(QUEUE_DRAG_TYPE)
}

export interface AttachmentDropHandlers {
  onDragEnter: (event: DragEvent<HTMLElement>) => void
  onDragOver: (event: DragEvent<HTMLElement>) => void
  onDragLeave: (event: DragEvent<HTMLElement>) => void
  onDrop: (event: DragEvent<HTMLElement>) => void
}

export interface AttachmentTray {
  attachments: PendingAttachment[]
  attachmentError: string | null
  dragging: boolean
  /** Any item is still uploading; send is disabled. */
  uploading: boolean
  /** Any item is uploading, failed or gone from the server; send is disabled. */
  blocked: boolean
  /** Remote ids in tray order; empty until every item is ready. */
  readyIds: string[]
  /** Asked after an answer, when the last render may be older than the tray. */
  isEmpty: () => boolean
  addFiles: (files: File[]) => void
  remove: (localId: string) => void
  /** These files go out with a message now, or its answer is there. */
  setGoing: (remoteIds: string[], going: boolean) => void
  /** Drop what a message took with it, and the error shown when it was sent. */
  removeSent: (remoteIds: string[], error: string | null) => void
  /** Files of a queued prompt that is edited again; they are not uploaded twice. */
  putBack: (remoteIds: string[]) => void
  openPicker: () => void
  fileInputRef: RefObject<HTMLInputElement>
  /** Callback ref for the composer's root element. */
  rootRef: (node: HTMLElement | null) => void
  dropHandlers: AttachmentDropHandlers
  onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => void
}

function filesFromClipboard(data: DataTransfer | null): File[] {
  if (!data) return []
  const files: File[] = []
  for (const item of Array.from(data.items)) {
    if (item.kind !== 'file') continue
    const file = item.getAsFile()
    if (file) files.push(file)
  }
  return files
}

function hasFiles(data: DataTransfer | null): boolean {
  return Boolean(data && Array.from(data.types).includes('Files'))
}

/** Map composer upload state onto the one strip shared with the transcript. */
export function toAttachmentDisplay(
  item: PendingAttachment,
): AttachmentDisplay {
  return {
    id: item.localId,
    ...(item.remoteId ? { fileId: item.remoteId } : {}),
    kind: item.kind === 'image' ? 'image' : 'document',
    mime: item.mime,
    name: item.name,
    size: item.size,
    ...(item.previewUrl ? { previewUrl: item.previewUrl } : {}),
    status: item.status,
    error: item.error ?? null,
  }
}

/** File drags over the composer, and drops next to it. */
function useFileDrop(
  addFiles: (files: File[]) => void,
  refuse: (reason: string) => void,
) {
  const [dragging, setDragging] = useState(false)
  const rootNodeRef = useRef<HTMLElement | null>(null)
  const dragDepth = useRef(0)
  const rootRef = useCallback((node: HTMLElement | null) => {
    rootNodeRef.current = node
  }, [])

  // A drop outside the composer must not navigate the page to the file.
  useEffect(() => {
    const prevent = (event: globalThis.DragEvent) => {
      if (rootNodeRef.current?.contains(event.target as Node)) return
      event.preventDefault()
    }
    window.addEventListener('dragover', prevent)
    window.addEventListener('drop', prevent)
    return () => {
      window.removeEventListener('dragover', prevent)
      window.removeEventListener('drop', prevent)
    }
  }, [])

  const onDragEnter = (event: DragEvent<HTMLElement>) => {
    if (isInternalQueueDrag(event.dataTransfer)) return
    if (!hasFiles(event.dataTransfer)) return
    event.preventDefault()
    dragDepth.current += 1
    setDragging(true)
  }

  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (isInternalQueueDrag(event.dataTransfer)) return
    if (!hasFiles(event.dataTransfer)) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  }

  const onDragLeave = (event: DragEvent<HTMLElement>) => {
    if (isInternalQueueDrag(event.dataTransfer)) return
    event.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }

  const onDrop = (event: DragEvent<HTMLElement>) => {
    // Consume every drop over the composer so a text or link drag never
    // navigates, even when it is not a file drop.
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    if (isInternalQueueDrag(event.dataTransfer)) return
    // A text/link/internal drag is not a file drop. Never turn it into the
    // folder message; only a real Files drag with no usable entries does.
    if (!hasFiles(event.dataTransfer)) return
    const files = Array.from(event.dataTransfer?.files ?? [])
    if (files.length === 0) {
      refuse('folders are not supported; drop files instead')
      return
    }
    addFiles(files)
  }

  return {
    dragging,
    rootRef,
    dropHandlers: { onDragEnter, onDragOver, onDragLeave, onDrop },
  }
}

/**
 * `scope` is the session id, or `__new__` for the draft. It may change while
 * the composer stays: the caller moves the tray first (`moveTray`). What a
 * message took along is found by its id, so a send that began before the change
 * clears the right files.
 */
export function useAttachmentTray(scope: string): AttachmentTray {
  const tray = useAttachmentTrays((state) => trayOf(state, scope))
  const missing = useKnownFiles((state) => state.missing)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const scopeRef = useRef(scope)
  scopeRef.current = scope
  const current = () => trayOf(useAttachmentTrays.getState(), scopeRef.current)
  const change = (next: (tray: Tray) => Partial<Tray>) =>
    updateTray(scopeRef.current, next)

  useLayoutEffect(() => loadTray(scope), [scope])
  // Why a file was refused is said once; it does not come back with the prompt.
  useEffect(
    () => () => {
      const { trays } = useAttachmentTrays.getState()
      const last = scopeRef.current
      if (trays[last]?.error) updateTray(last, () => ({ error: null }))
    },
    [],
  )

  const addFiles = (files: File[]) => addToTray(scopeRef.current, files)

  const remove = (localId: string) => {
    const id = takeFromTray(localId)
    if (id) deleteFiles(useSessionsStore, [id])
  }

  const setGoing = (remoteIds: string[], going: boolean) =>
    updateItems((item) =>
      item.remoteId && remoteIds.includes(item.remoteId)
        ? { ...item, going: going || undefined }
        : item,
    )

  const putBack = (remoteIds: string[]) =>
    change(({ items }) => ({
      items: [...items, ...remoteIds.map(uploadedBefore)],
      error: null,
    }))

  const removeSent = (remoteIds: string[], error: string | null) => {
    updateItems((item) =>
      item.remoteId && remoteIds.includes(item.remoteId) ? null : item,
    )
    if (error !== null && current().error === error) change(() => ({ error: null }))
  }

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = filesFromClipboard(event.clipboardData)
    if (files.length === 0) return
    // Consume the file paste; Chrome inserts nothing for an image item anyway.
    event.preventDefault()
    addFiles(files)
  }

  const drop = useFileDrop(addFiles, (error) => change(() => ({ error })))

  return {
    attachments: tray.items,
    attachmentError: tray.error,
    uploading: tray.items.some((item) => item.status === 'uploading'),
    blocked: tray.items.some(
      ({ status, remoteId }) =>
        status !== 'ready' || (remoteId !== undefined && missing[remoteId]),
    ),
    readyIds: tray.items.flatMap((item) => item.remoteId ?? []),
    isEmpty: () => current().items.length === 0,
    addFiles,
    remove,
    setGoing,
    removeSent,
    putBack,
    openPicker: () => fileInputRef.current?.click(),
    fileInputRef,
    onPaste,
    ...drop,
  }
}
