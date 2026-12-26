import { IS_MAC, MOD_LABEL } from '../../platform'
import { useSessionsStore } from '../../sessions'
import { SplitButton } from '../SplitButton'
import type { SplitButtonItem } from '../SplitButton'
import { CloseIcon, PauseIcon, SendIcon, StopIcon } from '../ui/icons'
import {
  canHold,
  holdDescription,
  sendHint,
  sendObstacle,
  stopAllDescription,
  stopAllHint,
} from './send-copy'
import type { SendState } from './send-copy'

const SHORTCUT = `${MOD_LABEL}${IS_MAC ? '' : '+'}Enter`

export interface SendSplitProps {
  state: SendState
  queued: number
  paused: number
  onSend: () => void
  /** Omit it when a prompt cannot be held here. */
  onHold?: () => void
  /** Omit it when there is nothing to stop here; its item is disabled then. */
  onStopTurn?: () => void
  /** Like `onStopTurn`. */
  onStopAll?: () => void
}

/** Send, and behind the chevron: hold the prompt, stop the turn, stop all. */
export function SendSplit({
  state,
  queued,
  paused,
  onSend,
  onHold,
  onStopTurn,
  onStopAll,
}: SendSplitProps) {
  const enterSends =
    useSessionsStore((store) => store.settings.sendShortcut) === 'enter'
  const { requesting, stopping } = state
  const obstacle = sendObstacle(state)
  const stops = 'stop turn keeps the queue'

  const hold: SplitButtonItem[] = onHold
    ? [
        {
          label: 'queue paused',
          description: holdDescription(paused),
          icon: <PauseIcon />,
          hint: 'not sent',
          disabled: !canHold(state),
          onSelect: onHold,
        },
      ]
    : []

  return (
    <SplitButton
      className="composer-send"
      label={state.status === 'exited' ? 'Resume and send' : 'Send prompt'}
      hint={obstacle ?? sendHint(state, enterSends ? 'Enter' : SHORTCUT, enterSends)}
      icon={<SendIcon />}
      menuLabel={
        onHold
          ? `Prompt options: queue paused, ${stops}, stop all drops it`
          : `Prompt options: ${stops}; stop all drops it`
      }
      mainDisabled={obstacle !== null}
      onClick={onSend}
      items={[
        ...hold,
        {
          label: 'stop turn · keep queue',
          description: 'Stop the running turn. Queued messages stay and run next.',
          icon: <StopIcon />,
          disabled: !onStopTurn || !requesting || stopping,
          onSelect: () => onStopTurn?.(),
        },
        {
          label: 'stop all · drop queue',
          description: stopAllDescription(queued, paused),
          icon: <CloseIcon />,
          hint: stopAllHint(queued, paused),
          danger: true,
          disabled: !onStopAll || (!requesting && queued === 0) || stopping,
          onSelect: () => onStopAll?.(),
        },
      ]}
    />
  )
}
