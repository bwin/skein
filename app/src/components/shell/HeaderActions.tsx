import { Tooltip } from '../Tooltip'

/** Ends one subagent. It stays focusable while there is nothing to stop and says why. */
export function StopTaskButton({
  running,
  pending,
  onStop,
}: {
  running: boolean
  pending: boolean
  onStop: () => void
}) {
  const available = running && !pending
  return (
    <Tooltip
      content={
        running
          ? 'Stop only this subagent. The parent turn keeps running.'
          : 'This subagent is not running.'
      }
    >
      <button
        type="button"
        className="btn btn-danger session-stop"
        onClick={() => {
          if (available) onStop()
        }}
        aria-disabled={!available || undefined}
      >
        {pending ? 'stopping…' : 'stop'}
      </button>
    </Tooltip>
  )
}

export function DiscardDraftButton({ onDiscard }: { onDiscard: () => void }) {
  return (
    <Tooltip content="Discard this draft">
      <button type="button" className="btn draft-discard" onClick={onDiscard}>
        discard
      </button>
    </Tooltip>
  )
}
