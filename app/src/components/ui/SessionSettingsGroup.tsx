import { useId, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent, MouseEvent, ReactNode } from 'react'
import {
  PERMISSION_MODE_OPTIONS,
  isBypassMode,
} from '../../../shared/permissions.mjs'
import { matchModel, useModelsStore } from '../../models'
import { warnsOfBypass } from '../../sessions/session-settings'
import type { SessionSettingsView } from '../../sessions/session-settings'
import type { SettingsPatch } from '../../sessions/start-settings'
import { EFFORT_WORDS_PLAIN, EffortControl } from './EffortControl'
import { ModelSelect } from '../ModelSelect'
import { Tooltip } from '../Tooltip'
import { useModelCatalog } from '../useModelCatalog'

const BYPASS_WARNING =
  'bypassPermissions starts new sessions with every tool enabled. Use it only in a sandbox you trust.'

type SettingName = 'model' | 'effort' | 'permissionMode'

export interface SessionSettingsGroupProps {
  /** `compact` is one row of chips; `field` is three labelled Settings fields. */
  density: 'compact' | 'field'
  view: SessionSettingsView
  onChange: (patch: SettingsPatch) => void
  /** False leaves the model list unread, e.g. while there is no server to ask. */
  loadModels?: boolean
  /** Wording of the `field` density. */
  labels?: Partial<Record<SettingName, string>>
  notes?: Partial<Record<SettingName, string>>
}

interface Option {
  value: string
  label: string
  disabled?: boolean
}

/** What Skein offers, and a mode the session is in that Skein does not offer. */
function modeOptions(view: SessionSettingsView): Option[] {
  const offered: Option[] = PERMISSION_MODE_OPTIONS.map(({ value, label }) =>
    view.blocked.bypass !== null && isBypassMode(value)
      ? { value, label: `${label} · only before a start`, disabled: true }
      : { value, label },
  )
  const own = [view.value.permissionMode, view.current.permissionMode]
  for (const value of new Set(own)) {
    if (value && !offered.some((option) => option.value === value)) {
      offered.push({ value, label: value })
    }
  }
  return offered
}

interface SelectProps {
  id?: string
  label: string
  value: string
  options: Option[]
  busy: string | null
  /** Said in the tooltip after the value: why an entry is not available. */
  reason: string | null
  className: string
  onChange: (value: string) => void
}

/**
 * A native select that keeps its focus and its tab stop while it is busy: it
 * opens no list and takes no change then, and its tooltip says why.
 */
function GuardedSelect({
  id,
  label,
  value,
  options,
  busy,
  reason,
  className,
  onChange,
}: SelectProps) {
  const ref = useRef<HTMLSelectElement>(null)
  const shown = options.find((option) => option.value === value)?.label ?? value
  const onMouseDown = (event: MouseEvent) => {
    if (!busy) return
    event.preventDefault()
    ref.current?.focus()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (busy && event.key !== 'Tab' && event.key !== 'Escape') event.preventDefault()
  }
  return (
    <Tooltip content={[shown, busy, reason].filter(Boolean).join('\n')}>
      <select
        ref={ref}
        id={id}
        className={className}
        aria-label={label}
        aria-disabled={busy ? true : undefined}
        value={value}
        onMouseDown={onMouseDown}
        onKeyDown={onKeyDown}
        onChange={(event: ChangeEvent<HTMLSelectElement>) => {
          if (!busy) onChange(event.currentTarget.value)
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
    </Tooltip>
  )
}

function Chip({ name, children }: { name: string; children: ReactNode }) {
  return (
    <span className="session-settings-chip">
      <span className="session-settings-key" aria-hidden="true">
        {name}
      </span>
      {children}
    </span>
  )
}

type RowProps = Pick<SessionSettingsGroupProps, 'view' | 'onChange' | 'loadModels'>

/**
 * One row for the prompt card. Widths do not depend on what the lists hold.
 * Reading the model list runs the CLI, so opening a session does not ask for
 * it: the first pointer or focus in the row does. Until then a model stands
 * there by the name it has.
 */
function CompactRow({ view, onChange, loadModels }: RowProps) {
  const { value, current, blocked, busy } = view
  const [used, setUsed] = useState(false)
  const models = useModelsStore((store) => store.catalog?.models)
  const model = matchModel(models ?? [], value.model)
  const catalog = useModelCatalog(
    model,
    loadModels && used,
    matchModel(models ?? [], current.model),
  )
  const options: Option[] = catalog.choices.map((choice) => ({
    ...choice,
    disabled: choice.value === '' && blocked.defaultModel !== null,
  }))
  if (catalog.waiting) options.push({ value: ' ', label: catalog.status, disabled: true })
  return (
    <div
      className="session-settings-row"
      onPointerEnter={() => setUsed(true)}
      onFocus={() => setUsed(true)}
    >
      <Chip name="model">
        <GuardedSelect
          className="session-settings-select"
          label="Model"
          value={model}
          options={options}
          busy={busy}
          reason={blocked.defaultModel}
          onChange={(next) => onChange({ model: next })}
        />
      </Chip>
      <EffortControl
        className="composer-effort"
        label="Effort"
        value={value.effort}
        pending={view.effortPending}
        unknown={view.effortUnknown}
        busy={busy}
        defaultBlocked={blocked.defaultEffort}
        onChange={(next) => onChange({ effort: next })}
      />
      <Chip name="mode">
        <GuardedSelect
          className="session-settings-select"
          label="Permission mode"
          value={value.permissionMode}
          options={modeOptions(view)}
          busy={busy}
          reason={blocked.bypass}
          onChange={(next) => onChange({ permissionMode: next })}
        />
      </Chip>
    </div>
  )
}

/** Three fields for a Settings page, each with its label and its note. */
function Fields({
  view,
  onChange,
  loadModels,
  labels = {},
  notes = {},
}: Omit<SessionSettingsGroupProps, 'density'>) {
  const { value, busy, blocked } = view
  const modeId = useId()
  const effortLabel = labels.effort ?? 'Effort'
  const modeLabel = labels.permissionMode ?? 'Permission mode'
  return (
    <>
      <ModelSelect
        className="settings-field"
        id="settings-model"
        label={labels.model ?? 'Model'}
        value={value.model}
        onChange={(model) => onChange({ model })}
        note={notes.model}
        disabled={busy !== null}
        autoLoad={loadModels}
      />
      <div className="settings-field">
        <span className="settings-label">{effortLabel}</span>
        <EffortControl
          label={effortLabel}
          value={value.effort}
          pending={view.effortPending}
          unknown={view.effortUnknown}
          busy={busy}
          defaultBlocked={blocked.defaultEffort}
          onChange={(effort) => onChange({ effort })}
          variant="settings"
          resetLabel="reset"
          words={EFFORT_WORDS_PLAIN}
          slotWords={[]}
        />
        <span className="settings-note">{notes.effort}</span>
      </div>
      <div className="settings-field">
        <label className="settings-label" htmlFor={modeId}>
          {modeLabel}
        </label>
        <GuardedSelect
          id={modeId}
          className="settings-select"
          label={modeLabel}
          value={value.permissionMode}
          options={modeOptions(view)}
          busy={busy}
          reason={blocked.bypass}
          onChange={(permissionMode) => onChange({ permissionMode })}
        />
        <span className="settings-note">{notes.permissionMode}</span>
      </div>
    </>
  )
}

/**
 * Model, effort and permission mode, always chosen together: in the prompt card
 * and on the Settings page for new sessions. A refused change and the warning
 * about bypass stand next to the controls. `view` says what is shown and what
 * can be chosen; the group itself keeps no setting.
 */
export function SessionSettingsGroup({
  density,
  view,
  onChange,
  loadModels = true,
  labels,
  notes,
}: SessionSettingsGroupProps) {
  const compact = density === 'compact'
  // In the card the messages stand above the row, so the row stays level with
  // the buttons beside it; on a page they follow the fields. Both keep their
  // place while a message comes or goes: the controls are never mounted again.
  const messages = (
    <div className="session-settings-messages">
      {view.error ? (
        <div className="session-settings-error" role="alert">
          {view.error}
        </div>
      ) : null}
      {warnsOfBypass(view) ? (
        <div
          className={compact ? 'session-settings-warning' : 'settings-warning'}
          role="status"
        >
          {BYPASS_WARNING}
        </div>
      ) : null}
    </div>
  )
  return (
    <div
      className={`session-settings is-${density}`}
      role="group"
      aria-label="Session settings"
    >
      {compact ? messages : null}
      {compact ? (
        <CompactRow view={view} onChange={onChange} loadModels={loadModels} />
      ) : (
        <Fields
          view={view}
          onChange={onChange}
          loadModels={loadModels}
          labels={labels}
          notes={notes}
        />
      )}
      {compact ? null : messages}
    </div>
  )
}
