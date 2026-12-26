// Everything that talks to the local session API: the JSON requests and the
// one event stream of the page, with its probe and its reconnect. Nothing else
// in the store opens a connection or decides what `connection` says.
//
// Reconnecting only reads (decision 39): nothing here may import the send, the
// drain or the consent gate.
import { sessionsApi } from '../../shared/routes.mjs'
import { toRecord } from '../model/values'
import { reconcileCompaction } from './compaction'
import { patchEvents, upsertSession } from './history'
import { addMissedEvents, splitHistory } from './missed-events'
import {
  normalizeEvent,
  normalizeSession,
  normalizeSessionList,
  stringValue,
} from './normalize'
import type { LiveEvent, SessionsApi, SessionsStore } from './types'

/** The server does not answer. The one wording, on screen and as an error. */
export const SERVER_UNREACHABLE = 'skein cannot reach its local server.'

/** The other reason for `unsupported`; trying again does not change it. */
export const NO_EVENT_SOURCE = 'This browser does not support EventSource.'

/** The pause between two attempts to reach a server that is gone. */
const RETRY_DELAY_MS = 3000

/** A server that takes the connection but says nothing for this long is gone. */
const ANSWER_DEADLINE_MS = 5000

export class ApiError extends Error {
  status: number
  code: string | null
  consent: unknown
  /** A refused settings change: what the process reports now, as it was sent. */
  applied: unknown

  constructor(
    message: string,
    status: number,
    code: string | null,
    consent: unknown,
    applied: unknown = null,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.consent = consent
    this.applied = applied
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export async function fetchJson(
  url: string,
  init?: RequestInit,
): Promise<Record<string, unknown>> {
  let response: Response
  let text: string
  try {
    response = await fetch(url, { cache: 'no-store', ...init })
    text = await response.text()
  } catch (cause) {
    throw new Error(SERVER_UNREACHABLE, { cause })
  }
  let parsed: unknown
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = null
  }
  if (!response.ok) {
    const record = toRecord(parsed)
    const message =
      typeof record?.error === 'string' ? record.error : `${url}: HTTP ${response.status}`
    throw new ApiError(
      message,
      response.status,
      typeof record?.code === 'string' ? record.code : null,
      record?.consent ?? null,
      record?.applied ?? null,
    )
  }
  const record = toRecord(parsed)
  if (!record) throw new Error(`${url}: response is not JSON`)
  return record
}

export function postJson(
  url: string,
  body: unknown,
): Promise<Record<string, unknown>> {
  return fetchJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

type OnFrame = (data: string) => void

export const canStream = () => typeof EventSource !== 'undefined'

let source: EventSource | null = null
let probeInFlight = false
/** The server was given up on; only an open stream ends it. */
let offline = false
let retrying = false
let retryTimer: ReturnType<typeof setTimeout> | undefined
/** Runs while the stream is not open, at most once at a time. */
let openingTimer: ReturnType<typeof setTimeout> | undefined

async function serverAnswers(): Promise<boolean> {
  try {
    const response = await fetch(sessionsApi.list(), {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(ANSWER_DEADLINE_MS),
    })
    const type = response.headers.get('content-type') ?? ''
    return response.ok && type.includes('application/json')
  } catch {
    return false
  }
}

function stopOpeningTimer(): void {
  clearTimeout(openingTimer)
  openingTimer = undefined
}

/**
 * Give up on a stream that has not opened in time. Further errors do not move
 * the deadline, or a stream that only ever fails would keep it away.
 */
function limitOpening(api: SessionsApi, onFrame: OnFrame, es: EventSource): void {
  if (openingTimer !== undefined) return
  openingTimer = setTimeout(() => {
    openingTimer = undefined
    // Open by now, with the event that says so still to come: leave it alone.
    if (source === es && es.readyState !== EventSource.OPEN) goOffline(api, onFrame)
  }, ANSWER_DEADLINE_MS)
}

/** Close the stream, say so once, and try again after a pause. */
function goOffline(api: SessionsApi, onFrame: OnFrame): void {
  stopOpeningTimer()
  source?.close()
  source = null
  offline = true
  // `error` stays: it answers the user's last action, not the connection.
  if (api.getState().connection !== 'unsupported') {
    api.setState({ connection: 'unsupported' })
  }
  clearTimeout(retryTimer)
  if (canStream()) {
    retryTimer = setTimeout(() => void retry(api, onFrame), RETRY_DELAY_MS)
  }
}

/**
 * One attempt to come back, by the timer or the button. `connection` stays as
 * it is until the stream is open, so the screen does not flicker.
 */
async function retry(api: SessionsApi, onFrame: OnFrame): Promise<void> {
  if (source || retrying) return
  clearTimeout(retryTimer)
  retrying = true
  const answers = await serverAnswers()
  retrying = false
  if (answers) openStream(api, onFrame)
  else goOffline(api, onFrame)
}

/** After a stream error: is the API there, or has the server gone? */
async function probe(api: SessionsApi, onFrame: OnFrame, es: EventSource) {
  if (probeInFlight) return
  probeInFlight = true
  const answers = await serverAnswers()
  probeInFlight = false
  if (source !== es) return
  // A closed stream does not come back by itself; any other one is reopened by
  // the browser.
  if (!answers || es.readyState === EventSource.CLOSED) goOffline(api, onFrame)
  else if (!offline) {
    api.setState({
      connection: es.readyState === EventSource.OPEN ? 'open' : 'connecting',
      error: null,
    })
  }
}

function openStream(api: SessionsApi, onFrame: OnFrame): void {
  const es = new EventSource(sessionsApi.events())
  source = es
  limitOpening(api, onFrame, es)
  es.onopen = () => {
    if (source !== es) return
    stopOpeningTimer()
    offline = false
    api.setState({ connection: 'open', error: null })
    void refreshIndex(api, onFrame)
    noteBreak(api)
  }
  es.onmessage = (message) => {
    if (source !== es) return
    onFrame(message.data)
  }
  es.onerror = () => {
    if (source !== es) return
    // The browser opens it again by itself; that has the same time to succeed.
    if (es.readyState !== EventSource.OPEN) limitOpening(api, onFrame, es)
    void probe(api, onFrame, es)
  }
}

/**
 * Open the stream once; `onFrame` gets the raw data of every frame. While the
 * server is unreachable this is "try again now".
 */
function connect(api: SessionsApi, onFrame: OnFrame): void {
  if (!canStream()) {
    api.setState({ connection: 'unsupported', error: NO_EVENT_SOURCE })
    return
  }
  if (source) return
  if (offline) {
    void retry(api, onFrame)
    return
  }
  api.setState({ connection: 'connecting', error: null })
  openStream(api, onFrame)
}

async function refreshIndex(api: SessionsApi, onFrame: OnFrame): Promise<void> {
  try {
    const data = await fetchJson(sessionsApi.list())
    const sessions = normalizeSessionList(data.sessions)
    const defaultCwd = stringValue(data.defaultCwd)
    api.setState((state) => ({
      sessions,
      defaultCwd: defaultCwd || state.defaultCwd,
      lastCwd: state.lastCwd || defaultCwd,
      error: null,
    }))
  } catch (error) {
    // Any other failure is quiet: the stream notices a server that is gone.
    if (errorMessage(error).includes('HTTP 404')) goOffline(api, onFrame)
  }
}

// ---- what the stream did not deliver ----

/**
 * Sessions whose frames may be missing, with what their transcript had when
 * the stream came back. An entry stays until the session was read again.
 */
const breaks = new Map<string, { held: LiveEvent[] }>()
let watching = false

/** The stream is open (again): everything loaded before it may have a gap. */
function noteBreak(api: SessionsApi): void {
  const { loaded, selectedId } = api.getState()
  for (const [id, session] of Object.entries(loaded)) {
    if (session.loaded && !breaks.has(id)) breaks.set(id, { held: session.events })
  }
  // The other sessions are read again when they are shown.
  if (!watching) {
    watching = true
    api.subscribe((state, previous) => {
      const id = state.selectedId
      if (id && id !== previous.selectedId) void readMissed(api, id)
    })
  }
  if (!selectedId) return
  const shown = loaded[selectedId]
  if (shown?.error && !shown.loaded && !shown.loading) {
    void api.getState().selectSession(selectedId)
  } else {
    void readMissed(api, selectedId)
  }
}

/** Read the session again and add what is new. It moves no row that is there. */
async function readMissed(api: SessionsApi, id: string): Promise<void> {
  const noted = breaks.get(id)
  if (!noted) return
  // A new object per read: the answer of an older read is not used.
  const gap = { ...noted }
  breaks.set(id, gap)
  try {
    const data = await fetchJson(sessionsApi.session(id))
    if (breaks.get(id) !== gap) return
    breaks.delete(id)
    const events = Array.isArray(data.events)
      ? data.events.map(normalizeEvent).filter((entry) => entry !== null)
      : []
    const startedAt = api.getState().states[id]?.startedAt ?? null
    const history = splitHistory(events, data.importedCount, startedAt)
    const meta = normalizeSession(data.session)
    if (meta) {
      api.setState((state) => ({ sessions: upsertSession(state.sessions, meta) }))
    }
    patchEvents(api, id, (current) => addMissedEvents(current, gap.held, history))
    reconcileCompaction(api, id)
  } catch (error) {
    // Without an answer the next open stream tries again.
    if (breaks.get(id) === gap && error instanceof ApiError) {
      api.setState({ error: error.message })
    }
  }
}

export function connectionActions(
  api: SessionsApi,
  onFrame: OnFrame,
): Pick<SessionsStore, 'connect' | 'refreshIndex'> {
  return {
    connect: () => connect(api, onFrame),
    refreshIndex: () => refreshIndex(api, onFrame),
  }
}
