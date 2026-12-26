import type { PointerEvent } from 'react'
import type { Dictation } from '../useDictation'
import { Tooltip } from './Tooltip'
import { MicIcon } from './ui/icons'

export interface MicButtonProps {
  dictation: Dictation
  disabled?: boolean
}

interface MicCopy {
  stateClass: string
  label: string
  /** Two-line status while a phase lasts; one-line hover hint when idle. */
  tooltip: string
  persistent: boolean
}

function micCopy(dictation: Dictation): MicCopy {
  switch (dictation.phase) {
    case 'loading':
      return {
        stateClass: 'is-loading',
        label: 'Starting dictation',
        tooltip: `${dictation.statusLabel || 'Starting dictation'}\nthe local model is warming up`,
        persistent: true,
      }
    case 'listening':
      return {
        stateClass: 'is-recording',
        label: 'Stop dictation and insert',
        tooltip:
          'Stop dictation and insert\nEsc cancels · speech recognition by Kroko.ai, on this device',
        persistent: true,
      }
    case 'finalizing':
      return {
        stateClass: 'is-finalizing',
        label: 'Finalizing dictation',
        tooltip:
          'Finalizing dictation\ninserting the transcript on this device',
        persistent: true,
      }
    case 'error':
      return {
        stateClass: 'is-error',
        label: 'Retry dictation',
        tooltip: `Dictation error\n${
          dictation.error ?? 'Hold the mic to try again'
        }`,
        persistent: true,
      }
    default:
      return {
        stateClass: 'is-idle',
        label: 'Hold to dictate',
        tooltip:
          'Hold to dictate · release inserts · Esc cancels · speech recognition by Kroko.ai, on this device',
        persistent: false,
      }
  }
}

/**
 * Icon-only hold-to-talk mic. The button owns only the pointer hold and the
 * phase copy; recognition, cancellation and insertion stay in `useDictation`.
 * Geometry is fixed at 24x24 so the composer action row never reflows.
 */
export function MicButton({ dictation, disabled = false }: MicButtonProps) {
  const copy = micCopy(dictation)

  const startHold = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    void dictation.start()
  }

  const stopHold = (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault()
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    dictation.stop()
  }

  return (
    <Tooltip
      content={copy.tooltip}
      persistent={copy.persistent}
      ariaLive={
        copy.persistent
          ? dictation.phase === 'error'
            ? 'assertive'
            : 'polite'
          : undefined
      }
    >
      <button
        type="button"
        className={`mic-button ${copy.stateClass}`}
        data-phase={dictation.phase}
        aria-pressed={dictation.busy}
        aria-label={copy.label}
        disabled={disabled}
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={startHold}
        onPointerUp={stopHold}
        onPointerCancel={() => dictation.cancel()}
      >
        <MicIcon />
      </button>
    </Tooltip>
  )
}
