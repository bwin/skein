import { useLayoutEffect, useRef } from 'react'
import { SessionLoader } from '../SessionLoader'
import { OFFLINE_LABEL } from './connection-label'
import { focusComposerPrompt } from './focus-composer'
import type { OfflineNotice } from './useOfflineNotice'

/** The empty main pane: no session is selected and no draft is open. */
export function SessionHomeState() {
  return (
    <div className="session-home">
      <div className="session-home-mark">skein</div>
      <div className="session-home-title">
        select a session or start a new one
      </div>
      <div className="session-home-note">
        Existing Claude Code sessions are read from <code>~/.claude/projects</code>.
        Opening one only reads it; its process starts with your first message.
      </div>
      <div className="session-home-steps">
        <span>01 · pick a session in the rail</span>
        <span>02 · read the transcript from disk</span>
        <span>03 · continue in the composer</span>
      </div>
    </div>
  )
}

export interface SessionOpeningStateProps {
  label: string
  note?: string
}

/** A session is selected but its transcript has not been requested yet. */
export function SessionOpeningState({ label, note }: SessionOpeningStateProps) {
  return (
    <div className="app-state">
      <SessionLoader label={label} note={note} />
    </div>
  )
}

/**
 * The server cannot be reached: what is wrong and, where it helps, a button to
 * try again. The offline screen and a draft show the same block.
 */
export function SessionOfflineState({ note, onRetry }: OfflineNotice) {
  const retryRef = useRef<HTMLButtonElement>(null)
  // The button takes the focus with it when the message goes away. The prompt
  // gets it, if there is one; a focus that is elsewhere stays there.
  useLayoutEffect(() => {
    const button = retryRef.current
    if (!button) return
    return () => {
      if (document.activeElement !== button) return
      // After the commit: the composer hears no focus event during it.
      queueMicrotask(() => {
        if (document.activeElement === document.body) focusComposerPrompt()
      })
    }
  }, [])

  return (
    <div className="app-state">
      <div className="state-title is-error">{OFFLINE_LABEL}</div>
      <div className="state-note" role="alert">
        {note}
      </div>
      {onRetry ? (
        <button ref={retryRef} type="button" className="btn" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  )
}
