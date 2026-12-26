import type { KeyboardEvent } from 'react'
import { useSessionsStore } from '../../sessions'
import type { ComposerState } from './useComposer'

interface PromptFieldProps {
  composer: ComposerState
  placeholder: string
}

/** The prompt. Its height follows the text, up to eight lines. */
export function PromptField({ composer, placeholder }: PromptFieldProps) {
  const enterSends =
    useSessionsStore((state) => state.settings.sendShortcut) === 'enter'
  const { text, setText, textareaRef, tray, busy, dictation, fold, send } = composer

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') {
      // Claimed only when the card can fold; otherwise it is left to others.
      if (!fold.foldFromPrompt()) return
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (event.key !== 'Enter' || event.shiftKey) return
    const modified = event.ctrlKey || event.metaKey
    if (modified || (enterSends && !event.altKey)) {
      event.preventDefault()
      send()
    }
  }

  return (
    <textarea
      ref={textareaRef}
      className="composer-input"
      value={text}
      rows={1}
      spellCheck={false}
      placeholder={placeholder}
      onChange={(event) => setText(event.currentTarget.value)}
      onKeyDown={onKeyDown}
      onPaste={tray.onPaste}
      disabled={busy}
      readOnly={dictation.readOnly}
      aria-label="Prompt"
      aria-keyshortcuts={`${enterSends ? 'Enter ' : ''}Control+Enter Meta+Enter`}
    />
  )
}
