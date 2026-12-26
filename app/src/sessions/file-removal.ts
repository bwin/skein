// Deleting files on the server after the user has dropped them: a file removed
// from the tray, a discarded draft, a cancelled prompt, a dropped queue. Nothing
// else deletes one. When in doubt a file stays: the server removes whatever
// nobody has used for 30 days.
import { useAttachmentTrays } from '../attachment-tray'
import { useKnownFiles } from '../known-files'
import { listKeys, STORAGE_PREFIXES } from '../storage'
import { readStoredQueues } from './queue-storage'
import { mayHaveBeenSent } from './sent-files'
import type { SessionsApi } from './types'
import { readUnsent } from './unsent-record'

/** Every file a tray or a row still names, on this page or in another tab. */
function namedFiles(api: SessionsApi): Set<string> {
  const scopes = listKeys(STORAGE_PREFIXES.unsent).map((key) =>
    key.slice(STORAGE_PREFIXES.unsent.length),
  )
  const trays = Object.values(useAttachmentTrays.getState().trays)
  const queues = [api.getState().queues, readStoredQueues()].flatMap(Object.values)
  return new Set([
    ...trays.flatMap((tray) => tray.items.flatMap((item) => item.remoteId ?? [])),
    ...scopes.flatMap((scope) => (readUnsent(scope).files ?? []).flatMap(({ id }) => id ?? [])),
    ...queues.flat().flatMap((item) => item.attachments ?? []),
  ])
}

/** Delete these files, except one that is still named or may have been sent. */
export function deleteFiles(api: SessionsApi, ids: readonly string[] = []): void {
  if (ids.length === 0) return
  const named = namedFiles(api)
  const unused = ids.filter((id) => !named.has(id) && !mayHaveBeenSent(id))
  if (unused.length > 0) void useKnownFiles.getState().remove(unused)
}
