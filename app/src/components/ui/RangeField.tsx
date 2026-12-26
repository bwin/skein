import type { ReactNode } from 'react'

export interface RangeFieldProps {
  id: string
  label: ReactNode
  min: number
  max: number
  step: number
  value: number
  /** The formatted value, shown in the readout and read by assistive tech. */
  valueText: string
  note?: ReactNode
  onChange: (value: number) => void
}

/** A labelled range with a right-aligned readout and an optional note. */
export function RangeField({
  id,
  label,
  min,
  max,
  step,
  value,
  valueText,
  note,
  onChange,
}: RangeFieldProps) {
  return (
    <div className="ui-field">
      <label className="ui-field-label" htmlFor={id}>
        {label}
      </label>
      <div className="ui-range-row">
        <input
          id={id}
          type="range"
          className="ui-range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={valueText}
          onChange={(event) => onChange(Number(event.currentTarget.value))}
        />
        <output className="ui-range-readout" htmlFor={id}>
          {valueText}
        </output>
      </div>
      {note ? <span className="ui-field-note">{note}</span> : null}
    </div>
  )
}
