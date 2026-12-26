import { useMemo } from 'react'
import { useSessionsStore } from '../../sessions'
import {
  canStream,
  NO_EVENT_SOURCE,
  SERVER_UNREACHABLE,
} from '../../sessions/connection'

/** Why nothing can be read or started right now, and what can be done. */
export interface OfflineNotice {
  note: string
  /** Try to reconnect now; absent when trying again cannot help. */
  onRetry?: () => void
}

const SERVER_NOTE = `${SERVER_UNREACHABLE} No session can be read or started until it runs again. skein tries to reconnect every few seconds.`

/** Null while the server is there, or while the first attempt still runs. */
export function useOfflineNotice(): OfflineNotice | null {
  const offline = useSessionsStore((store) => store.connection === 'unsupported')
  const connect = useSessionsStore((store) => store.connect)
  return useMemo(() => {
    if (!offline) return null
    if (!canStream()) return { note: NO_EVENT_SOURCE }
    return { note: SERVER_NOTE, onRetry: connect }
  }, [offline, connect])
}
