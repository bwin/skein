// What a session is called in the list. One definition, used by the server for
// a live session and for one on disk, and by the app for a session it has just
// created, so the three cannot differ.

/** The title of a session that has no prompt yet. */
export const NEW_SESSION_TITLE = 'New session'
/** The title when nothing at all says what the session is. */
export const UNTITLED_SESSION_TITLE = 'Untitled session'

export const MAX_TITLE = 260
/** The first file name keeps room for the ` + N more` that follows it. */
const MAX_FIRST_NAME = 120

/**
 * @param {string} text
 * @returns {string} One line, trimmed, capped at `MAX_TITLE`.
 */
export function cleanTitle(text) {
  const compact = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (!compact) return ''
  return compact.length > MAX_TITLE ? `${compact.slice(0, MAX_TITLE - 1)}…` : compact
}

/**
 * The title of a first prompt that has files and no text: the first file's
 * name, and how many more there are. Names come from users: they may hold
 * newlines or brackets, be very long or repeat.
 * @param {readonly string[]} names In the order the files were sent.
 * @returns {string} Empty when there is no name.
 */
export function attachmentTitle(names) {
  const first = names.map(cleanTitle).find(Boolean)
  if (!first) return ''
  const shown = first.length > MAX_FIRST_NAME ? `${first.slice(0, MAX_FIRST_NAME - 1)}…` : first
  return names.length > 1 ? `${shown} + ${names.length - 1} more` : shown
}
