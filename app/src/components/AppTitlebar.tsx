import { formatCount } from '../format'
import type { SessionsConnection } from '../sessions'
import { SidebarToggle } from './SidebarToggle'
import { Tooltip } from './Tooltip'

export interface AppTitlebarRail {
  visible: boolean
  /** Noun for the pane, e.g. "session list". */
  label: string
  onToggle: () => void
}

export interface AppTitlebarProps {
  /** How many sessions the list holds; null when nothing could be read. */
  sessionCount: number | null
  connection: SessionsConnection
  connectionLabel: string
  onOpenSettings: () => void
  /**
   * Present only where no session header is on screen (draft, home, opening).
   * The loaded session shell keeps its rail toggle in the session header.
   */
  rail?: AppTitlebarRail
}

/**
 * Presentational app titlebar. No store, no network: every value arrives as a
 * prop so the storybook can render it without the app shell.
 */
export function AppTitlebar({
  sessionCount,
  connection,
  connectionLabel,
  onOpenSettings,
  rail,
}: AppTitlebarProps) {
  return (
    <header className="topbar app-topbar">
      {rail ? (
        <SidebarToggle
          side="left"
          open={rail.visible}
          onToggle={rail.onToggle}
          label={rail.label}
          className="app-titlebar-rail"
        />
      ) : null}
      <div className="brand">
        skein<span className="brand-slash">/</span>sessions
      </div>
      <span className="topbar-spacer" />
      <span className="topbar-count">
        {sessionCount ?? formatCount(null)} session{sessionCount === 1 ? '' : 's'}
      </span>
      <Tooltip content="Workspace and session defaults">
        <button
          type="button"
          className="btn topbar-settings"
          onClick={onOpenSettings}
        >
          settings
        </button>
      </Tooltip>
      <Tooltip content={connectionLabel}>
        <span
          className={`connection-pill${connection === 'unsupported' ? ' is-error' : ''}${
            connection === 'open' ? ' is-open' : ''
          }`}
        >
          <span className="connection-dot" />
          {connectionLabel}
        </span>
      </Tooltip>
    </header>
  )
}

export default AppTitlebar
