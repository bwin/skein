import type { SessionsConnection } from '../../sessions'

/** The short name of the state in which no session can be read. */
export const OFFLINE_LABEL = 'session api unavailable'

/** What the titlebar says about the connection to the local server. */
export const CONNECTION_LABEL: Record<SessionsConnection, string> = {
  unsupported: OFFLINE_LABEL,
  open: 'local · connected',
  connecting: 'connecting…',
  disconnected: 'disconnected',
}
