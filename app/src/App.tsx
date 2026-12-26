import { useState } from 'react'
import type { CSSProperties } from 'react'
import { useSessionsConnection, useSessionsStore } from './sessions'
import { listedCount } from './sessions/history'
import type { AppSettings } from './settings'
import {
  COMPOSER_WIDTH_DEFAULT,
  QUEUE_VISIBLE_ROWS_DEFAULT,
  TRANSCRIPT_WIDTH_DEFAULT,
  clampComposerWidthRem,
  clampQueueVisibleRows,
  clampTranscriptWidthRem,
} from './settings'
import { AppTitlebar } from './components/AppTitlebar'
import { CommandPalette } from './components/CommandPalette'
import { McpConsent } from './components/McpConsent'
import { PaneResizer } from './components/PaneResizer'
import { SessionSidebar } from './components/SessionSidebar'
import { SettingsModal } from './components/SettingsModal'
import { CONNECTION_LABEL } from './components/shell/connection-label'
import { ShellPane, useHasSessionHeader } from './components/shell/ShellPane'
import { RAIL_WIDTH, useSessionRail } from './components/shell/useSessionRail'
import { useSessionUrl } from './components/shell/useSessionUrl'
import { useShellKeys } from './components/shell/useShellKeys'

/** The layout settings as the custom properties the stylesheets read. */
function layoutVariables(settings: AppSettings): CSSProperties {
  return {
    '--transcript-width': `${clampTranscriptWidthRem(
      settings.transcriptWidthRem ?? TRANSCRIPT_WIDTH_DEFAULT,
    )}rem`,
    '--composer-width': `${clampComposerWidthRem(
      settings.composerWidthRem ?? COMPOSER_WIDTH_DEFAULT,
    )}rem`,
    '--queue-visible-rows': `${clampQueueVisibleRows(
      settings.queueVisibleRows ?? QUEUE_VISIBLE_ROWS_DEFAULT,
    )}`,
  } as CSSProperties
}

export default function App() {
  const connection = useSessionsStore((state) => state.connection)
  const sessionCount = useSessionsStore(listedCount)
  const settings = useSessionsStore((state) => state.settings)
  const updateSettings = useSessionsStore((state) => state.updateSettings)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const hasSessionHeader = useHasSessionHeader()
  const rail = useSessionRail()

  useSessionsConnection()
  useSessionUrl()
  useShellKeys({
    onToggleRail: rail.toggle,
    onOpenSettings: () => setSettingsOpen(true),
    onCancelHold: rail.cancelHold,
  })

  return (
    <div className="app" style={layoutVariables(settings)}>
      <AppTitlebar
        sessionCount={sessionCount}
        connection={connection}
        connectionLabel={CONNECTION_LABEL[connection]}
        onOpenSettings={() => setSettingsOpen(true)}
        rail={
          hasSessionHeader
            ? undefined
            : {
                visible: rail.visible,
                label: 'session list',
                onToggle: rail.toggle,
              }
        }
      />

      <div
        className={`shell-body${rail.visible ? '' : ' is-rail-closed'}${
          rail.peeking ? ' is-rail-peek' : ''
        }`}
        style={{ '--rail-w': `${rail.width}px` } as CSSProperties}
      >
        {rail.visible ? (
          <SessionSidebar
            onNavigate={rail.closeDrawer}
            onClose={() => rail.setOpen(false)}
            resizer={
              <PaneResizer
                edge="right"
                value={rail.width}
                min={RAIL_WIDTH.min}
                max={RAIL_WIDTH.max}
                label="Resize session list"
                onChange={rail.setWidth}
                onReset={rail.resetWidth}
              />
            }
            hotkeys={rail.hold}
          />
        ) : null}

        <div className="shell-main">
          <ShellPane railVisible={rail.visible} onToggleRail={rail.toggle} />
        </div>
      </div>

      {settingsOpen ? (
        <SettingsModal
          settings={settings}
          onSave={updateSettings}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}

      <CommandPalette />
      <McpConsent />
    </div>
  )
}
