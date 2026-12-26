// The values of a draft: where they come from, which of them the user chose,
// and how it comes back after a reload.
import { newDraftKey } from './instance-key'
import type { DraftSession, SessionsApi, SessionsStore } from './types'
import { patchUnsent, readUnsent, type StoredStart } from './unsent-record'
import { DRAFT_SCOPE } from './composer-text'

type DraftSource = Pick<SessionsStore, 'settings' | 'lastCwd' | 'defaultCwd'>

/** What a session is created with; it cannot be changed on the created one. */
const CREATE_TIME_KEYS = ['cwd', 'model', 'effort', 'permissionMode'] as const
export type CreateTimeKey = (typeof CREATE_TIME_KEYS)[number]
type DraftValues = Pick<DraftSession, CreateTimeKey>

/** What an untouched field shows: the folder is the setting, the last one used, the server's. */
function defaultValues({ settings, lastCwd, defaultCwd }: DraftSource): DraftValues {
  return {
    cwd: settings.defaultCwd.trim() || lastCwd || defaultCwd,
    permissionMode: settings.defaultPermissionMode,
    model: settings.defaultModel,
    effort: settings.defaultEffort,
  }
}

const pick = (values: DraftValues, keys: readonly CreateTimeKey[]): StoredStart =>
  Object.fromEntries(keys.map((key) => [key, values[key]]))

/** The stored draft, or a new one. */
export function storedDraft(state: DraftSource): DraftSession {
  const { start = {}, pendingSessionId } = readUnsent(DRAFT_SCOPE)
  const touched = CREATE_TIME_KEYS.filter((key) => start[key] !== undefined)
  return {
    key: newDraftKey(),
    ...defaultValues(state),
    ...start,
    ...(touched.length > 0 ? { touched } : {}),
    ...(pendingSessionId ? { pendingSessionId } : {}),
  }
}

/** The draft with its untouched fields as the settings and the last folder are now. */
export function followDefaults(draft: DraftSession, state: DraftSource): DraftSession {
  const defaults = defaultValues(state)
  const stale = CREATE_TIME_KEYS.filter(
    (key) => !draft.touched?.includes(key) && draft[key] !== defaults[key],
  )
  return stale.length > 0 ? { ...draft, ...pick(defaults, stale) } : draft
}

/** What the user changes is theirs from now on, also when they empty it. */
export function patchDraft(
  draft: DraftSession,
  patch: Partial<DraftSession>,
): DraftSession {
  const next = { ...draft, ...patch }
  const changed = CREATE_TIME_KEYS.filter((key) => key in patch)
  if (changed.length > 0) {
    next.touched = [...new Set([...(draft.touched ?? []), ...changed])]
  }
  // A failed send leaves the already-created session behind. Any change to a
  // create-time value belongs to a different session, so the next send must
  // create afresh rather than posting to the old one.
  if (next.pendingSessionId && changed.some((key) => patch[key] !== draft[key])) {
    delete next.pendingSessionId
  }
  return next
}

/** The session exists now. A retry goes there, so its values no longer follow. */
export function withPendingSession(draft: DraftSession, id: string): DraftSession {
  return { ...draft, touched: CREATE_TIME_KEYS, pendingSessionId: id }
}

/** Showing something else: the draft waits as it is until "New" brings it back. */
export function leaveDraft(
  state: Pick<SessionsStore, 'draft' | 'leftDraft'>,
): Pick<SessionsStore, 'draft' | 'leftDraft'> {
  return { draft: null, leftDraft: state.draft ?? state.leftDraft }
}

/**
 * Store the draft whenever it changes, and let its untouched fields follow the
 * settings. Discarding it and sending it clear the record themselves; leaving it
 * does not.
 */
export function persistDraft(api: SessionsApi): void {
  api.subscribe((state, previous) => {
    const { draft } = state
    if (!draft) return
    if (draft !== previous.draft) {
      patchUnsent(DRAFT_SCOPE, {
        start: pick(draft, draft.touched ?? []),
        pendingSessionId: draft.pendingSessionId,
      })
      return
    }
    const moved =
      state.settings !== previous.settings ||
      state.lastCwd !== previous.lastCwd ||
      state.defaultCwd !== previous.defaultCwd
    if (!moved) return
    const followed = followDefaults(draft, state)
    if (followed !== draft) api.setState({ draft: followed })
  })
}
