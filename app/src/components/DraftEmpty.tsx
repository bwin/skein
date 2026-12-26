import { SessionOfflineState } from './shell/AppStates'
import { DRAFT_EMPTY } from './shell/empty-content'
import type { SessionIntro } from './shell/shown-session'
import { EmptyState } from './ui/EmptyState'

/**
 * What stands where the transcript will be: the working directory and the empty
 * state. The header and the composer around it are the session's own. While the
 * server cannot be reached, its message covers for the empty state, which stays
 * mounted and is only hidden.
 */
export function DraftEmpty({ cwd, cwdRef, onCwdChange, offline }: SessionIntro) {
  return (
    <>
      <div className="draft-cwd-bar">
        <label className="draft-cwd-field">
          <span className="new-label">working directory</span>
          <input
            ref={cwdRef}
            type="text"
            value={cwd}
            spellCheck={false}
            placeholder="C:\path\to\project"
            aria-label="Working directory"
            onChange={(event) => onCwdChange?.(event.currentTarget.value)}
          />
        </label>
        <span className="draft-cwd-note">
          {cwd.trim() ? 'claude starts here' : 'required before sending'}
        </span>
      </div>

      <main
        className={`transcript-scroll draft-transcript-scroll${
          offline ? ' is-offline' : ''
        }`}
        aria-label="Draft session"
      >
        {offline ? <SessionOfflineState {...offline} /> : null}
        <EmptyState {...DRAFT_EMPTY} />
      </main>
    </>
  )
}
