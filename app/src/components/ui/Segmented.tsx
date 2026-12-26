import { useId, type ReactNode } from 'react'

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
}

export interface SegmentedProps<T extends string> {
  label: ReactNode
  options: ReadonlyArray<SegmentedOption<T>>
  value: T
  onChange: (value: T) => void
  note?: ReactNode
  /** Id of the label element; generated when omitted. */
  labelId?: string
}

/** A labelled single-choice group of toggle buttons, with an optional note. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  note,
  labelId,
}: SegmentedProps<T>) {
  const generated = useId()
  const id = labelId ?? generated
  return (
    <div className="ui-field">
      <span className="ui-field-label" id={id}>
        {label}
      </span>
      <div className="ui-seg" role="group" aria-labelledby={id}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className="ui-seg-btn"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      {note ? <span className="ui-field-note">{note}</span> : null}
    </div>
  )
}
