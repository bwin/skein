import { useMemo, useRef } from 'react'
import { buildModel, EMPTY_MODEL } from '../../model'
import { instanceKey, useSessionsStore } from '../../sessions'
import { SessionView } from '../SessionView'
import {
  SessionHomeState,
  SessionOfflineState,
  SessionOpeningState,
} from './AppStates'
import type { ShownSession } from './shown-session'
import { useDraftSession } from './useDraftSession'
import { useOfflineNotice } from './useOfflineNotice'

type SessionsStore = ReturnType<typeof useSessionsStore.getState>

const selectedSession = (store: SessionsStore) =>
  store.sessions.find((item) => item.id === store.selectedId) ?? null

const selectedLoaded = (store: SessionsStore) =>
  store.selectedId ? store.loaded[store.selectedId] : undefined

/**
 * A draft or a loaded session is on screen. Its header carries the session list
 * toggle; in every other state the titlebar has it, so the list stays reachable.
 */
export function useHasSessionHeader(): boolean {
  return useSessionsStore((store) =>
    Boolean(store.draft ?? (selectedSession(store) && selectedLoaded(store))),
  )
}

/** The selected session, once its transcript is loaded or on the way. */
function useOpenSession(): (ShownSession & { key: string }) | null {
  const firstTurn = useSessionsStore((store) => store.firstTurn)
  const dismissFirstTurn = useSessionsStore((store) => store.dismissFirstTurn)
  const session = useSessionsStore(selectedSession)
  const loaded = useSessionsStore(selectedLoaded)
  const state = useSessionsStore((store) =>
    store.selectedId ? store.states[store.selectedId] : undefined,
  )
  const key = useSessionsStore((store) =>
    store.selectedId ? instanceKey(store, store.selectedId) : '',
  )
  const model = useMemo(
    () =>
      loaded ? buildModel(loaded.events.map((entry) => entry.event)) : EMPTY_MODEL,
    [loaded],
  )
  if (!session || !loaded) return null
  return {
    key,
    session,
    loaded,
    state,
    model,
    firstTurn: firstTurn?.sessionId === session.id ? firstTurn : undefined,
    onFirstTurnDone: dismissFirstTurn,
  }
}

interface ShellPaneProps {
  railVisible: boolean
  /** Without it the session list toggle is visible and disabled. */
  onToggleRail?: () => void
}

/**
 * The app's main pane, chosen from the store: a draft, the open session, the
 * offline screen, the opening state or home. A draft and a session are the same
 * view with other data, and one instance when the draft becomes the session.
 */
export function ShellPane({ railVisible, onToggleRail }: ShellPaneProps) {
  const offline = useOfflineNotice()
  const session = useSessionsStore(selectedSession)
  const promptRef = useRef<HTMLTextAreaElement>(null)
  const draft = useDraftSession(promptRef)
  const open = useOpenSession()

  const shown = draft ?? open
  if (shown) {
    const { key, ...view } = shown
    return (
      <SessionView
        key={key}
        {...view}
        promptRef={promptRef}
        railVisible={railVisible}
        onToggleRail={onToggleRail}
      />
    )
  }
  if (offline) return <SessionOfflineState {...offline} />
  if (session) {
    return <SessionOpeningState label="opening session…" note={session.title} />
  }
  return <SessionHomeState />
}
