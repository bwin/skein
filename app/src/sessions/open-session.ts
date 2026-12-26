// Selecting a session reads it. Viewing never starts or resumes a process and
// opens no consent sheet (decision 39), so nothing here may import the send,
// the drain or the consent gate.
import { sessionsApi } from '../../shared/routes.mjs'
import { numberValue } from '../model/values'
import { reconcileCompaction } from './compaction'
import { errorMessage, fetchJson } from './connection'
import { leaveDraft } from './draft-values'
import { mergeEvents, updateLoaded, upsertSession } from './history'
import { normalizeEvent, normalizeSession } from './normalize'
import { restoreRows } from './queue-rows'
import { withStoredStart } from './start-settings'
import type { SessionsApi, SessionsStore } from './types'

/** Put the history read from disk under the live events already received. */
function showHistory(
  api: SessionsApi,
  id: string,
  data: Record<string, unknown>,
): void {
  const meta = normalizeSession(data.session)
  const imported = Array.isArray(data.events)
    ? data.events.map(normalizeEvent).filter((entry) => entry !== null)
    : []

  api.setState((state) => ({
    sessions: meta ? upsertSession(state.sessions, meta) : state.sessions,
    loaded: updateLoaded(state.loaded, id, (current) => ({
      // Keeps what the record already says, such as the instance key of a
      // session that grew out of a draft.
      ...current,
      events: mergeEvents(imported, current.events),
      loaded: true,
      loading: false,
      error: null,
      truncated: data.truncated === true,
      dropped: numberValue(data.dropped) ?? 0,
      version: current.version + 1,
    })),
  }))

  // A queue restored from storage has no optimistic rows on disk. Put its
  // rows back in queue order; the uuid check keeps this idempotent.
  restoreRows(api, id)
  reconcileCompaction(api, id)
}

async function selectSession(api: SessionsApi, id: string): Promise<void> {
  // Browsing a session must not change where a new session is created; only
  // creating one updates lastCwd. A draft is left, not discarded.
  api.setState((state) => ({
    ...leaveDraft(state),
    selectedId: id,
    startSettings: withStoredStart(state.startSettings, id),
    firstTurn: null,
    error: null,
  }))
  const current = api.getState().loaded[id]
  if (current?.loading || current?.loaded) return

  api.setState((state) => ({
    loaded: updateLoaded(state.loaded, id, (value) => ({ ...value, loading: true })),
  }))
  try {
    showHistory(api, id, await fetchJson(sessionsApi.session(id)))
  } catch (error) {
    const message = errorMessage(error)
    api.setState((state) => ({
      error: message,
      loaded: updateLoaded(state.loaded, id, (value) => ({
        ...value,
        loading: false,
        error: message,
      })),
    }))
  }
}

export function openSessionActions(
  api: SessionsApi,
): Pick<SessionsStore, 'selectSession' | 'clearSelection'> {
  return {
    selectSession: (id) => selectSession(api, id),
    clearSelection: () =>
      api.setState((state) => ({
        ...leaveDraft(state),
        selectedId: null,
        firstTurn: null,
        error: null,
      })),
  }
}
