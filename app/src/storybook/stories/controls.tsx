import { useState } from 'react'
import { EFFORT_WORDS_PLAIN, EffortControl } from '../../components/ui/EffortControl'
import { ModelSelect } from '../../components/ModelSelect'
import type { CoverageRow, Ordered, Story, StoryContext } from './types'

function EffortStory({ variant }: StoryContext) {
  const [value, setValue] = useState('high')
  const [value2, setValue2] = useState('medium')
  if (variant === 'states') {
    return (
      <div className="sb-state-grid">
        <div className="sb-state-cell">
          <span className="sb-cell-label">CLI default</span>
          <EffortControl value="" onChange={() => {}} />
        </div>
        <div className="sb-state-cell">
          <span className="sb-cell-label">low · 7 px</span>
          <EffortControl value="low" onChange={() => {}} />
        </div>
        <div className="sb-state-cell">
          <span className="sb-cell-label">selected xhigh · 11 px</span>
          <EffortControl value="xhigh" onChange={() => {}} />
        </div>
        <div className="sb-state-cell">
          <span className="sb-cell-label">max · 13 px</span>
          <EffortControl value="max" onChange={() => {}} />
        </div>
        <div className="sb-state-cell">
          <span className="sb-cell-label">pending read</span>
          <EffortControl value="high" pending disabled onChange={() => {}} />
        </div>
        <div className="sb-state-cell">
          <span className="sb-cell-label">unknown</span>
          <EffortControl value="high" unknown onChange={() => {}} />
        </div>
        <div className="sb-state-cell">
          <span className="sb-cell-label">custom value</span>
          <EffortControl value="deep" onChange={() => {}} />
        </div>
        <div className="sb-state-cell">
          <span className="sb-cell-label">disabled</span>
          <EffortControl value="high" disabled onChange={() => {}} />
        </div>
      </div>
    )
  }
  if (variant === 'settings') {
    return (
      <div className="sb-panel">
        <span className="settings-label">Default effort</span>
        <EffortControl
          variant="settings"
          resetLabel="reset"
          words={EFFORT_WORDS_PLAIN}
          slotWords={[]}
          label="Default effort"
          value={value2}
          onChange={setValue2}
          note="Applied at spawn; the composer dock can change it for a live session."
        />
        <span className="sb-note">
          Selected bar grades 8 / 10 / 12 / 12 / 12; the 30 px pill and 58 px
          slot are unchanged.
        </span>
        <span className="sb-note">
          Readout: <span className="sb-readout">{value2 || 'CLI default'}</span>
        </span>
      </div>
    )
  }
  return (
    <div className="sb-panel">
      <div className="sb-panel-head">
        <span className="sb-cell-label">applied effort · live</span>
        <span className="sb-readout">{value || 'CLI default'}</span>
      </div>
      <EffortControl
        label="Applied effort"
        value={value}
        onChange={setValue}
        note="From the running process. Model caps can downgrade it."
      />
      <p className="sb-note">
        Click a bar or use arrow keys, Home and End. The effort key is a separate
        tab stop that resets to the CLI default. Pending and unknown never select
        a false bar.
      </p>
    </div>
  )
}

function ModelStory({ variant }: StoryContext) {
  const [value, setValue] = useState(variant === 'custom' ? 'claude-experimental' : 'sonnet')
  return (
    <div className="sb-panel sb-model-panel">
      <ModelSelect
        label="model (optional)"
        value={value}
        onChange={setValue}
        autoLoad={false}
        note="Seeded catalog · no CLI probe in the storybook."
      />
      <span className="sb-note">
        Current value: <span className="sb-readout">{value || 'CLI default'}</span>
      </span>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'effort',
    order: 100,
    level: 'controls',
    title: 'EffortControl',
    blurb:
      'The five-bar effort picker with a tiered selected bar, a tight compact value slot measured from xhi/max, and the 1.3s pending bounce loader.',
    source: 'app/src/components/ui/EffortControl.tsx',
    variants: [
      { id: 'live', label: 'live' },
      { id: 'states', label: 'states' },
      { id: 'settings', label: 'settings' },
    ],
    layout: 'pad',
    previewHeight: 170,
    canvasHeight: 520,
    notes: [
      'Five bars; compact short values lo, med, hi, xhi, max or cli.',
      'Selected height grades 7 / 9 / 11 / 11 / 13 px; hi and xhi share 11, max is 13.',
      'Hover previews the active height; the pill and bars do not move.',
      'The compact value slot is measured from xhi/max; a custom value grows it.',
      'Pending shows … and the 1.3 s bounce; unknown shows n/a.',
      'Settings keeps its 30 px pill and 58 px slot; its selected bar grades 8 / 10 / 12 / 12 / 12.',
    ],
    behavior: [
      'Click a bar to change the local applied effort; click effort (or reset in Settings) to return to the CLI default.',
      'Pending reads … and runs the 1.3s bounce across the five bars; unknown reads n/a, and a custom value shows its raw string.',
    ],
    accessibility: [
      'role="radiogroup" with five role="radio" bars and aria-checked.',
      'Full level names are in each bar’s shared tooltip and aria-label; the short value is visual only.',
      'The reset key is a native button with a clear aria-label and shared tooltip.',
      'Disabled removes the bars and the reset key from the tab order.',
      'While a change is on its way (busy) the bars keep their focus, are aria-disabled and take no change; the tooltip says why. The session-settings story shows it.',
      'Pending sets aria-busy="true"; the visible value is … while the live and tooltip text is Checking applied effort.',
      'Each bar’s i is aria-hidden, so the bars are decorative and the labels carry the state.',
    ],
    usedIn: [
      { label: 'SessionView composer dock', href: '#/views/session-view' },
      { label: 'SessionView draft dock', href: '#/views/draft-view' },
      { label: 'SettingsModal', href: '#/views/settings-modal' },
    ],
    render: (context) => <EffortStory {...context} />,
  },
  {
    id: 'model-select',
    order: 120,
    level: 'controls',
    title: 'ModelSelect',
    blurb:
      'A native select backed by a seeded catalog, laid out as a Settings field. No CLI probe runs in the storybook.',
    source: 'app/src/components/ModelSelect.tsx',
    variants: [
      { id: 'settings', label: 'settings' },
      { id: 'custom', label: 'custom value' },
    ],
    layout: 'pad',
    previewHeight: 200,
    canvasHeight: 400,
    notes: [
      'The empty value is the CLI default.',
      'A saved value that is not in the catalog is preserved as “Custom: …”.',
      'The catalog status line is always present and aria-live; a cached catalog reads \u201ccached 4m ago\u201d and its age stays relative at any age.',
      'The list and its loading come from useModelCatalog, separate from this layout; the model select of SessionSettingsGroup uses the same list.',
    ],
    behavior: ['The native select opens and changes the local value.'],
    accessibility: [
      'The label is bound with htmlFor.',
      'The status line is aria-describedby and aria-live.',
      'Loading disables the control only while no catalog exists.',
    ],
    usedIn: [{ label: 'SessionSettingsGroup', href: '#/controls/session-settings' }],
    render: (context) => <ModelStory {...context} />,
  },
]

export const coverage: Ordered<CoverageRow>[] = [
  {
    file: 'DictationControl.tsx',
    order: 130,
    status: 'story',
    story: 'dictation-control',
    note: 'App-only: only the 24×24 icon-only mic in idle, loading, listening, finalizing and error, with a fully local fake Dictation. Idle hints open on hover/focus; phase statuses stay open as two-line persistent tooltips. Web hides the control, and a missing/installing/error model removes it rather than opening a panel. Nothing records.',
  },
  {
    file: 'DictationSetup.tsx',
    order: 140,
    status: 'story',
    story: 'dictation-setup',
    note: 'Settings → Dictation in unavailable, missing, installing (progress/bytes/rate + cancel), unmanaged warning, error/retry and ready states. This is the only surface that installs or inspects the local model; the composer never mounts a first-use panel. Actions are local no-ops; no audio, bridge or disk write runs.',
  },
  {
    file: 'ui/EffortControl.tsx',
    order: 180,
    status: 'story',
    story: 'effort',
    note: 'Five-bar compact picker with the CLI reset key and tiered selected heights 7/9/11/11/13 in a 13px track; the value slot is measured from xhi/max and grows for a custom value. Pending shows … with aria-busy and the 1.3s five-bar bounce, unknown shows n/a, and the settings variant keeps its 30px pill and fixed 58px slot with selected heights 8/10/12/12/12.',
  },
  {
    file: 'MicButton.tsx',
    order: 250,
    status: 'parent',
    note: 'Covered by DictationControl and the app-surface Composer/ComposerDock action row: a fixed 24×24 icon-only mic with a 14px glyph and idle/loading/listening/finalizing/error phases. Idle is flat with a hover/focus-only hint; the active phases keep a persistent two-line status tooltip. No wrapper, row or install panel, and no native title.',
  },
  {
    file: 'ModelSelect.tsx',
    order: 260,
    status: 'story',
    story: 'model-select',
    note: 'Settings and custom-value variants with a seeded catalog. The list and its loading are useModelCatalog.',
  },
  {
    file: 'useModelCatalog.ts',
    order: 1730,
    status: 'parent',
    note: 'The model list and its loading, read by ModelSelect and SessionSettingsGroup and shown by the model-select and session-settings stories. The model a session runs with stands in it under its own name when no entry fits. No layout of its own.',
  },
]
