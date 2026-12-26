// HTTP/SSE transport for the multi-session registry.
//
// One global SSE stream on the app origin. Command endpoints are under
// /api/sessions. The same transport is mounted by the Vite dev-server plugin
// and by the standalone server used by Electron and `npm run serve`. Nothing
// here knows about Vite or Electron; the attachment routes live in
// attachments-http.mjs.
import { LiveError } from './live-error.mjs'
import { normalizeTaskId } from './live-input.mjs'
import { AttachmentStore } from './attachments.mjs'
import { handleAttachments, sendMessage } from './attachments-http.mjs'
import { assertLocalRequest } from './local-guard.mjs'
import { normalizeApiPath, readJson, sendJson } from './http-json.mjs'
import { inspectMcpConsent } from './mcp-consent.mjs'
import { checkStartSettings } from './session-settings.mjs'
import { SESSIONS_API, SESSION_SEGMENTS as SEG } from '../shared/routes.mjs'
import { SSE_KINDS } from '../shared/sse.mjs'

export { assertLocalRequest }

const KEEP_ALIVE_MS = 15000
const ID_RE = /^[A-Za-z0-9_-]{1,100}$/

/** The optional `code` and `consent` a LiveError carries, for the JSON body. */
function errorDetail(error) {
  const { code, consent, extra } = /** @type {{ code?: string, consent?: unknown, extra?: object }} */ (error)
  return {
    ...(typeof code === 'string' && code ? { code } : {}),
    ...(consent ? { consent } : {}),
    ...(extra ? extra : {}),
  }
}

function sseWrite(res, payload) {
  if (res.writableEnded || res.destroyed) return false
  res.write(`data: ${JSON.stringify(payload)}\n\n`)
  return true
}

/**
 * Wire a registry to HTTP.
 *
 * Returns `{ handler, close }`. `handler(req, res)` accepts either the full
 * `/api/sessions...` URL (standalone) or the prefix-stripped URL that
 * `middlewares.use(prefix)` produces (Vite). `close()` ends every SSE client,
 * clears the keep-alive timer, disposes the registry (killing children) and
 * closes the attachment store. Uploaded files stay.
 */
export function createSessionsHttp(registry, options = {}) {
  const clients = new Set()
  const attachments = options.attachments ?? new AttachmentStore()
  registry.useAttachments(attachments)

  const broadcast = (payload) => {
    for (const client of clients) {
      if (!sseWrite(client, payload)) clients.delete(client)
    }
  }

  const onEvent = (entry) => {
    broadcast({
      kind: SSE_KINDS.event,
      sessionId: entry.sessionId,
      t: entry.t,
      event: entry.event,
    })
  }
  const onState = (state) => {
    broadcast({ kind: SSE_KINDS.state, sessionId: state.sessionId, state })
  }
  const onIndex = () => {
    void registry
      .list()
      .then((data) => {
        broadcast({
          kind: SSE_KINDS.index,
          sessions: data.sessions,
          defaultCwd: data.defaultCwd,
        })
      })
      .catch((error) => console.error('[sessions] list failed', error))
  }

  registry.on('event', onEvent)
  registry.on('state', onState)
  registry.on('index', onIndex)

  const keepAlive = setInterval(() => {
    for (const client of clients) {
      if (client.writableEnded || client.destroyed) {
        clients.delete(client)
        continue
      }
      client.write(': keep-alive\n\n')
    }
  }, KEEP_ALIVE_MS)
  keepAlive.unref?.()

  let closed = false

  function close() {
    if (closed) return
    closed = true
    clearInterval(keepAlive)
    for (const client of clients) {
      try {
        client.end()
      } catch {
        // ignore
      }
    }
    clients.clear()
    registry.removeListener('event', onEvent)
    registry.removeListener('state', onState)
    registry.removeListener('index', onIndex)
    registry.dispose()
    attachments.close()
  }

  async function handler(req, res) {
    const pathname = normalizeApiPath(req.url, SESSIONS_API)
    const method = (req.method ?? 'GET').toUpperCase()

    try {
      assertLocalRequest(req)

      // A replaced Vite transport must never serve from its closed registry or
      // attachment store. The plugin passes stale layers on to the next mount;
      // this is the last-resort clear refusal for other callers.
      if (closed) {
        sendJson(res, 503, {
          error: 'The sessions transport has been closed. Reload the app.',
        })
        return
      }

      if (pathname === `/${SEG.events}`) {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Use GET for /events.' })
          return
        }

        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'same-origin',
        })
        res.flushHeaders?.()
        res.write(': skein sessions\n\n')
        clients.add(res)
        sseWrite(res, {
          kind: SSE_KINDS.hello,
          sessions: registry.states(),
          defaultCwd: registry.defaultCwd,
        })

        const remove = () => clients.delete(res)
        req.on('close', remove)
        req.on('aborted', remove)
        res.on('close', remove)
        return
      }

      if (await handleAttachments(attachments, req, res, pathname, method)) return

      if (pathname === '/') {
        if (method === 'GET') {
          const data = await registry.list()
          sendJson(res, 200, data)
          return
        }
        if (method === 'POST') {
          const body = await readJson(req)
          const created = await registry.create({
            cwd: body.cwd,
            permissionMode: body.permissionMode,
            model: body.model,
            effort: body.effort,
            mcpConsent: body.mcpConsent ?? null,
          })
          sendJson(res, 200, created)
          return
        }
        sendJson(res, 405, { error: 'Use GET or POST for /api/sessions.' })
        return
      }

      // Project MCP inspection. Read-only; never executes a server. Deliberately
      // before the generic /:id route so "mcp-consent" is not a session id.
      if (pathname === `/${SEG.mcpConsent}`) {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Use GET for /mcp-consent.' })
          return
        }
        let cwd = ''
        try {
          cwd = new URL(req.url ?? '/', 'http://skein.local').searchParams.get('cwd') ?? ''
        } catch {
          cwd = ''
        }
        if (!cwd) {
          sendJson(res, 400, { error: 'A cwd query parameter is required.' })
          return
        }
        const inspection = inspectMcpConsent(cwd)
        sendJson(res, 200, inspection)
        return
      }

      // Per-task stop: POST /api/sessions/:id/tasks/:taskId/stop.
      const taskStopMatch = pathname.match(new RegExp(`^/([^/]+)/${SEG.tasks}/([^/]+)/${SEG.stop}$`))
      if (taskStopMatch) {
        if (method !== 'POST') {
          sendJson(res, 405, { error: 'Use POST for a task stop.' })
          return
        }
        let id = taskStopMatch[1]
        try {
          id = decodeURIComponent(id)
        } catch {
          // Keep the raw id; validation below rejects it.
        }
        if (!ID_RE.test(id)) {
          sendJson(res, 400, { error: 'Invalid session id.' })
          return
        }
        let taskId = taskStopMatch[2]
        try {
          taskId = decodeURIComponent(taskId)
        } catch {
          // Keep the raw id; normalizeTaskId rejects malformed values.
        }
        const normalizedTaskId = normalizeTaskId(taskId)
        const result = await registry.stopTask(id, normalizedTaskId)
        sendJson(res, 200, result)
        return
      }

      const match = pathname.match(/^\/([^/]+)(?:\/([^/]+))?$/)
      if (!match) {
        sendJson(res, 404, { error: `Unknown sessions endpoint: ${pathname}` })
        return
      }

      let id = match[1]
      try {
        id = decodeURIComponent(id)
      } catch {
        // Keep the raw id; the lookup will fail cleanly.
      }
      if (!ID_RE.test(id)) {
        sendJson(res, 400, { error: 'Invalid session id.' })
        return
      }
      const action = match[2] ?? null

      if (!action) {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Use GET for a session.' })
          return
        }
        const data = await registry.history(id)
        sendJson(res, 200, data)
        return
      }

      if (action === SEG.settings) {
        if (method === 'GET') {
          const applied = await registry.getSettings(id)
          sendJson(res, 200, { applied })
          return
        }
        if (method !== 'POST') {
          sendJson(res, 405, { error: 'Use GET or POST for /settings.' })
          return
        }
        sendJson(res, 200, await registry.changeSettings(id, await readJson(req)))
        return
      }

      if (method !== 'POST') {
        sendJson(res, 405, { error: `Use POST for /${action}.` })
        return
      }

      if (action === SEG.send) {
        const body = await readJson(req)
        // A send is the only route that starts or resumes a process; `model`,
        // `permissionMode` and `effort` apply only when this send starts it.
        const message = {
          text: typeof body.text === 'string' ? body.text : '',
          attachments: body.attachments,
        }
        const sent = await sendMessage(attachments, registry, id, message, {
          mcpConsent: body.mcpConsent ?? null,
          ...checkStartSettings(body),
        })
        sendJson(res, 200, { ok: true, ...sent })
        return
      }

      if (action === SEG.interrupt) {
        const state = await registry.interrupt(id)
        sendJson(res, 200, { ok: true, state })
        return
      }

      if (action === SEG.stop) {
        const state = await registry.stop(id)
        sendJson(res, 200, { ok: true, state })
        return
      }

      sendJson(res, 404, { error: `Unknown session action: ${action}` })
    } catch (error) {
      if (error instanceof LiveError) {
        const payload = { error: error.message, ...errorDetail(error) }
        sendJson(res, error.statusCode, payload)
        return
      }
      console.error('[sessions] request failed', error)
      sendJson(res, 500, {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  return { handler, close, isClosed: () => closed }
}

export default createSessionsHttp
