import { useCallback, useLayoutEffect, useRef } from 'react'
import { readComposerDraft } from '../../sessions'
import {
  openText,
  scopeOfText,
  setText as storeText,
  textOf,
  useComposerTexts,
} from '../../sessions/composer-text'
import { textAfterSend } from './text-after-send'

/**
 * The prompt text of one scope (see `useComposerScope`). It is kept and stored
 * by `sessions/composer-text.ts`, also while another session is shown.
 */
export function useComposerText(scope: string) {
  const entry = useComposerTexts((state) => state.texts[scope])
  const text = entry?.text ?? readComposerDraft(scope)
  const scopeRef = useRef(scope)
  scopeRef.current = scope
  useLayoutEffect(() => {
    openText(scope)
  }, [scope])

  const setText = useCallback(
    (next: string) => storeText(scopeRef.current, next),
    [],
  )

  /** Replace the text and store it at once. */
  const writeText = useCallback(
    (next: string) => storeText(scopeRef.current, next, true),
    [],
  )

  /**
   * Remove what was sent from the prompt with this id; a sent draft must not
   * come back. Returns how many characters went from the start of the text.
   */
  const removeSent = useCallback((sent: string, id: number): number => {
    const current = scopeOfText(id)
    if (current === null) return 0
    const before = textOf(current)?.text ?? ''
    const rest = textAfterSend(before, sent)
    storeText(current, rest, true)
    return before.length - rest.length
  }, [])

  /** Asked after an answer, when the last render may be older than the text. */
  const isBlank = useCallback(
    () => !textOf(scopeRef.current)?.text.trim(),
    [],
  )

  return { id: entry?.id ?? 0, text, setText, writeText, removeSent, isBlank }
}
