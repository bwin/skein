// Loopback API routes. The server matches the prefix-stripped path through the
// segment names; the renderer builds full URLs through `sessionsApi` and
// `modelsApi`. Ids are encoded here, so callers pass raw values.

export const SESSIONS_API = '/api/sessions'
export const MODELS_API = '/api/models'

/** Path segments under `/api/sessions`, as the server matches them. */
export const SESSION_SEGMENTS = /** @type {const} */ ({
  events: 'events',
  attachments: 'attachments',
  /** Below `attachments`. No attachment id looks like this. */
  lookup: 'lookup',
  /** Below one attachment. */
  image: 'image',
  mcpConsent: 'mcp-consent',
  tasks: 'tasks',
  settings: 'settings',
  send: 'send',
  interrupt: 'interrupt',
  stop: 'stop',
})

const S = SESSION_SEGMENTS
/** @param {string} value */
const enc = (value) => encodeURIComponent(value)

export const sessionsApi = {
  /** `GET` lists sessions, `POST` creates one. */
  list: () => SESSIONS_API,
  events: () => `${SESSIONS_API}/${S.events}`,
  attachments: () => `${SESSIONS_API}/${S.attachments}`,
  /** @param {string} id */
  attachment: (id) => `${SESSIONS_API}/${S.attachments}/${enc(id)}`,
  /** `POST { ids }` answers what is known about them; unknown ids are left out. */
  attachmentLookup: () => `${SESSIONS_API}/${S.attachments}/${S.lookup}`,
  /**
   * `GET` the bytes of a raster image, for an `<img>` in the app's own page.
   * @param {string} id
   */
  attachmentImage: (id) => `${SESSIONS_API}/${S.attachments}/${enc(id)}/${S.image}`,
  /** @param {string} cwd */
  mcpConsent: (cwd) => `${SESSIONS_API}/${S.mcpConsent}?cwd=${enc(cwd)}`,
  /** @param {string} id */
  session: (id) => `${SESSIONS_API}/${enc(id)}`,
  /** @param {string} id */
  settings: (id) => `${SESSIONS_API}/${enc(id)}/${S.settings}`,
  /** @param {string} id */
  send: (id) => `${SESSIONS_API}/${enc(id)}/${S.send}`,
  /** @param {string} id */
  interrupt: (id) => `${SESSIONS_API}/${enc(id)}/${S.interrupt}`,
  /** @param {string} id */
  stop: (id) => `${SESSIONS_API}/${enc(id)}/${S.stop}`,
  /**
   * @param {string} id
   * @param {string} taskId
   */
  taskStop: (id, taskId) =>
    `${SESSIONS_API}/${enc(id)}/${S.tasks}/${enc(taskId)}/${S.stop}`,
}

export const modelsApi = {
  /** @param {{ refresh?: boolean }} [options] */
  catalog: (options = {}) =>
    options.refresh ? `${MODELS_API}?refresh=1` : MODELS_API,
}
