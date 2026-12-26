// The settings group of a composer that has no session in the store: the real
// view (`settingsView`) over a source that lives in the page.
import { useCallback, useState } from 'react'
import type { ComposerSettings } from '../components/composer/ActionRow'
import type { SessionSettingsState, SessionStatus } from '../sessions'
import { settingsView } from '../sessions/session-settings'
import type { SettingsSource } from '../sessions/session-settings'
import type { SettingsPatch } from '../sessions/start-settings'
import { MODEL, sessionState } from './workspace'

export interface LocalSettingsInput {
  status: SessionStatus
  /** What the process applied, or what is chosen while there is none. */
  value: SettingsPatch
  /** What the ended process ran with; only for a status without one. */
  last?: { model?: string; effort?: string; permissionMode?: string }
  /** What the transcript records for the last answer; only for a status without a process. */
  recorded?: { model?: string; effort?: string }
  /** A read or a change under way, or the sentence of a refused one. */
  settings?: Partial<SessionSettingsState>
}

export function settingsSource({
  status,
  value,
  last,
  recorded,
  settings,
}: LocalSettingsInput): SettingsSource {
  if (['idle', 'exited', 'error'].includes(status)) {
    const session = {
      model: recorded?.model ?? null,
      effort: recorded?.effort ?? null,
      permissionMode: null,
    }
    const state = last ? sessionState('local', status, last) : undefined
    return { session, state, status, settings: undefined, chosen: value }
  }
  const session = { model: null, effort: null, permissionMode: null }
  const model = value.model || MODEL
  const { effort = '', permissionMode = 'acceptEdits' } = value
  return {
    session,
    state: sessionState('local', status, { model, permissionMode }),
    status,
    chosen: {},
    settings: {
      applied: {
        model,
        effort: effort || null,
        ultracode: null,
        ultracodeRequested: null,
        ultracodeAvailable: null,
        ultrathinkAvailable: null,
      },
      loading: false,
      saving: false,
      loaded: true,
      error: null,
      ...settings,
    },
  }
}

/** Keeps its own choices; a change is applied at once. */
export function useLocalSettings(
  input: LocalSettingsInput,
): ComposerSettings & { reset: () => void } {
  const [patch, setPatch] = useState<SettingsPatch>({})
  const reset = useCallback(() => setPatch({}), [])
  return {
    view: settingsView(
      settingsSource({ ...input, value: { ...input.value, ...patch } }),
    ),
    onChange: (next) => setPatch((current) => ({ ...current, ...next })),
    online: false,
    reset,
  }
}
