import type { ReactNode, RefObject } from 'react'
import { ATTACH_HINT } from '../../attachment-tray'
import type { SessionSettingsView } from '../../sessions/session-settings'
import type { SettingsPatch } from '../../sessions/start-settings'
import { isDictationReady } from '../../useDictation'
import type { Dictation } from '../../useDictation'
import { DictationControl } from '../DictationControl'
import { Tooltip } from '../Tooltip'
import { AttachIcon } from '../ui/icons'
import { SessionSettingsGroup } from '../ui/SessionSettingsGroup'

/** Model, effort and permission mode of the session the prompt goes to. */
export interface ComposerSettings {
  view: SessionSettingsView
  onChange: (patch: SettingsPatch) => void
  /** The list of models can be asked for. */
  online: boolean
}

interface ActionRowProps {
  /** The empty slot under the context ring, or null when there is no ring. */
  contextSlotRef: RefObject<HTMLSpanElement> | null
  /** Without it the row leaves the group out. */
  settings?: ComposerSettings
  dictation: Dictation
  dictationDisabled: boolean
  onAttach: () => void
  /** The send button. */
  children: ReactNode
}

/** One row below the prompt: context, attach, the settings, mic, send. */
export function ActionRow({
  contextSlotRef,
  settings,
  dictation,
  dictationDisabled,
  onAttach,
  children,
}: ActionRowProps) {
  return (
    <div className="composer-actions">
      {contextSlotRef ? (
        <span className="composer-context-slot" ref={contextSlotRef} />
      ) : null}
      <Tooltip content={ATTACH_HINT}>
        <button
          type="button"
          className="btn composer-attach"
          aria-label="Attach files"
          onClick={onAttach}
        >
          <AttachIcon />
        </button>
      </Tooltip>

      {settings ? (
        <SessionSettingsGroup
          density="compact"
          view={settings.view}
          onChange={settings.onChange}
          loadModels={settings.online}
        />
      ) : (
        <span className="composer-actions-spacer" aria-hidden="true" />
      )}

      {isDictationReady(dictation) ? (
        <DictationControl dictation={dictation} disabled={dictationDisabled} />
      ) : null}
      {children}
    </div>
  )
}
