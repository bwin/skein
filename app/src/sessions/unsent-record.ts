// What else is stored with an unsent prompt, beside its text: the files, the
// settings chosen for its start and, for a draft, its folder. One record per
// scope: a session id, or `__new__` for the draft. Only what the user touched is
// stored; everything else goes on following the settings page. The record holds
// ids and descriptions, never bytes: the files are on the server.
import { isEffortLevel, type EffortLevel } from '../../shared/effort.mjs'
import { isPermissionMode } from '../../shared/permissions.mjs'
import type { UploadedAttachment } from '../attachments'
import { numberValue, toRecord } from '../model/values'
import { readItem, removeItem, unsentKey, writeItem } from '../storage'
import { stringValue } from './normalize'

export interface StoredFile extends Omit<UploadedAttachment, 'id' | 'size'> {
  /** Absent while the file was not on the server yet. */
  id?: string
  size: number | null
  /** Why its upload failed; absent on a file that was still uploading. */
  error?: string
  /** A message with it may have arrived, so it is never deleted. */
  maybeSent?: true
}

/** A blank folder, model or effort is a choice too: the user emptied it. */
export interface StoredStart {
  cwd?: string
  model?: string
  effort?: EffortLevel | ''
  permissionMode?: string
}

export interface UnsentRecord {
  files?: StoredFile[]
  start?: StoredStart
  /** The session a refused first prompt has already created. */
  pendingSessionId?: string
}

function storedFile(value: unknown): StoredFile | null {
  const record = toRecord(value)
  const name = stringValue(record?.name)
  if (!record || !name) return null
  const id = stringValue(record.id)
  const error = stringValue(record.error)
  return {
    ...(id ? { id } : {}),
    name,
    mime: stringValue(record.mime) || 'application/octet-stream',
    size: numberValue(record.size) ?? null,
    kind: record.kind === 'image' ? 'image' : 'file',
    ...(error ? { error } : {}),
    ...(record.maybeSent === true ? { maybeSent: true } : {}),
  }
}

function storedStart(value: unknown): StoredStart {
  const { cwd, model, effort, permissionMode } = toRecord(value) ?? {}
  return {
    ...(typeof cwd === 'string' ? { cwd } : {}),
    ...(typeof model === 'string' ? { model } : {}),
    ...(effort === '' || isEffortLevel(effort) ? { effort } : {}),
    ...(isPermissionMode(permissionMode) ? { permissionMode } : {}),
  }
}

/** Without what says nothing, so that an empty record can be removed. */
function compact({ files, start, pendingSessionId }: UnsentRecord): UnsentRecord {
  return {
    ...(files?.length ? { files } : {}),
    ...(start && Object.keys(start).length > 0 ? { start } : {}),
    ...(pendingSessionId ? { pendingSessionId } : {}),
  }
}

/** The record of a scope; whatever cannot be read is left out. */
export function readUnsent(scope: string): UnsentRecord {
  let record: Record<string, unknown> | null = null
  try {
    record = toRecord(JSON.parse(readItem(unsentKey(scope)) ?? 'null'))
  } catch {
    // Broken content counts as none.
  }
  if (!record) return {}
  const files = Array.isArray(record.files) ? record.files.map(storedFile) : []
  return compact({
    files: files.filter((file) => file !== null),
    start: storedStart(record.start),
    pendingSessionId: stringValue(record.pendingSessionId),
  })
}

/**
 * Change parts of a record and keep the others. Nothing is left of an empty one.
 * A failed write is fine: the page goes on with what it has in memory.
 */
export function patchUnsent(scope: string, patch: UnsentRecord): void {
  if (!scope) return
  const key = unsentKey(scope)
  const before = readItem(key)
  const next = compact({ ...readUnsent(scope), ...patch })
  if (Object.keys(next).length === 0) {
    if (before !== null) removeItem(key)
    return
  }
  const value = JSON.stringify(next)
  if (value !== before) writeItem(key, value)
}
