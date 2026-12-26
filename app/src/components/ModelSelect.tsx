import { useId } from 'react'
import { useModelCatalog } from './useModelCatalog'

interface ModelSelectProps {
  label: string
  value: string
  onChange: (value: string) => void
  /** Optional stable id; otherwise a React id is generated. */
  id?: string
  note?: string
  disabled?: boolean
  className?: string
  /** Set false when a parent already loaded the store. */
  autoLoad?: boolean
}

/**
 * Native select backed by the live CLI catalog, laid out as a Settings field.
 * The empty value is the CLI default. The list and its loading come from
 * `useModelCatalog`, so another surface can show the same list in its own
 * layout.
 */
export function ModelSelect({
  label,
  value,
  onChange,
  id,
  note,
  disabled = false,
  className = '',
  autoLoad = true,
}: ModelSelectProps) {
  const reactId = useId()
  const selectId = id || `model-select-${reactId.replace(/:/g, '')}`
  const statusId = `${selectId}-status`
  const catalog = useModelCatalog(value, autoLoad)

  return (
    <div className={`model-select${className ? ` ${className}` : ''}`}>
      <label className="settings-label model-select-label" htmlFor={selectId}>
        {label}
      </label>
      <select
        id={selectId}
        className="settings-select model-select-control"
        value={value}
        aria-describedby={statusId}
        aria-busy={catalog.loading || undefined}
        disabled={disabled || catalog.waiting}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        {catalog.choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>
      {note ? <span className="settings-note model-select-note">{note}</span> : null}
      <span
        className={`model-select-status${catalog.failed ? ' is-error' : ''}`}
        id={statusId}
        aria-live="polite"
      >
        {catalog.status}
        {catalog.failed ? (
          <button
            type="button"
            className="model-select-retry"
            onClick={catalog.retry}
          >
            retry
          </button>
        ) : null}
      </span>
    </div>
  )
}
