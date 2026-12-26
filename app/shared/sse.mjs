// Message kinds on the global session event stream (`GET /api/sessions/events`).
// Each frame is `data: <JSON>` with a `kind` from this list.

export const SSE_KINDS = /** @type {const} */ ({
  /** First frame of a connection: every known state plus the default cwd. */
  hello: 'hello',
  /** The disk index changed: the full session list. */
  index: 'index',
  /** One session's process state changed. */
  state: 'state',
  /** One live event for one session. */
  event: 'event',
})

/** @typedef {typeof SSE_KINDS[keyof typeof SSE_KINDS]} SseKind */
