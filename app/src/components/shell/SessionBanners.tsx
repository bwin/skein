import { formatCount } from '../../format'
import type { LoadedSession } from '../../sessions'

interface SessionBannersProps {
  /** Result of the last stop of the main turn; empty for none. */
  stopNotice: string
  /** Why the viewed subagent could not be stopped; empty for none. */
  taskError: string
  loaded: LoadedSession | undefined
}

/** Messages about the session, below the header of every pane. */
export function SessionBanners({
  stopNotice,
  taskError,
  loaded,
}: SessionBannersProps) {
  return (
    <>
      {stopNotice ? (
        <div className="session-banner crew-stop-banner" role="status">
          {stopNotice}
        </div>
      ) : null}
      {taskError ? (
        <div className="session-banner crew-stop-banner is-error" role="alert">
          {taskError}
        </div>
      ) : null}
      {loaded?.truncated ? (
        <div className="session-banner">
          Showing the most recent 20,000 events; {formatCount(loaded.dropped)}{' '}
          older events were dropped from this view.
        </div>
      ) : null}
    </>
  )
}
