// The session list as the rail shows it.
import type { SessionMeta } from './types'

/**
 * Rail order: sessions from the current repo first, then most recently
 * updated. The command palette uses the same order when the query is empty.
 */
export function compareSessions(left: SessionMeta, right: SessionMeta): number {
  if (left.isCurrent !== right.isCurrent) return left.isCurrent ? -1 : 1
  return right.updatedAt - left.updatedAt
}

export function sortSessions(list: SessionMeta[]): SessionMeta[] {
  return list.slice().sort(compareSessions)
}

/** Every whitespace-separated term must appear somewhere in the session. */
export function matchesSessionQuery(session: SessionMeta, query: string): boolean {
  if (!query) return true
  const haystack = [
    session.title,
    session.project,
    session.cwd,
    session.slug,
    session.id,
  ]
    .join(' ')
    .toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((part) => haystack.includes(part))
}

/**
 * The rail's exact display order. Session hotkeys number this list, so the
 * sidebar and App must both use it.
 */
export function visibleSessions(list: SessionMeta[], filter: string): SessionMeta[] {
  const query = filter.trim()
  return sortSessions(list.filter((session) => matchesSessionQuery(session, query)))
}
