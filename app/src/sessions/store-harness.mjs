// Runs the real session store in a plain `node --test` file: a recording
// localStorage, a routed `fetch` and an EventSource the test pushes frames
// into. Nothing leaves the process. Every call loads a fresh module graph.
import { URL } from 'node:url'
import { loadTs } from '../../tests/helpers/load-ts.mjs'
import { endPageTimers } from '../../tests/helpers/page-timers.mjs'

const src = (name) => new URL(`../${name}`, import.meta.url)

/** A Web-Storage-shaped object that writes every call into `log`. */
function recordingStorage(stored, log) {
  const map = new Map(Object.entries(stored))
  return {
    get length() {
      return map.size
    },
    key(index) {
      const key = [...map.keys()][index] ?? null
      log.push(`key ${key}`)
      return key
    },
    getItem(key) {
      log.push(`get ${key}`)
      return map.get(key) ?? null
    },
    setItem(key, value) {
      log.push(`set ${key}`)
      map.set(key, String(value))
    },
    removeItem(key) {
      log.push(`remove ${key}`)
      map.delete(key)
    },
    dump: () => Object.fromEntries(map),
  }
}

const JSON_TYPE = 'application/json'

/** A response; a JSON body is serialised, any other type answers `body` as it is. */
const answerWith = (status, body, type = JSON_TYPE) => ({
  ok: status < 400,
  status,
  headers: { get: () => type },
  text: async () => (type === JSON_TYPE ? JSON.stringify(body) : String(body)),
})

/**
 * An answer for `routes`: a status plus a JSON body. With a `type`, the body
 * is sent as that content type, unchanged: `reply('<html>', 200, 'text/html')`.
 */
export const reply = (body, status = 200, type = JSON_TYPE) => ({ status, body, type })

/** Tests whose globals are put back at the end, however many stores they load. */
const restoring = new WeakSet()

/** Let every settled promise run its continuations. */
export async function settle() {
  for (let turn = 0; turn < 8; turn += 1) {
    await new Promise((resolve) => globalThis.setImmediate(resolve))
  }
}

/**
 * Load the store. `routes` maps `GET /path` to an answer, a list of answers
 * (one per call, the last repeats) or a function of the request body and its
 * abort signal; a
 * request without a route answers 500. `search` is the page's query string,
 * `page: false` leaves `window` out, as in a plain Node import.
 * `keepHandlers: true` keeps the page's event handlers, for `fire(type)`.
 */
export async function startStore(
  t,
  { stored = {}, routes = {}, search = '', page = true, files = [], keepHandlers = false } = {},
) {
  const storageLog = []
  const requests = []
  const listeners = []
  const handlers = []
  const sources = []
  const localStorage = recordingStorage(stored, storageLog)

  class FakeEventSource {
    static OPEN = 1
    constructor(url) {
      this.url = url
      this.readyState = 0
      this.closed = false
      sources.push(this)
    }
    close() {
      this.closed = true
    }
  }

  async function fakeFetch(url, init = {}) {
    const name = `${init.method ?? 'GET'} ${url}`
    const body = init.body === undefined ? undefined : JSON.parse(init.body)
    requests.push(body === undefined ? { name } : { name, body })
    let answer = routes[name]
    if (Array.isArray(answer)) answer = answer.length > 1 ? answer.shift() : answer[0]
    if (typeof answer === 'function') answer = await answer(body, init.signal)
    if (answer === undefined) return answerWith(500, { error: `no route for ${name}` })
    return answerWith(answer.status, answer.body, answer.type)
  }

  const names = ['window', 'fetch', 'EventSource']
  const previous = names.map((name) => [
    name,
    Object.getOwnPropertyDescriptor(globalThis, name),
  ])
  const define = (name, value) =>
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  if (page) {
    define('window', {
      localStorage,
      location: { search },
      addEventListener: (type, handler) => {
        listeners.push(type)
        if (keepHandlers) handlers.push({ type, handler })
      },
    })
  }
  define('fetch', fakeFetch)
  define('EventSource', FakeEventSource)
  if (!restoring.has(t)) t.after(() => {
    endPageTimers()
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else delete globalThis[name]
    }
  })
  restoring.add(t)

  const [sessions, ...extra] = await loadTs([src('sessions.ts'), ...files.map(src)])
  const store = sessions.useSessionsStore
  return {
    sessions,
    extra,
    store,
    state: () => store.getState(),
    routes,
    requests,
    /** Requests so far as `METHOD /path`; the list is emptied. */
    sent: () => requests.splice(0).map((request) => request.name),
    storageLog,
    stored: localStorage.dump,
    listeners,
    sources,
    /** With `keepHandlers`: the page gets the event `type`, as from the browser. */
    fire(type) {
      for (const kept of handlers) if (kept.type === type) kept.handler({ type })
    },
    /** Connect and push one server frame through the open stream. */
    push(message) {
      if (sources.length === 0) store.getState().connect()
      sources.at(-1).readyState = 1
      sources.at(-1).onmessage({ data: JSON.stringify(message) })
    },
  }
}

export const CWD = 'D:\\work\\repo'

export const meta = (id, extra = {}) => ({
  id,
  title: `Session ${id}`,
  cwd: CWD,
  project: 'repo',
  slug: 'repo',
  createdAt: 1,
  updatedAt: 1,
  costUsd: null,
  agents: 0,
  model: null,
  permissionMode: null,
  isCurrent: true,
  status: 'idle',
  ...extra,
})

export const state = (id, status, extra = {}) => ({
  sessionId: id,
  status,
  processStatus: 'idle',
  revision: 1,
  updatedAt: 1,
  cwd: CWD,
  permissionMode: null,
  model: null,
  startedAt: 1,
  exitCode: null,
  eventCount: 0,
  stopping: false,
  requesting: false,
  perTaskStop: true,
  stderr: [],
  ...extra,
})

export const loaded = (events = []) => ({
  events,
  loaded: true,
  loading: false,
  error: null,
  truncated: false,
  dropped: 0,
  version: 1,
})

export const row = (id, extra = {}) => ({
  id,
  text: `prompt ${id}`,
  createdAt: 1,
  state: 'queued',
  ...extra,
})

/** The server's inspection of a project `.mcp.json` with one server. */
export const inspection = (hash = 'h1', names = ['files']) => ({
  cwd: CWD,
  projectKey: 'key',
  filePath: `${CWD}\\.mcp.json`,
  hash,
  servers: names.map((name) => ({ name, type: 'stdio', command: 'node', hasSecret: false, risk: '' })),
  error: null,
})

export const NO_SERVERS = { ...inspection(null, []) }

export const CONSENT = `GET /api/sessions/mcp-consent?cwd=${encodeURIComponent(CWD)}`
export const SEND = (id) => `POST /api/sessions/${id}/send`

/**
 * The store patch for session `s1` in the rail with its transcript loaded and,
 * with a `status`, a process in that state; `process` adds to that state.
 */
export const onlySession = (status, process = {}) => ({
  sessions: [meta('s1')],
  ...(status ? { states: { s1: state('s1', status, process) } } : {}),
  loaded: { s1: loaded() },
})

/** The result frame that ends a turn of `s1`. */
export const RESULT = { kind: 'event', sessionId: 's1', t: 0, event: { type: 'result', is_error: false } }

/** The queue of `s1` as `id:state`, a paused row as `id:paused`. */
export const queueOf = (page) =>
  page.state().queues.s1.map((item) => `${item.id}:${item.paused ? 'paused' : item.state}`)

/** Texts posted to `s1` since the last call; the request list is emptied. */
export const sentTexts = (page) =>
  page.requests.splice(0).filter(({ name }) => name === SEND('s1')).map(({ body }) => body.text)

/**
 * `s1` with a process in `status` and this queue; every send starts a turn and
 * is answered with a newer state. `timers` are mocked before the scene is set,
 * `routes` and `seed` add to it. `pushState(status)` pushes a state frame,
 * newer than every frame and answer so far unless a `revision` is given.
 * `turnEnds()` pushes a newer `active` state and the result;
 * `resultThenState()` the same in the server's order.
 */
export async function liveQueue(t, queue, { status, process, routes = {}, seed = {}, timers } = {}) {
  let revision = 10
  const page = await startStore(t, {
    routes: {
      [SEND('s1')]: () => reply({ state: state('s1', 'working', { revision: (revision += 2) }) }),
      'GET /api/sessions': reply({ sessions: [meta('s1')] }),
      ...routes,
    },
  })
  if (timers) t.mock.timers.enable(timers)
  page.store.setState({ ...onlySession(status, process), queues: { s1: queue }, ...seed })
  const pushState = (status, at = (revision += 1)) =>
    page.push({ kind: 'state', state: state('s1', status, { revision: at }) })
  return Object.assign(page, {
    queue: () => queueOf(page),
    texts: () => sentTexts(page),
    pushState,
    turnEnds() {
      pushState('active')
      page.push(RESULT)
    },
    resultThenState() {
      const at = (revision += 1)
      page.push(RESULT)
      pushState('active', at)
    },
  })
}

/** The notice for `count` prompts of an ended process that wait until the user does `until`. */
export const endedNotice = (count, until = 'send or resume one') =>
  `Claude's process ended · ${count} prompt${count === 1 ? ' waits' : 's wait'} until you ${until}`

/** The queue of `s1` as `[text, state, error]`. */
export const rowsOf = (page) => page.state().queues.s1.map((item) => [item.text, item.state, item.error])

/**
 * The next send POST of `s1` is held; the ones after it are answered as usual.
 * The returned function answers it, by default as accepted.
 */
export function holdNextSend(page) {
  let answer
  const usual = page.routes[SEND('s1')]
  page.routes[SEND('s1')] = [() => new Promise((resolve) => { answer = resolve }), usual]
  return (value = usual()) => answer(value)
}

/** The state the server saw when it took the prompt: older than the frames `turnEnds()` pushed. */
export const STALE = reply({ state: state('s1', 'working', { revision: 5 }) })
