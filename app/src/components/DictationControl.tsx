import type { Dictation } from '../useDictation'
import { isDictationReady } from '../useDictation'
import { MicButton } from './MicButton'

interface DictationControlProps {
  dictation: Dictation
  /** Composer is starting/stopping/sending: do not begin dictation. */
  disabled: boolean
}

/**
 * Composer-local dictation control.
 *
 * The control is the icon-only mic and nothing else. Model setup (download,
 * progress, errors) lives in Settings → Dictation; a model that is missing,
 * installing or broken removes the mic instead of opening a panel in the
 * composer. Recording stays mounted for every dictation phase.
 */
export function DictationControl({ dictation, disabled }: DictationControlProps) {
  if (!isDictationReady(dictation)) return null
  return <MicButton dictation={dictation} disabled={disabled} />
}
