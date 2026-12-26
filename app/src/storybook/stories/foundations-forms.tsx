import { useState } from 'react'
import { FormTextFields } from './foundations-forms-text'
import { FormSelection, FormOptions } from './foundations-forms-choices'
import { FormWidths, FormAttachments } from './foundations-forms-layout'
import type { Ordered, Story } from './types'

function FormsStory() {
  const [last, setLast] = useState('none yet')

  return (
    <div className="sb-forms-page">
      <FormTextFields onAction={setLast} />
      <FormSelection onAction={setLast} />
      <FormOptions onAction={setLast} />
      <FormWidths onAction={setLast} />
      <FormAttachments onAction={setLast} />

      <p className="sb-note sb-form-foot">
        Last local action: <span className="sb-readout">{last}</span>. Every
        value above is local to this page. Width sliders reuse the production
        constants and <code>formatWidthRem</code>; the segmented group mirrors
        Send with, and the composer hint follows it.
      </p>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'forms',
    order: 60,
    level: 'foundations',
    title: 'Forms',
    blurb:
      'One live page of the production form vocabulary: settings text and select fields, session search, ModelSelect, the HeaderAgentSelect dropdown, checkbox, send-shortcut segmented group, rem width sliders, composer textarea, attachment chips and disabled/error specimens.',
    source: 'app/src/components/settings.css',
    layout: 'pad',
    previewHeight: 300,
    canvasHeight: 940,
    notes: [
      'Every control uses production class names or a real component. Only the page grouping and card frame are story-local.',
      'All values are local. No server, file chooser, bridge, upload or network request runs; the attachment chips are the real AttachmentStrip with local remove.',
      'The three sliders reuse the production settings constants: minimap 0.02–0.40×, transcript 40–90rem and composer 30–70rem at 0.25rem steps.',
      'Transcript and Composer width readouts use formatWidthRem, e.g. 58.75rem · 940px. They describe shell values; the fixed story specimen does not resize.',
      'The send-shortcut segmented group mirrors Settings → Send with. The composer hint follows the local choice.',
      'The disabled input is genuinely disabled and skipped by Tab; the path field is aria-invalid with a production settings-warning alert.',
      'Production’s type floor is 9px; labels, notes, readouts and field text stay at or above it.',
    ],
    behavior: [
      'Type in the working-directory, search or composer field to update the page.',
      'Choose a permission mode or seeded model; open the agent dropdown and pick main or a branch.',
      'Toggle Wide minimap, switch the send shortcut, drag any slider, or remove/reset the attachment chips.',
      'Every change updates local state and the last-action readout only.',
    ],
    accessibility: [
      'Every field has a visible label or an aria-label; the error input uses aria-invalid, aria-describedby and role="alert".',
      'The three sliders are native ranges with aria-valuetext, the segmented group uses aria-pressed in a labelled group and the checkbox keeps its native input.',
      'The custom dropdown keeps the production dialog/listbox semantics, keyboard navigation and focus return; the attachment remove buttons name their file.',
    ],
    usedIn: [
      { label: 'SettingsModal', href: '#/views/settings-modal' },
      { label: 'SessionSidebar', href: '#/views/session-sidebar' },
      { label: 'Composer', href: '#/composites/composer' },
      { label: 'HeaderAgentSelect', href: '#/controls/header-agent-select' },
    ],
    render: () => <FormsStory />,
  },
]
