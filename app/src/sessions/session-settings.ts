import { useEffect } from 'react'
import { isBypassMode } from '../../shared/permissions.mjs'
import { useSessionsStore } from '../sessions'
import type {
  SessionMeta,
  SessionSettingsState,
  SessionState,
  SessionStatus,
} from '../sessions'
import {
  inheritedStartMode,
  nextStartEffort,
  nextStartModel,
} from './start-settings'
import type { SettingsPatch } from './start-settings'

/** Statuses with no session process: on disk or not created, stopped, failed. */
const NO_PROCESS: readonly SessionStatus[] = ['idle', 'exited', 'error']

const BYPASS_AT_START =
  'Bypass can only be chosen before a session starts. Stop this one first, then choose it and send your next message.'
const NO_DEFAULT_WHILE_RUNNING =
  'A running session keeps a model of its own; the CLI default can only be used by a new one.'
const NO_DEFAULT_AGAIN =
  'This session goes on with the model it last ran with; the CLI default can only be used by a new one.'
const NO_DEFAULT_EFFORT_AGAIN =
  'This session goes on with the effort it last ran with; pick a level to change it.'

/** Model, effort and permission mode as a control shows them. */
export interface SettingsValue {
  /** An alias or a full id; blank is the CLI default. */
  model: string
  /** Blank is the CLI default. */
  effort: string
  permissionMode: string
}

/** The settings of one session, for the control that shows and changes them. */
export interface SessionSettingsView {
  value: SettingsValue
  /** What counts with nothing chosen: what runs, or what the next start uses. */
  current: SettingsValue
  /** Why a choice is not available here; null when it is. */
  blocked: {
    defaultModel: string | null
    /** Same for the effort: blank would not be sent, and the server would use the remembered one. */
    defaultEffort: string | null
    bypass: string | null
  }
  /** Why nothing can be changed at the moment; null when it can. */
  busy: string | null
  /** The effort of the process is not known yet. */
  effortPending: boolean
  /** The process did not say what effort it runs with. */
  effortUnknown: boolean
  error: string | null
}

export interface SettingsSource {
  session: Pick<SessionMeta, 'model' | 'permissionMode' | 'effort'>
  state: SessionState | undefined
  /** The one the header shows (`state?.status ?? session.status`). */
  status: SessionStatus
  settings: SessionSettingsState | undefined
  /** Chosen for the next start. */
  chosen: SettingsPatch
}

function isLive(state: SessionState | undefined): state is SessionState {
  return (
    state !== undefined &&
    (state.status === 'starting' ||
      state.status === 'active' ||
      state.status === 'working') &&
    state.stopping !== true
  )
}

/** No process: what is chosen, else what the server will start with. */
function startView({ session, state, chosen }: SettingsSource): SessionSettingsView {
  const model = nextStartModel(chosen.model, state?.model, session.model)
  const effort = nextStartEffort(chosen.effort, state?.effort, session.effort)
  const inherited = {
    model: nextStartModel(undefined, state?.model, session.model).shown,
    effort: nextStartEffort(undefined, state?.effort, session.effort).shown,
    permissionMode: inheritedStartMode(state?.permissionMode, session.permissionMode),
  }
  return {
    value: {
      model: model.shown,
      effort: effort.shown,
      permissionMode: chosen.permissionMode || inherited.permissionMode,
    },
    current: inherited,
    blocked: {
      defaultModel: inherited.model ? NO_DEFAULT_AGAIN : null,
      defaultEffort: inherited.effort ? NO_DEFAULT_EFFORT_AGAIN : null,
      bypass: null,
    },
    busy: null,
    effortPending: false,
    effortUnknown: false,
    error: null,
  }
}

/** The effort the running process reported; null while it has not. */
function appliedEffort(
  state: SessionState,
  settings: SessionSettingsState | undefined,
): string | null {
  if (!settings?.applied) return null
  const current =
    settings.process === undefined || settings.process === state.startedAt
  return current ? (settings.applied.effort ?? '') : null
}

/** A process runs, or is on its way: what it reports. */
function processView({
  state,
  settings,
}: SettingsSource & { state: SessionState }): SessionSettingsView {
  const effort = appliedEffort(state, settings)
  const requested = settings?.saving ? settings.requested : undefined
  const reading = effort === null && (!settings || settings.loading)
  const current = {
    model: state.model ?? '',
    effort: effort ?? '',
    permissionMode: state.permissionMode ?? inheritedStartMode(null, null),
  }
  const busy = !isLive(state)
    ? 'The session is stopping.'
    : settings?.saving
      ? 'The last change is still on its way.'
      : reading
        ? 'Reading what the session runs with.'
        : null
  return {
    value: {
      model: requested?.model || current.model,
      effort: requested?.effort ?? effort ?? '',
      permissionMode: requested?.permissionMode || current.permissionMode,
    },
    current,
    blocked: {
      defaultModel: NO_DEFAULT_WHILE_RUNNING,
      defaultEffort: null,
      bypass: BYPASS_AT_START,
    },
    busy,
    effortPending: reading,
    effortUnknown: effort === null && !reading,
    error: settings?.error ?? null,
  }
}

/** What the control shows for a session, with or without a process. */
export function settingsView(source: SettingsSource): SessionSettingsView {
  const { state, status } = source
  if (NO_PROCESS.includes(status)) return startView(source)
  if (state) return processView({ ...source, state })
  // A draft whose first prompt is on its way: its choices are already sent.
  return { ...startView(source), busy: 'The session is starting.' }
}

/** Bypass before a start is warned about; in a running session it is too late. */
export function warnsOfBypass(view: Pick<SessionSettingsView, 'value' | 'blocked'>): boolean {
  return view.blocked.bypass === null && isBypassMode(view.value.permissionMode)
}

/** Choices that wait for the process to start, where the store does not keep them. */
export interface StartChoices {
  chosen: SettingsPatch
  onChange: (patch: SettingsPatch) => void
}

/**
 * Model, effort and permission mode of one session.
 *
 * With a live process they show what it applied, and a change goes over the
 * control channel. Without one (decision 40) a choice is a start setting, sent
 * with whichever prompt starts the process and dropped once its applied
 * settings are read. `start` is where the choices of a draft are kept; by
 * default the store keeps them per session.
 */
export function useSessionSettings(
  session: SessionMeta,
  state: SessionState | undefined,
  status: SessionStatus,
  start?: StartChoices,
) {
  const { id } = session
  const settings = useSessionsStore((store) => store.sessionSettings[id])
  const stored = useSessionsStore((store) => store.startSettings[id])
  const online = useSessionsStore((store) => store.connection === 'open')
  const getSessionSettings = useSessionsStore((store) => store.getSessionSettings)
  const changeSettings = useSessionsStore((store) => store.changeSessionSettings)
  const setStartSettings = useSessionsStore((store) => store.setStartSettings)

  // Applied settings come from the child process: read them only while one
  // runs. Viewing a session never starts one.
  const live = isLive(state)
  useEffect(() => {
    if (live) void getSessionSettings(id)
  }, [live, getSessionSettings, id])

  const chosen = start?.chosen ?? stored ?? {}
  const view = settingsView({ session, state, status, settings, chosen })

  const choose = (patch: SettingsPatch) => {
    // Going back to what the server would use anyway is no choice: the value
    // may be one that cannot be sent, such as a mode Skein does not offer.
    const back = (key: 'model' | 'permissionMode') =>
      patch[key] !== undefined && patch[key] === view.current[key]
        ? { [key]: '' }
        : {}
    const next = start ? patch : { ...patch, ...back('model'), ...back('permissionMode') }
    if (start) start.onChange(next)
    else setStartSettings(id, next)
  }

  return {
    view,
    /** The model list can be asked for; it comes from the server. */
    online,
    onChange: (patch: SettingsPatch) => {
      if (view.busy) return
      if (live) void changeSettings(id, patch)
      else choose(patch)
    },
    /** What the process applied, for the turn footers and the context popover. */
    appliedModel: state?.model ?? session.model,
    appliedEffort: settings?.applied ? (settings.applied.effort ?? '') : null,
  }
}
