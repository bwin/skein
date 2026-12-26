import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import { countQueue } from '../../queue-order'
import { useAttachmentTray } from '../../useAttachmentTray'
import { useDictation } from '../../useDictation'
import { handOver } from './hand-over'
import type { Deliver } from './hand-over'
import type { SendState } from './send-copy'
import { canHold, sendObstacle } from './send-copy'
import type { ComposerSettings } from './ActionRow'
import type { ComposerProps } from './types'
import { useCardFold } from './useCardFold'
import { useCardHeight } from './useCardHeight'
import { useComposerScope } from './useComposerScope'
import { useComposerText } from './useComposerText'
import { useContextRing } from './useContextRing'
import { usePromptCaret } from './usePromptCaret'
import { useTakeBack } from './useTakeBack'

/**
 * The settings group while a prompt is on its way to a session without a
 * process: that prompt already carries the choices, so a new one would be lost.
 */
function groupSettings(
  { settings, queue }: ComposerProps,
  sending: boolean,
): ComposerSettings | undefined {
  if (!settings || settings.view.busy || settings.view.blocked.bypass) return settings
  const starting = sending || queue?.some((item) => item.state === 'sending')
  return starting
    ? { ...settings, view: { ...settings.view, busy: 'The session is starting.' } }
    : settings
}

/** The state of one composer; `Composer` only lays it out. */
export function useComposer(props: ComposerProps) {
  const { status, stopping, requesting, queue, queueCount } = props
  const scope = useComposerScope(props.sessionId)
  const prompt = useComposerText(scope)
  const { text, setText, writeText, isBlank } = prompt
  const [sending, setSending] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  // The caller's ref may come and go (the draft has one, a session has none);
  // everything in here keeps working on the same one.
  useImperativeHandle(
    props.textareaRef,
    () => textareaRef.current as HTMLTextAreaElement,
    [],
  )
  const cardRef = useRef<HTMLElement | null>(null)
  const compactLayerRef = useRef<HTMLDivElement>(null)
  const fullLayerRef = useRef<HTMLDivElement>(null)
  const tray = useAttachmentTray(scope)
  const busy = status === 'starting' || stopping
  const dictation = useDictation({
    text,
    setText,
    textareaRef,
    disabled: busy || sending,
  })

  const fold = useCardFold({
    defaultExpanded: props.defaultExpanded ?? false,
    canFold:
      status !== 'starting' && !sending && !dictation.busy && !tray.blocked,
    cardRef,
    compactLayerRef,
    fullLayerRef,
    textareaRef,
  })
  const { expanded, expand } = fold
  const { height, animating } = useCardHeight({
    expanded,
    contentKey: [
      text,
      tray.attachments.length,
      tray.attachmentError,
      dictation.busy,
      props.error,
      props.settings?.view.error,
      props.settings?.view.value.permissionMode,
    ].join('\n'),
    cardRef,
    fullLayerRef,
    textareaRef,
  })

  const caret = usePromptCaret({ textareaRef, text, expanded, busy })
  const replaceText = (value: string) => {
    if (value !== text) caret.toEnd()
    writeText(value)
    expand(true)
  }

  const { dragging, rootRef } = tray
  useEffect(() => {
    if (dragging) expand(false)
  }, [dragging, expand])

  const attachCard = useCallback(
    (node: HTMLElement | null) => {
      cardRef.current = node
      rootRef(node)
    },
    [rootRef],
  )

  const sendState: SendState = {
    status,
    stopping,
    requesting,
    sending,
    uploading: tray.uploading,
    uploadFailed: tray.blocked,
    dictating: dictation.busy,
    hasContent: text.trim() !== '' || tray.attachments.length > 0,
    blockedBy: props.sendBlocked
      ? (props.sendBlockedTitle ?? 'Finish the draft before sending')
      : null,
  }

  const ring = useContextRing({
    shown: props.context !== undefined,
    expanded,
    promptDisabled: busy,
    compactLayerRef,
    fullLayerRef,
  })

  const give = (accept: Deliver) =>
    handOver(
      {
        text,
        removeSent: (sent) => caret.shiftBack(prompt.removeSent(sent, prompt.id)),
        tray,
        setSending,
      },
      accept,
    )
  const deliver = async (accept: Deliver) => {
    if (await give(accept)) caret.afterSend()
  }
  const { onSend, onQueuePaused } = props
  const edit = useTakeBack({ props, sendState, tray, give, isBlank, replaceText })

  return {
    text,
    setText,
    replaceText,
    textareaRef,
    attachCard,
    compactLayerRef,
    fullLayerRef,
    tray,
    dictation,
    busy,
    fold,
    height,
    animating,
    ring,
    sendState,
    settings: groupSettings(props, sending),
    ...edit,
    counts: queue
      ? countQueue(queue)
      : { total: queueCount, runnable: queueCount, paused: 0 },
    send: () => {
      if (sendObstacle(sendState) === null) void deliver(onSend)
    },
    hold: onQueuePaused
      ? () => {
          if (canHold(sendState)) void deliver(onQueuePaused)
        }
      : undefined,
  }
}

export type ComposerState = ReturnType<typeof useComposer>
