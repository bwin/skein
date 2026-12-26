import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_SETTINGS, normalizeSettings } from '../settings'
import type { AppSettings } from '../settings'
import { tabbableIn } from '../ui/focusable'
import { useDictationModel } from '../useDictationModel'
import { SettingsGeneral } from './SettingsGeneral'
import {
  SettingsAbout,
  SettingsDictation,
  SettingsNewSessions,
} from './SettingsPanels'
import { Modal } from './ui/Modal'

interface SettingsModalProps {
  settings: AppSettings
  onSave: (settings: AppSettings) => void
  onClose: () => void
}

type Section = 'general' | 'new-sessions' | 'dictation' | 'about'

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'new-sessions', label: 'New sessions' },
  { id: 'dictation', label: 'Dictation' },
  { id: 'about', label: 'About' },
]

/**
 * Settings E: fixed-height dialog, section rail, always-present content
 * scrollbar. Drafts are local until Save; Cancel/backdrop/Esc discard.
 */
export function SettingsModal({
  settings,
  onSave,
  onClose,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<AppSettings>(settings)
  const [section, setSection] = useState<Section>('general')
  // The first field of the page it opens on; read once, when the dialog mounts.
  const firstFieldRef = useRef<HTMLElement | null>(null)
  const contentRef = useCallback((content: HTMLDivElement | null) => {
    firstFieldRef.current = content ? (tabbableIn(content)[0] ?? null) : null
  }, [])
  const dictationModel = useDictationModel()

  useEffect(() => {
    setDraft(settings)
    setSection('general')
  }, [settings])

  const patch = (next: Partial<AppSettings>) =>
    setDraft((current) => ({ ...current, ...next }))

  const save = () => {
    onSave(normalizeSettings(draft))
    onClose()
  }

  return (
    <Modal
      layer="settings"
      onDismiss={onClose}
      labelledBy="settings-title"
      scrimClassName="settings-scrim"
      className="settings-modal"
      initialFocusRef={firstFieldRef}
    >
      <header className="settings-head">
        <div>
          <div className="settings-kicker">settings</div>
          <h2 className="settings-title" id="settings-title">
            Workspace &amp; session defaults
          </h2>
          <div className="settings-sub">
            Fixed height; the content scrolls. Save applies changes without a
            reload; session defaults affect new sessions.
          </div>
        </div>
        <button type="button" className="btn" onClick={onClose}>
          close
        </button>
      </header>

      <div className="settings-body">
        <nav className="settings-nav" aria-label="Settings sections">
          {SECTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`settings-nav-item${section === item.id ? ' is-on' : ''}`}
              aria-current={section === item.id ? 'page' : undefined}
              onClick={() => setSection(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="settings-content" ref={contentRef}>
          {section === 'general' ? (
            <SettingsGeneral draft={draft} patch={patch} />
          ) : null}
          {section === 'new-sessions' ? (
            <SettingsNewSessions draft={draft} patch={patch} />
          ) : null}
          {section === 'dictation' ? (
            <SettingsDictation model={dictationModel} />
          ) : null}
          {section === 'about' ? <SettingsAbout /> : null}
        </div>
      </div>

      <footer className="settings-foot">
        <button
          type="button"
          className="text-button"
          onClick={() => setDraft(DEFAULT_SETTINGS)}
        >
          reset
        </button>
        <span className="settings-foot-note">local only · no sync</span>
        <span className="settings-foot-spacer" />
        <button type="button" className="btn" onClick={onClose}>
          cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={save}>
          save
        </button>
      </footer>
    </Modal>
  )
}
