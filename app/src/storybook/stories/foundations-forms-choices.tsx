import { useState } from 'react'
import { MOD_LABEL, IS_MAC } from '../../platform'
import { PERMISSION_MODES } from '../../settings'
import { crewOrder } from '../../components/CrewRail'
import { HeaderAgentSelect } from '../../components/HeaderAgentSelect'
import { ModelSelect } from '../../components/ModelSelect'
import { Segmented } from '../../components/ui/Segmented'
import { SB_MODEL } from '../../fixture-kit/specimens/audit-models'
import { SB_PRIMARY_SESSION } from '../../fixture-kit/specimens/store-records'
export function FormSelection({ onAction }: { onAction: (text: string) => void }) {
  const [mode, setMode] = useState<string>(PERMISSION_MODES[0].value)
  const [model, setModel] = useState('sonnet')
  const [agent, setAgent] = useState<string | null>(null)

  return (
    <section className="sb-form-card">
      <div className="sb-form-head">
        <span className="sb-cell-label">selection</span>
        <span className="sb-readout">{mode}</span>
      </div>
      <label className="settings-field">
        <span className="settings-label">Permission mode</span>
        <select
          className="settings-select"
          value={mode}
          onChange={(event) => {
            setMode(event.currentTarget.value)
            onAction('changed the permission mode')
          }}
        >
          {PERMISSION_MODES.map((option) => (
            <option value={option.value} key={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <span className="settings-note">selected · {mode}</span>
      </label>
      <ModelSelect
        label="Default model"
        value={model}
        onChange={(next) => {
          setModel(next)
          onAction('picked a seeded model')
        }}
        autoLoad={false}
        note="Seeded catalog · no CLI probe."
      />
      <div className="settings-field">
        <span className="settings-label">Subagent selector</span>
        <div className="sb-form-inline">
          <HeaderAgentSelect
            items={crewOrder(SB_MODEL)}
            selectedTaskId={agent}
            sessionStatus="active"
            sessionTitle={SB_PRIMARY_SESSION.title}
            onSelect={(taskId) => {
              setAgent(taskId)
              onAction(taskId ? 'branch selected locally' : 'main selected')
            }}
          />
          <span className="sb-readout">
            {agent ? 'branch selected' : 'main session'}
          </span>
        </div>
        <span className="settings-note">
          Real custom dropdown · opens a portalled popover-surface panel.
        </span>
      </div>
    </section>
  )
}

export function FormOptions({ onAction }: { onAction: (text: string) => void }) {
  const [wide, setWide] = useState(true)
  const [shortcut, setShortcut] = useState<'ctrl-enter' | 'enter'>('ctrl-enter')
  const [prompt, setPrompt] = useState('Check the exporter for dead branches.')
  const shortcutLabel = `${MOD_LABEL}${IS_MAC ? '' : '+'}Enter`
  const shortcutHint =
    shortcut === 'enter'
      ? 'Enter sends · Shift+Enter adds a line'
      : `${shortcutLabel} sends · Enter adds a line`

  return (
    <section className="sb-form-card">
      <div className="sb-form-head">
        <span className="sb-cell-label">options &amp; prompt</span>
        <span className="sb-readout">{shortcut}</span>
      </div>
      <label className="settings-field settings-toggle-field">
        <span className="settings-toggle">
          <input
            type="checkbox"
            className="settings-checkbox"
            checked={wide}
            onChange={(event) => {
              setWide(event.currentTarget.checked)
              onAction('toggled the wide minimap')
            }}
          />
          <span className="settings-label settings-toggle-label">
            Wide minimap
          </span>
        </span>
        <span className="settings-note">
          {wide ? 'wide rail on' : 'standard rail'} · local toggle
        </span>
      </label>
      <Segmented
        label="Send with"
        labelId="sb-forms-send-label"
        options={[
          { value: 'ctrl-enter', label: shortcutLabel },
          { value: 'enter', label: 'Enter' },
        ]}
        value={shortcut}
        onChange={(value) => {
          setShortcut(value)
          onAction(value === 'enter' ? 'sent with enter' : 'sent with ctrl-enter')
        }}
        note={shortcutHint}
      />
      <label className="settings-field">
        <span className="settings-label">Composer input</span>
        <textarea
          className="composer-input"
          rows={3}
          value={prompt}
          spellCheck={false}
          aria-label="Composer example"
          onChange={(event) => {
            setPrompt(event.currentTarget.value)
            onAction('edited the prompt')
          }}
        />
        <span className="settings-note">
          {shortcutHint} · {prompt.length} chars
        </span>
      </label>
    </section>
  )
}
