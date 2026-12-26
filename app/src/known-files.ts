// What this page knows of the files on the server: their descriptions, and
// which ids the server no longer has. A queue and the stored drafts hold ids;
// the names, sizes and previews on screen come from here, so they appear as soon
// as the server has answered.
//
// The requests are actions of this store, so that a fixture page can replace
// them.
import { useEffect } from 'react'
import { create } from 'zustand'
import { MAX_LOOKUP_IDS } from '../shared/attachments.mjs'
import { sessionsApi } from '../shared/routes.mjs'
import type { UploadedAttachment } from './attachments'
import { numberValue, toRecord } from './model/values'
import { fetchJson, postJson } from './sessions/connection'

/** The pause before a lookup that got no answer runs again. */
const RETRY_DELAY = 5000

/** What a file is called until its description has arrived. */
export const UNKNOWN_FILE = 'attached file'
/** Shown on a file whose id the server does not know. */
export const NOT_ON_SERVER = 'no longer on the server'

interface KnownFiles {
  files: Record<string, UploadedAttachment>
  /** Ids the server does not have. An unanswered lookup adds none. */
  missing: Record<string, true>
  /** Ask about these ids; `again` also about those already known. */
  lookUp: (ids: readonly string[], again?: boolean) => void
  /** The bytes of an image; null when they cannot be had now. */
  loadImage: (id: string) => Promise<Blob | null>
  /** Delete files on the server, except those a message has taken. Silent. */
  remove: (ids: readonly string[]) => Promise<void>
}

interface Description extends UploadedAttachment {
  /** The session whose message took the file; null while it is unsent. */
  sessionId: string | null
}

function description(value: unknown): Description | null {
  const record = toRecord(value)
  if (!record || typeof record.id !== 'string' || !record.id) return null
  return {
    id: record.id,
    name: typeof record.name === 'string' && record.name ? record.name : UNKNOWN_FILE,
    mime: typeof record.mime === 'string' ? record.mime : 'application/octet-stream',
    size: numberValue(record.size) ?? 0,
    kind: record.kind === 'image' ? 'image' : 'file',
    sessionId: typeof record.sessionId === 'string' ? record.sessionId : null,
  }
}

async function describe(ids: string[]): Promise<Description[]> {
  const { attachments } = await postJson(sessionsApi.attachmentLookup(), { ids })
  if (!Array.isArray(attachments)) throw new Error('attachment lookup: no list')
  return attachments.map(description).filter((file) => file !== null)
}

/** Ids whose lookup is still to run, or to run again. */
const wanted = new Set<string>()
const asking = new Set<string>()
let timer: ReturnType<typeof setTimeout> | undefined

/** Ask about all that is wanted, at most one request per id at a time. */
async function askForWanted(): Promise<void> {
  const ids = [...wanted].filter((id) => !asking.has(id)).slice(0, MAX_LOOKUP_IDS)
  if (ids.length === 0) return
  clearTimeout(timer)
  timer = undefined
  for (const id of ids) {
    wanted.delete(id)
    asking.add(id)
  }
  try {
    noteAnswer(ids, await describe(ids))
  } catch {
    // No answer says nothing about the files. Ask again: after a pause, or at
    // once when the connection is back (`retryLookups`).
    for (const id of ids) wanted.add(id)
    timer ??= setTimeout(() => void askForWanted(), RETRY_DELAY)
  } finally {
    for (const id of ids) asking.delete(id)
    // What came in meanwhile, or did not fit into one request.
    if (timer === undefined && wanted.size > 0) void askForWanted()
  }
}

function noteAnswer(ids: string[], found: Description[]): void {
  useKnownFiles.setState(({ files, missing }) => {
    const nextFiles = { ...files }
    const nextMissing = { ...missing }
    for (const id of ids) {
      delete nextFiles[id]
      nextMissing[id] = true
    }
    for (const { id, name, mime, size, kind } of found) {
      nextFiles[id] = { id, name, mime, size, kind }
      delete nextMissing[id]
    }
    return { files: nextFiles, missing: nextMissing }
  })
}

export const useKnownFiles = create<KnownFiles>((_set, get) => ({
  files: {},
  missing: {},

  lookUp: (ids, again = false) => {
    const { files, missing } = get()
    const open = ids.filter(
      (id) =>
        !wanted.has(id) && (again || !(files[id] || missing[id] || asking.has(id))),
    )
    if (open.length === 0) return
    for (const id of open) wanted.add(id)
    // The rows of one render ask together.
    queueMicrotask(() => void askForWanted())
  },

  loadImage: async (id) => {
    try {
      const response = await fetch(sessionsApi.attachmentImage(id))
      return response.ok ? await response.blob() : null
    } catch {
      return null
    }
  },

  remove: async (ids) => {
    if (ids.length === 0) return
    try {
      // Another tab may have sent one of them meanwhile.
      const unsent = (await describe([...ids])).filter((file) => file.sessionId === null)
      await Promise.all(
        unsent.map(({ id }) => fetchJson(sessionsApi.attachment(id), { method: 'DELETE' })),
      )
    } catch {
      // The server deletes an unused file after 30 days.
    }
  },
}))

/** The connection is back: do not wait for the timer. */
export function retryLookups(): void {
  if (wanted.size > 0) void askForWanted()
}

/** A file that was just uploaded. */
export function rememberFile(file: UploadedAttachment): void {
  useKnownFiles.setState(({ files }) => ({ files: { ...files, [file.id]: file } }))
}

/** What is known of these ids now, in their order. Asks for the rest. */
export function useFiles(ids: readonly string[]): (UploadedAttachment | null)[] {
  const files = useKnownFiles((state) => state.files)
  const lookUp = useKnownFiles((state) => state.lookUp)
  const key = ids.join('\n')
  useEffect(() => {
    if (key) lookUp(key.split('\n'))
  }, [key, lookUp])
  return ids.map((id) => files[id] ?? null)
}
