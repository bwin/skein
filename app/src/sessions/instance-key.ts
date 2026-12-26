// The identity a session keeps on screen. A draft becomes a session with its
// first prompt; both are one instance in the pane and in the session list, so
// the session goes on under the key of the draft it grew out of. The keys live
// in memory only: after a reload a session is known by its id.
import { updateLoaded } from './history'
import type { SessionsStore } from './types'

type LoadedMap = SessionsStore['loaded']

let opened = 0

/** The key of a draft that is being opened. No other draft or session has it. */
export function newDraftKey(): string {
  opened += 1
  return `draft-${opened}`
}

/** The promotion: the session goes on as the instance the draft was. */
export function withInstanceKey(
  loaded: LoadedMap,
  sessionId: string,
  draftKey: string | undefined,
): LoadedMap {
  if (!draftKey) return loaded
  return updateLoaded(loaded, sessionId, (current) => ({
    ...current,
    instanceKey: draftKey,
  }))
}

/**
 * The React key of a session: that of the draft it grew out of, else its id.
 * It holds from the moment the session replaces the draft. Before that, a
 * session whose first prompt is still on its way is listed next to the draft,
 * under its own id.
 */
export function instanceKey(
  state: Pick<SessionsStore, 'loaded'>,
  sessionId: string,
): string {
  return state.loaded[sessionId]?.instanceKey ?? sessionId
}
