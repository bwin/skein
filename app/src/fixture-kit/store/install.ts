// Puts the local actions into the real stores. The type check fails while the
// session store has an action that is neither stubbed nor listed as local; if
// one gets through anyway, this page refuses to run it.
import { useKnownFiles } from '../../known-files'
import { useModelsStore } from '../../models'
import { useSessionsStore } from '../../sessions'
import { queueStubs } from './queue-stubs'
import { sessionStubs } from './session-stubs'
import type { ActionName, SessionAction, SessionsState } from './state'

/** Session actions that can reach the server; a fixture page replaces them. */
export const SESSION_STUBS = {
  ...sessionStubs,
  ...queueStubs,
} satisfies Partial<Pick<SessionsState, SessionAction>>

/** Session actions that only touch local state; a fixture page runs the real ones. */
export const LOCAL_SESSION_ACTIONS = [
  'clearSelection',
  'setStartSettings',
  'pauseQueued',
  'queuePaused',
  'updatePausedQueued',
  'reorderQueued',
  'clearError',
  'setFilter',
  'openDraft',
  'closeDraft',
  'dismissFirstTurn',
  'updateDraft',
  'updateSettings',
] as const satisfies readonly SessionAction[]

type ModelsState = ReturnType<typeof useModelsStore.getState>

/** Both catalog actions fetch; the fixture catalog is already there. */
export const MODEL_STUBS = {
  load: async () => {},
  refresh: async () => {},
} satisfies Pick<ModelsState, ActionName<ModelsState>>

type FilesState = ReturnType<typeof useKnownFiles.getState>

/**
 * Nothing is asked and nothing is deleted: a scenario seeds the descriptions
 * (`seedFiles`), and an id it leaves out stays without one. `seedFiles` also
 * gives the images their pictures.
 */
export const FILE_STUBS = {
  lookUp: () => {},
  loadImage: async () => null,
  remove: async () => {},
} satisfies Pick<FilesState, ActionName<FilesState>>

type AssertNever<T extends never> = T
/** Fails to compile when an action is neither stubbed nor listed as local. */
export type UnclassifiedSessionAction = AssertNever<
  Exclude<
    SessionAction,
    keyof typeof SESSION_STUBS | (typeof LOCAL_SESSION_ACTIONS)[number]
  >
>

/** Store actions that nobody classified, by name. */
export function unclassifiedActions(): string[] {
  const known: readonly string[] = [
    ...Object.keys(SESSION_STUBS),
    ...LOCAL_SESSION_ACTIONS,
  ]
  return Object.entries(useSessionsStore.getInitialState())
    .filter(([name, value]) => typeof value === 'function' && !known.includes(name))
    .map(([name]) => name)
}

function refuse(name: string) {
  return () => {
    throw new Error(
      `fixture page: the store action "${name}" has no stub and is not listed as local`,
    )
  }
}

/** Replace every action that can reach the server. Safe to call again. */
export function installStoreStubs(): void {
  useModelsStore.setState(MODEL_STUBS)
  useKnownFiles.setState(FILE_STUBS)
  useSessionsStore.setState({
    ...SESSION_STUBS,
    ...Object.fromEntries(
      unclassifiedActions().map((name) => [name, refuse(name)]),
    ),
  })
}
