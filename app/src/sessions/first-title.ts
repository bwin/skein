// The name a first prompt of files gives its session, kept as soon as the send
// is answered: the rail and the header show it at once, not after the next
// index frame. The server decides it (shared/session-title.mjs) and says it in
// the answer, so the page never makes up a second one.
import { NEW_SESSION_TITLE, cleanTitle } from '../../shared/session-title.mjs'
import type { SessionsApi } from './types'

/** Take the title from a send's answer; only a session still unnamed takes it. */
export function adoptTitle(
  api: SessionsApi,
  id: string,
  answer: Record<string, unknown>,
): void {
  const title = typeof answer.title === 'string' ? cleanTitle(answer.title) : ''
  if (!title) return
  api.setState((store) => ({
    sessions: store.sessions.map((session) =>
      session.id === id && (!session.title || session.title === NEW_SESSION_TITLE)
        ? { ...session, title }
        : session,
    ),
  }))
}
