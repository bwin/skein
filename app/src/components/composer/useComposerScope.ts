import { useLayoutEffect, useState } from 'react'
import { moveTray } from '../../attachment-tray'
import { moveText } from '../../sessions/composer-text'

/**
 * The key under which the prompt text and the files are kept. It follows
 * `sessionId`: when a draft becomes a session, the same composer goes on with
 * the new id. The text and the tray move along, in storage too, so nothing of a
 * sent prompt comes back in the next draft.
 *
 * The change shows only after the move, so no render finds an empty tray. It
 * may come before or after the send resolves.
 */
export function useComposerScope(sessionId: string): string {
  const [scope, setScope] = useState(sessionId)
  useLayoutEffect(() => {
    if (scope === sessionId) return
    moveTray(scope, sessionId)
    moveText(scope, sessionId)
    setScope(sessionId)
  }, [scope, sessionId])
  return scope
}
