import { Tooltip } from '../components/Tooltip'

/** The persistent two-line status bubble of a finalizing dictation, on its button. */
export function FinalizingTooltip({ onAction }: { onAction: () => void }) {
  return (
    <Tooltip
      content={'Finalizing dictation\ninserting the transcript on this device'}
      persistent
      ariaLive="polite"
    >
      <button type="button" className="btn" aria-label="Finalizing dictation" onClick={onAction}>
        finalizing…
      </button>
    </Tooltip>
  )
}
