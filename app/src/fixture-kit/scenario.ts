// Put a scenario into the real stores, step it forward, and start over clean.
//
//   const run = seedScenario({
//     sessions: [{ meta: sessionMeta({ id: 'a', title: 'A' }), events: asked }],
//     selectedId: 'a',
//     steps: [{ sessions: { a: { append: answered, status: 'active' } } }],
//   })
//   run.advance() // appends to the same session: mounted components stay
//   run.reset()   // the first view again
//
// Seeding another scenario replaces everything the previous one left behind.
import { useAttachmentTrays } from '../attachment-tray'
import { useKnownFiles } from '../known-files'
import type { ModelCatalog } from '../models'
import { useModelsStore } from '../models'
import {
  useSessionsStore,
  type CompactionUiState,
  type LoadedSession,
  type QueuedMessage,
  type SessionMeta,
  type SessionSettingsState,
  type SessionState,
} from '../sessions'
import { useComposerTexts } from '../sessions/composer-text'
import { installMemoryStorage } from '../storage'
import type { ReplayEvent } from '../types'
import { networkGuardInstalled } from './network-guard'
import { installStoreStubs } from './store/install'
import {
  appendEvents,
  patchState,
  resetLocalIds,
  type ActionName,
  type SessionsState,
} from './store/state'
import { SB_CATALOG } from './specimens/surfaces'
import { loadedSession, sessionState } from './workspace'

/** The data members of the session store, without its actions. */
export type SessionsData = Omit<SessionsState, ActionName<SessionsState>>

/** What a step may change of a session that is already on screen. */
export interface SessionChange extends Partial<SessionState> {
  /** Events appended to the transcript. */
  append?: ReplayEvent[]
  queue?: QueuedMessage[]
  /** `null` removes the strip above the composer. */
  compaction?: CompactionUiState | null
  /** The key of the draft this session grows out of: the promotion. */
  instanceKey?: string
}

export interface ScenarioSession {
  meta: SessionMeta
  events?: ReplayEvent[]
  /** Differences from a plain session with the status of `meta`. */
  state?: Partial<SessionState>
  loaded?: Partial<LoadedSession>
  queue?: QueuedMessage[]
  compaction?: CompactionUiState
  settings?: SessionSettingsState
}

/** Store members a scenario may set besides its sessions. */
type ScenarioData = Partial<
  Omit<
    SessionsData,
    'sessions' | 'states' | 'loaded' | 'queues' | 'compactions' | 'sessionSettings'
  >
>

export interface ScenarioStep {
  sessions?: Record<string, SessionChange>
  data?: ScenarioData
}

export interface Scenario extends ScenarioData {
  sessions?: ScenarioSession[]
  catalog?: ModelCatalog | null
  steps?: ScenarioStep[]
}

export interface ScenarioRun {
  /** Steps taken so far; 0 is the seeded view. */
  readonly step: number
  readonly steps: number
  /** Apply the next step; false when there is none or the run is over. */
  advance: () => boolean
  /** Seed the first view again. */
  reset: () => void
}

const isAction = (value: unknown) => typeof value === 'function'

/** The data a fresh store starts with; the actions stay as installed. */
function initialData(): Partial<SessionsState> {
  return Object.fromEntries(
    Object.entries(useSessionsStore.getInitialState()).filter(
      ([, value]) => !isAction(value),
    ),
  )
}

/**
 * A clean page: stubbed actions, empty memory storage and no session. It
 * refuses to run without the guard, so a store is never live by accident.
 */
export function resetStores(): void {
  if (!networkGuardInstalled()) {
    throw new Error('fixture page: install the network guard before seeding a store')
  }
  installMemoryStorage()
  installStoreStubs()
  resetLocalIds()
  useAttachmentTrays.setState({ trays: {} })
  useComposerTexts.setState({ texts: {} })
  useKnownFiles.setState({ files: {}, missing: {} })
  useModelsStore.setState({
    catalog: SB_CATALOG,
    loading: false,
    error: null,
    loadedAt: Date.now(),
  })
  useSessionsStore.setState({ ...initialData(), connection: 'open' })
}

function sessionRecords(sessions: ScenarioSession[]): Partial<SessionsData> {
  const byId = <T>(pick: (session: ScenarioSession) => T | undefined) =>
    Object.fromEntries(
      sessions.flatMap((session) => {
        const value = pick(session)
        return value === undefined ? [] : [[session.meta.id, value] as const]
      }),
    )
  return {
    sessions: sessions.map((session) => session.meta),
    states: byId(({ meta, events = [], state }) =>
      sessionState(meta.id, meta.status, { eventCount: events.length, ...state }),
    ),
    loaded: byId(({ events = [], loaded }) =>
      loadedSession({ events: events.map((event) => ({ t: 0, event })), ...loaded }),
    ),
    queues: byId((session) => session.queue),
    compactions: byId((session) => session.compaction),
    sessionSettings: byId((session) => session.settings),
  }
}

function seed({ sessions = [], catalog, ...data }: Omit<Scenario, 'steps'>): void {
  resetStores()
  if (catalog !== undefined) useModelsStore.setState({ catalog })
  useSessionsStore.setState({ ...sessionRecords(sessions), ...data })
}

function change(sessionId: string, change: SessionChange): void {
  const { append = [], queue, compaction, instanceKey, ...state } = change
  if (append.length > 0) appendEvents(sessionId, append)
  if (Object.keys(state).length > 0) patchState(sessionId, state)
  if (instanceKey) {
    useSessionsStore.setState((store) => ({
      loaded: { ...store.loaded, [sessionId]: { ...store.loaded[sessionId], instanceKey } },
    }))
  }
  useSessionsStore.setState((store) => {
    const { [sessionId]: previous, ...compactions } = store.compactions
    const strip = compaction === undefined ? previous : compaction
    return {
      queues: queue ? { ...store.queues, [sessionId]: queue } : store.queues,
      compactions: strip ? { ...compactions, [sessionId]: strip } : compactions,
    }
  })
}

let current: symbol | null = null

export function seedScenario({ steps = [], ...scenario }: Scenario): ScenarioRun {
  const run = Symbol('scenario')
  let step = 0
  current = run
  seed(scenario)

  return {
    get step() {
      return step
    },
    steps: steps.length,
    advance: () => {
      const next = steps[step]
      if (current !== run || !next) return false
      step += 1
      for (const [id, patch] of Object.entries(next.sessions ?? {})) change(id, patch)
      if (next.data) useSessionsStore.setState(next.data)
      return true
    },
    reset: () => {
      if (current !== run) return
      step = 0
      seed(scenario)
    },
  }
}
