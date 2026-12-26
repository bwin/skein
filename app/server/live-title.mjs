// The title of a session that has a record here, before the session list on
// disk knows it. The same cleaning and the same file-name title as the list
// uses (shared/session-title.mjs).
import { NEW_SESSION_TITLE, cleanTitle } from '../shared/session-title.mjs'
import { allTextOf } from './content-text.mjs'

/**
 * True while nothing has been asked of the session: no prompt here and none on
 * disk. Only then may a files-only prompt name it.
 */
export function hasNoPrompt(record) {
  return (
    Boolean(record) &&
    !record.hasDisk &&
    !record.firstPrompt &&
    !record.fileTitle &&
    !record.live.state.events.some((entry) => entry.event?.skein_local === true)
  )
}

/** `meta.title` unless it is still the placeholder; then the first prompt names it. */
export function liveTitle(record, meta) {
  if (meta.title && meta.title !== NEW_SESSION_TITLE) return meta.title
  const local = record.live.state.events
    .map((entry) => entry.event)
    .find((event) => event?.skein_local === true)
  const prompt = local?.type === 'user' ? allTextOf(local.message?.content) : ''
  return cleanTitle(prompt) || record.fileTitle || meta.title
}
