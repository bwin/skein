import {
  COMPOSER_WIDTH_DEFAULT,
  COMPOSER_WIDTH_MAX,
  COMPOSER_WIDTH_MIN,
  MINIMAP_MAP_OPTIONS,
  MINIMAP_SCALE_MAX,
  MINIMAP_SCALE_MIN,
  MINIMAP_TURNS_OPTIONS,
  QUEUE_VISIBLE_ROWS_DEFAULT,
  QUEUE_VISIBLE_ROWS_MAX,
  QUEUE_VISIBLE_ROWS_MIN,
  TRANSCRIPT_WIDTH_DEFAULT,
  TRANSCRIPT_WIDTH_MAX,
  TRANSCRIPT_WIDTH_MIN,
  formatMinimapScale,
  formatWidthRem,
} from '../settings'
import type { AppSettings, SendShortcut } from '../settings'
import { IS_MAC, MOD_LABEL } from '../platform'
import { RangeField } from './ui/RangeField'
import { Segmented } from './ui/Segmented'

export interface SettingsPanelProps {
  draft: AppSettings
  patch: (next: Partial<AppSettings>) => void
}

const ENTER_KEYS = `${MOD_LABEL}${IS_MAC ? '' : '+'}Enter`

const SEND_SHORTCUT_OPTIONS: { value: SendShortcut; label: string }[] = [
  { value: 'ctrl-enter', label: ENTER_KEYS },
  { value: 'enter', label: 'Enter' },
]

/** The layout fields; they sit directly in the panel, so the fragment has no box. */
function SettingsLayout({ draft, patch }: SettingsPanelProps) {
  const transcriptWidth = draft.transcriptWidthRem ?? TRANSCRIPT_WIDTH_DEFAULT
  const composerWidth = draft.composerWidthRem ?? COMPOSER_WIDTH_DEFAULT
  const queueVisibleRows = draft.queueVisibleRows ?? QUEUE_VISIBLE_ROWS_DEFAULT

  return (
    <>
      <div className="settings-section-title">layout</div>

      <RangeField
        id="settings-transcript-width"
        label="Transcript width"
        min={TRANSCRIPT_WIDTH_MIN}
        max={TRANSCRIPT_WIDTH_MAX}
        step={0.25}
        value={transcriptWidth}
        valueText={formatWidthRem(transcriptWidth)}
        note="Maximum reading column, in rem. Applied after Save; the transcript stays at 100% below this width."
        onChange={(value) => patch({ transcriptWidthRem: value })}
      />

      <RangeField
        id="settings-composer-width"
        label="Composer width"
        min={COMPOSER_WIDTH_MIN}
        max={COMPOSER_WIDTH_MAX}
        step={0.25}
        value={composerWidth}
        valueText={formatWidthRem(composerWidth)}
        note="Composer card width, in rem. Applied after Save; never wider than the available pane."
        onChange={(value) => patch({ composerWidthRem: value })}
      />

      <RangeField
        id="settings-queue-visible-rows"
        label="Visible queued items"
        min={QUEUE_VISIBLE_ROWS_MIN}
        max={QUEUE_VISIBLE_ROWS_MAX}
        step={1}
        value={queueVisibleRows}
        valueText={`${queueVisibleRows} rows`}
        note="Expanded queue rows before the queue body scrolls, including paused rows. Applied after Save."
        onChange={(value) => patch({ queueVisibleRows: value })}
      />

      <RangeField
        id="settings-minimap-scale"
        label="Minimap scale"
        min={MINIMAP_SCALE_MIN}
        max={MINIMAP_SCALE_MAX}
        step={0.005}
        value={draft.minimapScale}
        valueText={formatMinimapScale(draft.minimapScale)}
        note="Map px per transcript px. Short sessions fill the rail; longer ones scroll at this scale."
        onChange={(value) => patch({ minimapScale: value })}
      />

      <Segmented
        label="Minimap map"
        labelId="settings-minimap-map-label"
        options={MINIMAP_MAP_OPTIONS}
        value={draft.minimapMap}
        onChange={(value) => patch({ minimapMap: value })}
        note="Turns are message blocks. Density adds tool and attachment bands; hover keeps them hidden until you point at the rail."
      />

      <Segmented
        label="Turn numbers"
        labelId="settings-minimap-turns-label"
        options={MINIMAP_TURNS_OPTIONS}
        value={draft.minimapTurns ?? 'hover'}
        onChange={(value) => patch({ minimapTurns: value })}
        note="Full-turn numbers on the left of the rail. The 3-digit lane is reserved; On hover reveals it without moving the map. No dashed rule."
      />
    </>
  )
}

/** Settings → General: the workspace, then layout. */
export function SettingsGeneral({ draft, patch }: SettingsPanelProps) {
  const sendShortcut = draft.sendShortcut ?? 'ctrl-enter'

  return (
    <div className="settings-panel">
      <div className="settings-section-title">workspace</div>
      <Segmented
        label="Send with"
        labelId="settings-send-shortcut-label"
        options={SEND_SHORTCUT_OPTIONS}
        value={sendShortcut}
        onChange={(value) => patch({ sendShortcut: value })}
        note={
          sendShortcut === 'enter'
            ? 'Plain Enter sends; Shift+Enter always adds a line. Applies after Save.'
            : `Plain Enter adds a line; ${ENTER_KEYS} sends. Shift+Enter always adds a line. Applies after Save.`
        }
      />

      <label className="settings-field settings-toggle-field">
        <span className="settings-toggle">
          <input
            type="checkbox"
            className="settings-checkbox"
            checked={draft.wideMinimap}
            onChange={(event) =>
              patch({ wideMinimap: event.currentTarget.checked })
            }
          />
          <span className="settings-label settings-toggle-label">
            Wide minimap
          </span>
        </span>
        <span className="settings-note">
          2× rail with inline tool/status labels. Falls back to the standard
          rail below 1100px.
        </span>
      </label>

      <SettingsLayout draft={draft} patch={patch} />
    </div>
  )
}
