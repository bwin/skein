// The settings a session's process runs with, read and changed over the CLI
// control channel, and the ones chosen while no process runs.
import { sessionsApi } from '../../shared/routes.mjs'
import { ApiError, errorMessage, fetchJson, postJson } from './connection'
import { normalizeAppliedSettings } from './normalize'
import { liveProcess } from './send'
import { withoutStartSettings, withStartSettings } from './start-settings'
import type { SettingsPatch } from './start-settings'
import type {
  AppliedSettings,
  SessionsApi,
  SessionSettingsState,
  SessionsStore,
} from './types'
import { patchUnsent } from './unsent-record'

const EMPTY: SessionSettingsState = {
  applied: null,
  loading: false,
  saving: false,
  loaded: false,
  error: null,
}

function withSettings(
  store: SessionsStore,
  id: string,
  patch: Partial<SessionSettingsState>,
): Pick<SessionsStore, 'sessionSettings'> {
  const current = store.sessionSettings[id] ?? EMPTY
  return {
    sessionSettings: { ...store.sessionSettings, [id]: { ...current, ...patch } },
  }
}

function readApplied(data: Record<string, unknown>): AppliedSettings {
  const applied = normalizeAppliedSettings(data.applied)
  if (!applied) throw new Error('Settings response is missing applied state.')
  return applied
}

/**
 * The answer of the process whose state was `asked`. Its start record is done.
 * Model and mode belong to the session state, which the event stream keeps
 * current; the answer fills them in only while no newer state has arrived.
 */
function withReport(
  store: SessionsStore,
  id: string,
  applied: AppliedSettings,
  asked: SessionsStore['states'][string] | undefined,
): Partial<SessionsStore> {
  const state = store.states[id]
  const fresh = state !== undefined && state.revision === asked?.revision
  return {
    ...withSettings(store, id, {
      applied,
      loaded: true,
      process: asked?.startedAt ?? null,
    }),
    startSettings: withoutStartSettings(store.startSettings, id),
    ...(fresh
      ? {
          states: {
            ...store.states,
            [id]: {
              ...state,
              model: applied.model ?? state.model,
              effort: applied.effort,
              permissionMode: applied.permissionMode ?? state.permissionMode,
            },
          },
        }
      : {}),
  }
}

async function getSessionSettings(
  api: SessionsApi,
  id: string,
): Promise<AppliedSettings | null> {
  api.setState((store) => withSettings(store, id, { loading: true, error: null }))
  const asked = api.getState().states[id]
  const before = api.getState().sessionSettings[id]
  try {
    const applied = readApplied(await fetchJson(sessionsApi.settings(id)))
    api.setState((store) => {
      const now = store.sessionSettings[id]
      const done = withSettings(store, id, { loading: false })
      // A change that started meanwhile knows better than this answer.
      if (now?.saving || now?.applied !== before?.applied) return done
      return withReport({ ...store, ...done }, id, applied, asked)
    })
    return applied
  } catch (error) {
    api.setState((store) =>
      withSettings(store, id, { loading: false, error: errorMessage(error) }),
    )
    return null
  }
}

/** Only what the server may be asked to change; a blank effort clears it. */
function changeBody(patch: SettingsPatch): Record<string, string | null> {
  return {
    ...(patch.model ? { model: patch.model } : {}),
    ...(patch.permissionMode ? { permissionMode: patch.permissionMode } : {}),
    ...(patch.effort === undefined ? {} : { effort: patch.effort || null }),
  }
}

async function changeSessionSettings(
  api: SessionsApi,
  id: string,
  patch: SettingsPatch,
): Promise<AppliedSettings | null> {
  // One at a time: a second change could contradict the one on its way.
  if (api.getState().sessionSettings[id]?.saving) return null
  api.setState((store) =>
    withSettings(store, id, { saving: true, requested: patch, error: null }),
  )
  const asked = api.getState().states[id]
  const settle = (applied: AppliedSettings | null, error: string | null) =>
    api.setState((store) => {
      const done = withSettings(store, id, {
        saving: false,
        requested: undefined,
        error,
      })
      return applied ? withReport({ ...store, ...done }, id, applied, asked) : done
    })
  try {
    const applied = readApplied(
      await postJson(sessionsApi.settings(id), changeBody(patch)),
    )
    settle(applied, null)
    return applied
  } catch (error) {
    // What was applied before the refusal stays applied, and the answer says
    // what the process runs with now. Without it the last report stands.
    const reported =
      error instanceof ApiError ? normalizeAppliedSettings(error.applied) : null
    settle(reported, errorMessage(error))
    return null
  }
}

/**
 * Keep the choices for the next start in storage while no process runs. The one
 * that starts takes them over, and from then on the server knows them.
 */
export function persistStartSettings(api: SessionsApi): void {
  api.subscribe((state, previous) => {
    const { startSettings, states } = state
    if (startSettings === previous.startSettings && states === previous.states) return
    for (const id of Object.keys({ ...previous.startSettings, ...startSettings })) {
      const live = liveProcess(states[id])
      if (
        startSettings[id] === previous.startSettings[id] &&
        live === liveProcess(previous.states[id])
      ) {
        continue
      }
      patchUnsent(id, { start: live ? undefined : startSettings[id] })
    }
  })
}

export function processSettingsActions(
  api: SessionsApi,
): Pick<
  SessionsStore,
  'getSessionSettings' | 'changeSessionSettings' | 'setStartSettings'
> {
  return {
    getSessionSettings: (id) => getSessionSettings(api, id),
    changeSessionSettings: (id, patch) => changeSessionSettings(api, id, patch),
    setStartSettings: (id, patch) =>
      api.setState((store) => ({
        startSettings: withStartSettings(store.startSettings, id, patch),
      })),
  }
}
