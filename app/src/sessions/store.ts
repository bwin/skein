// The session store: its first state and all its actions. Creating it reads
// storage, in this order: the queues, the settings, the last cwd. A fixture
// page installs its own storage backend before this module is imported.
import { create, type StateCreator } from 'zustand'
import { retryPreviews } from '../file-previews'
import { retryLookups } from '../known-files'
import { loadSettings, saveSettings } from '../settings'
import { initialCwd, saveTexts } from './composer-text'
import { connectionActions } from './connection'
import { draftActions } from './draft'
import { persistDraft } from './draft-values'
import { mcpConsentActions } from './mcp-consent'
import { handleMessage } from './messages'
import { openSessionActions } from './open-session'
import { processActions } from './process-actions'
import { persistStartSettings, processSettingsActions } from './process-settings'
import { queueHoldActions, queueRunActions } from './queue-actions'
import { persistQueues, restoredQueues } from './queue-storage'
import { sendActions } from './send'
import type { SessionsApi, SessionsStore } from './types'

type ActionName = {
  [K in keyof SessionsStore]: SessionsStore[K] extends (
    ...args: never[]
  ) => unknown
    ? K
    : never
}[keyof SessionsStore]

/** The data a page starts with. The key order is the order of the reads. */
function initialData(): Omit<SessionsStore, ActionName> {
  return {
    ...restoredQueues(),
    settings: loadSettings(),
    lastCwd: initialCwd(),
    connection: 'disconnected',
    error: null,
    sessions: [],
    states: {},
    loaded: {},
    compactions: {},
    sessionSettings: {},
    startSettings: {},
    selectedId: null,
    draft: null,
    leftDraft: null,
    firstTurn: null,
    draftFocus: 0,
    mcpConsent: null,
    defaultCwd: '',
    filter: '',
  }
}

function plainActions(
  api: SessionsApi,
): Pick<SessionsStore, 'clearError' | 'setFilter' | 'updateSettings'> {
  return {
    clearError: () => api.setState({ error: null }),
    setFilter: (filter) => api.setState({ filter }),
    updateSettings: (next) => api.setState({ settings: saveSettings(next) }),
  }
}

const createSessionsStore: StateCreator<SessionsStore> = (_set, _get, api) => ({
  ...initialData(),
  ...connectionActions(api, (frame) => handleMessage(api, frame)),
  ...openSessionActions(api),
  ...sendActions(api),
  ...processActions(api),
  ...processSettingsActions(api),
  ...queueRunActions(api),
  ...queueHoldActions(api),
  ...draftActions(api),
  ...mcpConsentActions(api),
  ...plainActions(api),
})

export const useSessionsStore = create<SessionsStore>(createSessionsStore)

/** What waited for the server goes on as soon as it answers again. */
function retryWhenBack(api: SessionsApi): void {
  api.subscribe(({ connection }, previous) => {
    if (connection !== 'open' || previous.connection === 'open') return
    retryLookups()
    retryPreviews()
  })
}

if (typeof window !== 'undefined') {
  persistQueues(useSessionsStore)
  persistDraft(useSessionsStore)
  persistStartSettings(useSessionsStore)
  retryWhenBack(useSessionsStore)
  window.addEventListener('pagehide', saveTexts)
}
