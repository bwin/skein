import type { ReactNode } from 'react'

export interface EmptyStateProps {
  /**
   * `default` is the draft's: centred, with the illustration and the steps.
   * `compact` is the crew rail's: a dashed box with a title and a note.
   */
  density?: 'default' | 'compact'
  /** An image; wrapped, masked and hidden from assistive tech. */
  illustration?: ReactNode
  /** The small caps word above the title, e.g. "draft". */
  label?: ReactNode
  title: ReactNode
  note?: ReactNode
  /** Rendered as one boxed chip each. */
  steps?: ReactNode[]
}

/**
 * The empty state of a pane. Every slot is optional but the title, so a slot
 * that is not true is simply not passed.
 */
export function EmptyState({
  density = 'default',
  illustration,
  label,
  title,
  note,
  steps,
}: EmptyStateProps) {
  const art = illustration !== undefined && illustration !== null
  return (
    <div
      className={`ui-empty-state ui-empty-state--${density}${art ? ' has-art' : ''}`}
    >
      {art ? (
        <div className="ui-empty-state-art" aria-hidden="true">
          {illustration}
        </div>
      ) : null}
      <div className="ui-empty-state-copy">
        {label ? <div className="ui-empty-state-label">{label}</div> : null}
        <div className="ui-empty-state-title">{title}</div>
        {note ? <div className="ui-empty-state-note">{note}</div> : null}
        {steps && steps.length > 0 ? (
          <div className="ui-empty-state-steps">
            {steps.map((step, index) => (
              <span key={index}>{step}</span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}
