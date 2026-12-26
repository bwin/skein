import { settingsView } from '../sessions/session-settings'
import type { DictationModel } from '../useDictationModel'
import { DictationSetup } from './DictationSetup'
import type { SettingsPanelProps } from './SettingsGeneral'
import { SessionSettingsGroup } from './ui/SessionSettingsGroup'

/** Settings → Dictation: the one place the speech model is installed. */
export function SettingsDictation({ model }: { model: DictationModel }) {
  return (
    <div className="settings-panel">
      <div className="settings-section-title">dictation</div>
      <DictationSetup model={model} />
    </div>
  )
}

/** Settings → New sessions: where they start and what they start with. */
export function SettingsNewSessions({ draft, patch }: SettingsPanelProps) {
  // A new session has no process yet, so every choice is open.
  const view = settingsView({
    session: { model: null, permissionMode: null },
    state: undefined,
    status: 'idle',
    settings: undefined,
    chosen: {
      model: draft.defaultModel,
      effort: draft.defaultEffort,
      permissionMode: draft.defaultPermissionMode,
    },
  })
  return (
    <div className="settings-panel">
      <div className="settings-section-title">new sessions</div>
      <label className="settings-field">
        <span className="settings-label">Default working directory</span>
        <input
          className="settings-input"
          value={draft.defaultCwd}
          spellCheck={false}
          placeholder="Leave blank for the last-used folder"
          onChange={(event) => patch({ defaultCwd: event.currentTarget.value })}
        />
        <span className="settings-note">
          New drafts start here. Existing sessions keep their own cwd.
        </span>
      </label>
      <SessionSettingsGroup
        density="field"
        view={view}
        onChange={({ model, effort, permissionMode }) =>
          patch({
            ...(model === undefined ? {} : { defaultModel: model }),
            ...(effort === undefined ? {} : { defaultEffort: effort }),
            ...(permissionMode ? { defaultPermissionMode: permissionMode } : {}),
          })
        }
        labels={{
          model: 'Default model',
          effort: 'Default effort',
          permissionMode: 'Permission mode for new sessions',
        }}
        notes={{
          model:
            'Read from the local claude CLI with /model ($0). Aliases resolve to the full id shown; blank keeps the CLI default.',
          effort: 'Applied at spawn; the composer can change it for a live session.',
          permissionMode:
            'Headless mode denies anything that would prompt. There is no approval modal yet; bypass runs every tool with no confirmation.',
        }}
      />
    </div>
  )
}

/** Settings → About. */
export function SettingsAbout() {
  return (
    <div className="settings-panel">
      <div className="settings-section-title">about</div>
      <div className="settings-field">
        <span className="settings-label">Skein 0.1 · local prototype</span>
        <span className="settings-note">
          Sessions are read from <code>~/.claude/projects</code>. Defaults are
          stored in this browser; nothing syncs.
        </span>
      </div>
      <div className="settings-field">
        <span className="settings-label">Loopback only</span>
        <span className="settings-note">
          The API rejects non-loopback Host headers, cross-site requests and
          non-JSON writes. Do not expose it with <code>--host</code>.
        </span>
      </div>
    </div>
  )
}
