import { useState } from 'react'
import { useSessionsStore } from '../sessions'
import { AppTitlebar } from '../components/AppTitlebar'
import { SessionSidebar, type SessionHotkeys } from '../components/SessionSidebar'
import { SettingsModal } from '../components/SettingsModal'
import { CONNECTION_LABEL } from '../components/shell/connection-label'
import { ShellPane, useHasSessionHeader } from '../components/shell/ShellPane'

const NO_HOTKEYS: SessionHotkeys = { active: false, prefix: '', exactIndex: null }

/** The app's own main pane. The scenario's seed decides what it shows. */
export { ShellPane as MockShellPane }

/**
 * The shell at a glance: the app's titlebar, session rail and main pane over a
 * seeded store. Below 1100px the rail is a drawer, closed at first, as in the app.
 */
export function MockAppFrame() {
  const [railVisible, setRailVisible] = useState(() => window.innerWidth > 1100)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const connection = useSessionsStore((store) => store.connection)
  const sessionCount = useSessionsStore((store) => store.sessions.length)
  const settings = useSessionsStore((store) => store.settings)
  const updateSettings = useSessionsStore((store) => store.updateSettings)
  const hasSessionHeader = useHasSessionHeader()
  const toggleRail = () => setRailVisible((value) => !value)

  return (
    <div className="mock-shell-frame">
      <AppTitlebar
        sessionCount={sessionCount}
        connection={connection}
        connectionLabel={CONNECTION_LABEL[connection]}
        onOpenSettings={() => setSettingsOpen(true)}
        rail={
          hasSessionHeader
            ? undefined
            : { visible: railVisible, label: 'session list', onToggle: toggleRail }
        }
      />
      <div className={`shell-body${railVisible ? '' : ' is-rail-closed'}`}>
        {railVisible ? (
          <SessionSidebar
            onNavigate={() => {
              if (window.innerWidth <= 1100) setRailVisible(false)
            }}
            onClose={() => setRailVisible(false)}
            hotkeys={NO_HOTKEYS}
          />
        ) : null}
        <div className="shell-main">
          <ShellPane railVisible={railVisible} onToggleRail={toggleRail} />
        </div>
      </div>
      {settingsOpen ? (
        <SettingsModal
          settings={settings}
          onSave={updateSettings}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}
    </div>
  )
}
