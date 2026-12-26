// Attachments without an upload: files put straight into the composer's tray,
// and descriptions of files as if the server had given them.
import { useMemo } from 'react'
import { trayOf, updateTray, useAttachmentTrays } from '../attachment-tray'
import type { AttachmentDisplay } from '../components/AttachmentStrip'
import { adoptPreview } from '../file-previews'
import { useKnownFiles } from '../known-files'
import { EXPORT_MAP_DATA_URL } from './images'
import { toAttachmentDisplay } from '../useAttachmentTray'

/**
 * Fill the tray of the composer with this session id. A file with a `fileId`
 * counts as uploaded; what the server says of it is seeded with `seedFiles`. The
 * composer brings the stored tray when it opens; seed it in a layout effect of a
 * component around the composer, which runs after that.
 */
export function seedAttachmentTray(scope: string, files: AttachmentDisplay[]): void {
  updateTray(scope, () => ({
    error: null,
    items: files.map((file) => ({
      localId: file.id,
      remoteId: file.fileId,
      dedupeKey: file.id,
      name: file.name,
      mime: file.mime,
      size: file.size ?? 0,
      kind: file.kind === 'image' ? 'image' : 'file',
      status: file.status ?? 'ready',
      error: file.error ?? undefined,
      previewUrl: file.previewUrl,
    })),
  }))
}

/**
 * Answer for the server: these files it has, and those ids it does not know. An
 * id in neither list stays without a description, as before the answer. Every
 * image has the same picture, as an inline URL: nothing is fetched for it.
 */
export function seedFiles(files: AttachmentDisplay[], missing: string[] = []): void {
  useKnownFiles.setState({
    files: Object.fromEntries(
      files.map(({ id, fileId = id, name, mime, size, kind }) => [
        fileId,
        { id: fileId, name, mime, size: size ?? 0, kind: kind === 'image' ? 'image' : 'file' },
      ]),
    ),
    missing: Object.fromEntries(missing.map((id) => [id, true])),
  })
  for (const { id, fileId = id, kind } of files) {
    if (kind === 'image') adoptPreview(fileId, EXPORT_MAP_DATA_URL)
  }
}

/** What the tray holds now, in the shape of the attachment strip. */
export function useSeededAttachments(scope: string): AttachmentDisplay[] {
  const tray = useAttachmentTrays((state) => trayOf(state, scope))
  return useMemo(() => tray.items.map(toAttachmentDisplay), [tray])
}
