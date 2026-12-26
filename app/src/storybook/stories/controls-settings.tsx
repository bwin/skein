import { useState, useRef, useLayoutEffect, useEffect } from 'react'
import { useSessionsStore } from '../../sessions'
import {
  formatWidthRem,
  TRANSCRIPT_WIDTH_DEFAULT,
  COMPOSER_WIDTH_DEFAULT,
} from '../../settings'
import { SettingsModal } from '../../components/SettingsModal'
import type { CoverageRow, Ordered, Story, StoryContext } from './types'

function SettingsStory({ variant }: StoryContext) {
  const settings = useSessionsStore((state) => state.settings)
  const updateSettings = useSessionsStore((state) => state.updateSettings)
  const [open, setOpen] = useState(true)
  const frameRef = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    setOpen(true)
  }, [variant])
  useEffect(() => {
    if (!open) return
    let frame = 0
    const scheduled = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const label =
          variant === 'new-sessions'
            ? 'New sessions'
            : variant === 'about'
              ? 'About'
              : variant === 'dictation'
                ? 'Dictation'
                : 'General'
        const button = Array.from(
          frameRef.current?.querySelectorAll<HTMLButtonElement>('.settings-nav-item') ?? [],
        ).find((item) => item.textContent?.trim() === label)
        button?.click()
      })
    })
    return () => {
      cancelAnimationFrame(scheduled)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [open, variant])
  return (
    <div className="sb-settings-story" ref={frameRef}>
      {open ? (
        <SettingsModal
          settings={settings}
          onSave={updateSettings}
          onClose={() => setOpen(false)}
        />
      ) : (
        <div className="sb-closed-modal">
          <div>
            <span className="settings-kicker">settings closed</span>
            <div className="settings-title">Saved to the local store</div>
            <div className="sb-note">
              cwd {settings.defaultCwd || '-'} · model{' '}
              {settings.defaultModel || 'CLI default'} · effort{' '}
              {settings.defaultEffort || 'CLI default'} · transcript{' '}
              {formatWidthRem(
                settings.transcriptWidthRem ?? TRANSCRIPT_WIDTH_DEFAULT,
              )}{' '}
              · composer{' '}
              {formatWidthRem(settings.composerWidthRem ?? COMPOSER_WIDTH_DEFAULT)}{' '}
              · turn lane {settings.minimapTurns ?? 'hover'}
            </div>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
            open settings
          </button>
        </div>
      )}
    </div>
  )
}

function SettingsFocusStory() {
  const settings = useSessionsStore((state) => state.settings)
  const updateSettings = useSessionsStore((state) => state.updateSettings)
  const [open, setOpen] = useState(false)
  return (
    <div className="sb-settings-story">
      <div className="sb-closed-modal">
        <div>
          <span className="settings-kicker">settings opener</span>
          <div className="sb-note">
            The button stays mounted under the dialog. Closing the dialog by any
            route puts focus back on it.
          </div>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          data-demo="open settings"
          onClick={() => setOpen(true)}
        >
          open settings
        </button>
      </div>
      {open ? (
        <SettingsModal
          settings={settings}
          onSave={updateSettings}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'settings-modal',
    order: 430,
    level: 'views',
    title: 'SettingsModal',
    blurb:
      'The fixed-height settings dialog with its section rail: what new sessions start with (folder, model, effort, permission mode), send shortcut, layout widths, Minimap map and Turn numbers, and the Dictation setup section. Save is local.',
    source: 'app/src/components/SettingsModal.tsx',
    variants: [
      { id: 'general', label: 'general' },
      { id: 'new-sessions', label: 'new sessions' },
      { id: 'dictation', label: 'dictation' },
      { id: 'about', label: 'about' },
    ],
    layout: 'overlay',
    previewHeight: 360,
    canvasHeight: 760,
    notes: [
      'Drafts are local until Save; Cancel, backdrop and Esc discard. The dialog is the shared Modal; the width, queue and minimap sliders are RangeField, and the send shortcut, Minimap map and Turn numbers are Segmented.',
      'The content scroll area always reserves its scrollbar.',
      'New sessions holds the default folder and the session settings group: model, effort and permission mode, the same component as in the prompt card. Bypass shows its warning below the group.',
      'General → Layout has Turn numbers: Visible / On hover (default) / Hidden. Visible always shows the 15px left lane of full user-turn numbers; On hover reserves the lane and fades the labels in without moving the track; Hidden removes the lane and narrows the rail by 15px while the track keeps its exact position. Each number has a 2px tick in the gap to the map, and a 4px clip margin keeps the first and last labels fully visible at the map edges. No dashed rule is painted.',
      'General also includes Send with: Ctrl/Cmd+Enter (the default) or Enter. Plain Enter adds a line unless the Enter option is chosen; Shift+Enter always adds a line.',
      'General also includes Transcript width (40–90rem), Composer width (30–70rem) and Visible queued items (2–8, default 5) native ranges with readouts.',
      'Visible queued items caps the expanded queue body at exactly that many 30px rows plus 4px gaps; the queue header stays outside the cap. The value persists with the other settings and applies after Save.',
      'Minimap scale is a 0.02–0.40× slider with a live ratio readout; Minimap map is a three-way pressed-button group. The story fixture seeds minimapTurns: hover.',
      'Dictation is its own section and the only surface that installs or inspects the local speech model. In the browser storybook the STT bridge is absent, so this section shows the real unavailable state; the full missing/installing/unmanaged/error/ready set lives in the Dictation setup story. The composer has no install panel.',
      'The width readouts update while dragging, but the values only reach the shell after Save. Cancel, backdrop and Esc discard the draft; Save normalizes and commits the rem values to the local store.',
      'The variant tabs drive the real section rail with a click.',
    ],
    behavior: [
      'Switch sections through the real nav; the variant tabs click General, New sessions, Dictation or About.',
      'Drag Transcript width or Composer width; the rem/px output tracks the thumb before Save.',
      'Drag Visible queued items between 2 and 8; the “N rows” readout tracks the thumb and the queue cap applies after Save.',
      'Change Turn numbers, Minimap map or Minimap scale; the pressed states and readout update before Save.',
      'Change fields and press Save; the local store updates and the dialog closes.',
      'Reopen from the closed panel to continue; reset restores defaults.',
    ],
    accessibility: [
      'role="dialog" with aria-modal and a labelled title.',
      'Focus moves to the first field of the page the dialog opens on; Tab is trapped; Escape closes from any focused control and focus returns to the opener.',
      'The width sliders are native ranges with aria-valuetext carrying the same rem/px readout.',
      'The queue-rows slider is a native integer range (2–8) with an “N rows” aria-valuetext and output.',
      'Turn numbers and Minimap map use labelled pressed-button groups; the current option keeps aria-pressed=true.',
    ],
    usedIn: [{ label: 'App shell' }],
    render: (context) => <SettingsStory {...context} />,
  },
  {
    id: 'settings-focus',
    order: 1700,
    level: 'views',
    title: 'SettingsModal focus return',
    blurb:
      'The settings dialog opened from a button that stays mounted, to check Escape from every control and the focus return.',
    source: 'app/src/components/SettingsModal.tsx',
    layout: 'overlay',
    previewHeight: 360,
    canvasHeight: 760,
    notes: [
      'The dialog starts closed. The opener sits under the scrim and keeps its place.',
      'Escape closes the dialog from the first field, a select, an effort bar, a slider, a segmented button, the section rail and the footer buttons.',
    ],
    behavior: [
      'Press the opener; the first field takes focus.',
      'Press Escape, Cancel, Close or the backdrop; focus goes back to the opener. Save does the same and writes to the local store.',
    ],
    accessibility: [
      'Focus returns to the element the dialog was opened from.',
      'Tab and Shift+Tab stay inside the dialog while it is open.',
    ],
    usedIn: [{ label: 'SettingsModal', href: '#/views/settings-modal' }],
    render: () => <SettingsFocusStory />,
  },
]

export const coverage: Ordered<CoverageRow>[] = [
  {
    file: 'SettingsModal.tsx',
    order: 330,
    status: 'story',
    story: 'settings-modal',
    note: 'General (send shortcut, rem Transcript/Composer width sliders with formatWidthRem readouts, 2–8 visible-queue-rows slider, minimap scale/map, and the Visible/On hover/Hidden Turn numbers group seeded to hover), New sessions (default folder, then SessionSettingsGroup), Dictation and About sections; save is local. The browser Dictation section shows the real unavailable state; all six setup states are in the dictation-setup story.',
  },
  {
    file: 'SettingsGeneral.tsx',
    order: 1710,
    status: 'parent',
    note: 'The General section of SettingsModal, shown by the settings-modal story: the workspace, then layout on RangeField and Segmented.',
  },
  {
    file: 'SettingsPanels.tsx',
    order: 1720,
    status: 'parent',
    note: 'The New sessions, Dictation and About sections of SettingsModal, shown by the settings-modal story variants of the same names.',
  },
]
