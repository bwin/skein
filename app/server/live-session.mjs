// A single local `claude` stream-json session.
//
// Deliberately knows nothing about Vite, HTTP or the browser so the same class
// can be reused by the future Electron wrapper. The transport in sessions-http.mjs
// owns HTTP; this file owns the child process and its event buffer.
import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import { statSync } from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { harvestResultContextWindows } from './context-windows.mjs'
import { endProcess, endProcessNow } from './end-process.mjs'
import { controlFailure } from './live-control.mjs'
import { LiveError } from './live-error.mjs'
import { normalizeTaskId, validateUserContent } from './live-input.mjs'
import {
  applySettings,
  isModeOnlyStatus,
  noteApplied,
  readSettings,
  syncApplied,
} from './live-settings.mjs'
import { EFFORT_LEVELS, isEffortLevel } from '../shared/effort.mjs'
import {
  CLI_PERMISSION_MODES,
  DEFAULT_PERMISSION_MODE,
  isCliPermissionMode,
} from '../shared/permissions.mjs'

// app/server -> app -> repo root
export const DEFAULT_CWD = fileURLToPath(new URL('../../', import.meta.url))

const MAX_EVENTS = 5000
const MAX_STDERR_LINES = 300
const MAX_STDERR_LINE = 2000
const KILL_GRACE_MS = 2000
const CONTROL_TIMEOUT_MS = 10000

// Never let the child inherit credentials that would bill a different account.
const STRIPPED_ENV = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_MODEL',
  'CLAUDE_CODE_USE_BEDROCK',
  'CLAUDE_CODE_USE_VERTEX',
]

function idleState() {
  return {
    status: 'idle',
    sessionId: null,
    cwd: null,
    permissionMode: null,
    model: null,
    effort: null,
    startedAt: null,
    events: [],
    stderr: [],
    exitCode: null,
    requesting: false,
    // Set only after the CLI accepts initialize.perTaskStopAffordance.
    perTaskStop: false,
  }
}

export class LiveSession extends EventEmitter {
  constructor(options = {}) {
    super()
    this.claudeBin = options.claudeBin || process.env.CLAUDE_BIN || 'claude.exe'
    this.defaultCwd = path.resolve(options.defaultCwd || DEFAULT_CWD)
    this.state = idleState()
    this.child = null
    this.reader = null
    this.killTimer = null
    this.stopping = false
    /** Control requests waiting for a matching control_response. */
    this.pendingControls = new Map()
  }

  /** State safe for JSON. `events` only when explicitly requested. */
  snapshot(includeEvents = false) {
    const { events, stderr, ...rest } = this.state
    return {
      ...rest,
      eventCount: events.length,
      stderr: stderr.slice(),
      defaultCwd: this.defaultCwd,
      stopping: this.stopping,
      perTaskStop: this.state.perTaskStop === true,
      ...(includeEvents ? { events: events.slice() } : {}),
    }
  }

  start({
    cwd,
    permissionMode = DEFAULT_PERMISSION_MODE,
    model,
    effort,
    sessionId: requestedId,
    resumeSessionId,
    mcpArgs = [],
  } = {}) {
    if (this.state.status === 'starting' || this.state.status === 'running') {
      throw new LiveError('A live session is already running.', 409)
    }

    const resolvedCwd = path.resolve(
      typeof cwd === 'string' && cwd.trim() ? cwd.trim() : this.defaultCwd,
    )
    let stat = null
    try {
      stat = statSync(resolvedCwd)
    } catch {
      throw new LiveError(`Working directory does not exist: ${resolvedCwd}`)
    }
    if (!stat.isDirectory()) {
      throw new LiveError(`Working directory is not a folder: ${resolvedCwd}`)
    }
    if (!isCliPermissionMode(permissionMode)) {
      throw new LiveError(
        `Unsupported permission mode "${permissionMode}". Use ${CLI_PERMISSION_MODES.join(', ')}.`,
      )
    }

    const modelName = typeof model === 'string' ? model.trim() : ''
    if (modelName.length > 200) throw new LiveError('Model name is too long.')

    const effortName = typeof effort === 'string' ? effort.trim() : ''
    if (effortName && !isEffortLevel(effortName)) {
      throw new LiveError(
        `Unsupported effort level "${effortName}". Use ${EFFORT_LEVELS.join(', ')} or leave it blank.`,
      )
    }

    const resumeId = typeof resumeSessionId === 'string' ? resumeSessionId.trim() : ''
    const newId = typeof requestedId === 'string' ? requestedId.trim() : ''
    if (resumeId && resumeId.length > 200) {
      throw new LiveError('Session id is too long.')
    }
    if (
      !Array.isArray(mcpArgs) ||
      mcpArgs.some((value) => typeof value !== 'string')
    ) {
      throw new LiveError('MCP launch arguments must be an array of strings.')
    }
    const sessionId = resumeId || newId || randomUUID()
    const startedAt = Date.now()
    const args = [
      '-p',
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--verbose',
      '--include-partial-messages',
      '--forward-subagent-text',
      '--permission-mode',
      permissionMode,
    ]
    if (resumeId) {
      args.push('--resume', resumeId)
    } else {
      args.push('--session-id', sessionId)
    }
    if (modelName) args.push('--model', modelName)
    if (effortName) args.push('--effort', effortName)
    // Prepared by mcp-consent.mjs. Never log these: the temp config path is
    // safe but the config file itself carries the approved raw definitions.
    if (mcpArgs.length > 0) args.push(...mcpArgs)

    const env = { ...process.env }
    for (const key of STRIPPED_ENV) delete env[key]

    this.stopping = false
    this.state = {
      ...idleState(),
      status: 'starting',
      sessionId,
      cwd: resolvedCwd,
      permissionMode,
      model: modelName || null,
      effort: effortName || null,
      startedAt,
    }

    this.emit('reset')
    this.emit('state', this.snapshot())

    let child
    try {
      child = spawn(this.claudeBin, args, {
        cwd: resolvedCwd,
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      })
    } catch (error) {
      this.state.status = 'error'
      this.pushStderr(`spawn error: ${error instanceof Error ? error.message : String(error)}`)
      this.emit('state', this.snapshot())
      throw new LiveError(`Could not start ${this.claudeBin}: ${String(error)}`, 500)
    }

    this.child = child
    this.reader = readline.createInterface({ input: child.stdout })
    this.reader.on('line', (line) => this.handleStdoutLine(line))

    // Declare the per-task stop affordance before any user frame can be
    // written. This is a capability on the initialize control request, not a
    // spawn flag: the CLI applies it in stream-json mode without
    // --await-initialize. Failure is non-fatal; stop_task itself still works.
    void this.declarePerTaskStop().then(() => syncApplied(this))

    const errReader = readline.createInterface({ input: child.stderr })
    errReader.on('line', (line) => {
      this.pushStderr(line)
      console.error(`[live stderr] ${line}`)
    })
    errReader.on('close', () => errReader.removeAllListeners())

    child.stdin.on('error', () => {
      // EPIPE after the child exits is expected; the exit handler owns state.
    })

    child.on('spawn', () => {
      if (this.child !== child) return
      if (this.state.status === 'starting') {
        this.state.status = 'running'
        this.emit('state', this.snapshot())
      }
    })

    child.on('error', (error) => {
      if (this.child !== child) return
      this.pushStderr(
        `spawn error: ${error instanceof Error ? error.message : String(error)}`,
      )
      if (this.state.status !== 'exited') {
        this.state.status = 'error'
        this.emit('state', this.snapshot())
      }
    })

    child.on('close', (code) => this.handleClose(child, code))

    return this.snapshot()
  }

  /**
   * Write one user turn. `text` is the typed prompt; `attachmentBlocks` are
   * already-resolved CLI blocks (inline images / file path notes). The text
   * block still comes first so the user's words stay exactly as typed.
   */
  send(text, attachmentBlocks = null) {
    const prompt = typeof text === 'string' ? text : ''
    const content = []
    if (prompt.trim()) content.push({ type: 'text', text: prompt })
    if (Array.isArray(attachmentBlocks)) content.push(...attachmentBlocks)

    if (content.length === 0) {
      throw new LiveError('Turn text is empty.')
    }
    validateUserContent(content)

    if (
      !this.child ||
      (this.state.status !== 'running' && this.state.status !== 'starting')
    ) {
      throw new LiveError('No live session is running.', 409)
    }

    this.writeLine({
      type: 'user',
      message: {
        role: 'user',
        content,
      },
    })

    if (!this.state.requesting) {
      this.state.requesting = true
      this.emit('state', this.snapshot())
    }

    // stream-json output does not echo the user's prompt. Keep the turn in the
    // session log so every client (and a reloaded page) can render it in order.
    // stdin is async, so this still lands before any CLI response event. The
    // local echo stays text-only: base64 images belong on the wire, not in SSE.
    this.pushEvent({
      type: 'user',
      message: {
        role: 'user',
        content: prompt.trim() ? [{ type: 'text', text: prompt }] : [],
      },
      parent_tool_use_id: null,
      session_id: this.state.sessionId,
      uuid: `local-${randomUUID()}`,
      skein_local: true,
      ...(Array.isArray(attachmentBlocks) && attachmentBlocks.length
        ? { skein_attachment_count: attachmentBlocks.length }
        : {}),
    })
  }

  interrupt() {
    if (
      !this.child ||
      (this.state.status !== 'running' && this.state.status !== 'starting')
    ) {
      throw new LiveError('No live session is running.', 409)
    }
    this.writeLine({
      type: 'control_request',
      request_id: randomUUID(),
      request: { subtype: 'interrupt' },
    })
  }

  /**
   * Write one stdin control frame and resolve with the matching
   * control_response payload. Control frames never enter the event buffer.
   */
  requestControl(request, timeoutMs = CONTROL_TIMEOUT_MS) {
    if (
      !this.child ||
      !this.child.stdin?.writable ||
      (this.state.status !== 'running' && this.state.status !== 'starting')
    ) {
      return Promise.reject(new LiveError('No live session is running.', 409))
    }

    const requestId = randomUUID()
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingControls.delete(requestId)
        reject(
          new LiveError(
            `Control request timed out after ${Math.round(timeoutMs / 1000)}s.`,
            504,
          ),
        )
      }, timeoutMs)
      timer.unref?.()

      this.pendingControls.set(requestId, { resolve, reject, timer })
      try {
        this.writeLine({
          type: 'control_request',
          request_id: requestId,
          request,
        })
      } catch (error) {
        clearTimeout(timer)
        this.pendingControls.delete(requestId)
        reject(error)
      }
    })
  }

  /**
   * Tell the CLI this client renders a per-task stop control. `initialize`
   * carries client capabilities; `perTaskStopAffordance: true` makes a main
   * interrupt spare running background agents/workflows while this client
   * can stop one task with `stop_task`.
   *
   * Deliberately not gated on `--await-initialize`: that flag is only needed
   * for launch-time fields (plugins, MCP servers, settings). Sending the
   * initialize frame here, before the first user frame, is enough and keeps
   * startup independent of a handshake. If it is refused, the session still
   * runs; only the interrupt-sparing behavior is lost.
   */
  declarePerTaskStop() {
    const child = this.child
    if (!child) {
      return Promise.resolve(false)
    }
    return this.requestControl({
      subtype: 'initialize',
      perTaskStopAffordance: true,
    })
      .then(() => {
        if (this.child !== child) return false
        this.state.perTaskStop = true
        this.emit('state', this.snapshot())
        return true
      })
      .catch((error) => {
        if (this.child !== child) return false
        this.state.perTaskStop = false
        this.pushStderr(
          `per-task stop capability was not enabled: ${
            error instanceof Error ? error.message : String(error)
          }`,
        )
        this.emit('state', this.snapshot())
        return false
      })
  }

  /**
   * Stop one background task/subagent. This never aborts the parent turn:
   * the CLI kills the named task and the parent receives its stopped
   * notification. Resolves with the control response payload (`{}` on
   * success); errors keep the existing control mapping (409 not live, 502
   * refused, 504 timeout).
   */
  async stopTask(taskId, timeoutMs = CONTROL_TIMEOUT_MS) {
    const id = normalizeTaskId(taskId)
    return this.requestControl(
      { subtype: 'stop_task', task_id: id },
      timeoutMs,
    )
  }

  /** Applied model, effort and permission mode, as the process reports them. */
  getSettings() {
    return readSettings(this)
  }

  /** Change model, permission mode and/or effort; see live-settings.mjs. */
  applySettings(changes) {
    return applySettings(this, changes)
  }

  handleControlResponse(event) {
    const response =
      event.response && typeof event.response === 'object' ? event.response : null
    const requestId =
      typeof response?.request_id === 'string' ? response.request_id : ''
    const pending = requestId ? this.pendingControls.get(requestId) : null
    // Interrupt and other untracked responses are still controls, not
    // transcript rows; ignore them here.
    if (!pending) return

    this.pendingControls.delete(requestId)
    clearTimeout(pending.timer)
    const failure = controlFailure(response)
    if (failure) {
      pending.reject(failure)
      return
    }
    const payload =
      response.response && typeof response.response === 'object'
        ? response.response
        : {}
    pending.resolve(payload)
  }

  rejectPendingControls(message) {
    for (const pending of this.pendingControls.values()) {
      clearTimeout(pending.timer)
      pending.reject(new LiveError(message, 409))
    }
    this.pendingControls.clear()
  }

  stop() {
    if (!this.child) return
    if (this.stopping) return

    this.stopping = true
    this.emit('state', this.snapshot())

    try {
      this.child.stdin.end()
    } catch {
      // stdin may already be closed
    }

    this.killTimer = setTimeout(() => {
      if (this.child) endProcess(this.child)
    }, KILL_GRACE_MS)
    this.killTimer.unref?.()
  }

  /** Used when the dev server itself closes; no grace period. */
  dispose() {
    if (this.killTimer) clearTimeout(this.killTimer)
    this.killTimer = null
    this.rejectPendingControls('The live session was disposed.')
    if (this.child) {
      // Before its input closes: it could end by itself and leave its programs.
      endProcessNow(this.child)
      try {
        this.child.stdin.end()
      } catch {
        // ignore
      }
    }
  }

  writeLine(value) {
    if (!this.child || !this.child.stdin.writable) {
      throw new LiveError('The claude process is not accepting input.', 409)
    }
    this.child.stdin.write(`${JSON.stringify(value)}\n`)
  }

  handleStdoutLine(line) {
    const trimmed = line.trim()
    if (!trimmed) return

    let event
    try {
      event = JSON.parse(trimmed)
    } catch {
      const note = `[stdout] unparsable: ${trimmed.slice(0, MAX_STDERR_LINE)}`
      this.pushStderr(note)
      console.error(`[live] ${note}`)
      return
    }
    if (typeof event !== 'object' || event === null || Array.isArray(event)) {
      this.pushStderr(`[stdout] not an object: ${trimmed.slice(0, MAX_STDERR_LINE)}`)
      return
    }

    // Control responses answer a stdin control_request. They must never
    // become transcript events, local user echoes or SSE rows.
    if (event.type === 'control_response') {
      this.handleControlResponse(event)
      return
    }

    this.pushEvent(event)
  }

  pushEvent(event) {
    const t = Math.max(0, Date.now() - (this.state.startedAt ?? Date.now()))
    const entry = { t, event }

    // Every live result (main thread or forwarded subagent) passes here. The
    // harvest is fire-and-forget: it must not delay or fail the stream.
    if (event.type === 'result') {
      harvestResultContextWindows(event, {
        claudeBin: this.claudeBin,
        cwd: this.state.cwd ?? this.defaultCwd,
      })
    }

    let stateChanged = noteApplied(this.state, event)
    if (event.type === 'result' && this.state.requesting) {
      this.state.requesting = false
      stateChanged = true
    } else if (event.type === 'system' && event.subtype === 'status' && !isModeOnlyStatus(event)) {
      const next = event.status === 'requesting'
      if (next !== this.state.requesting) {
        this.state.requesting = next
        stateChanged = true
      }
    }

    this.state.events.push(entry)
    if (this.state.events.length > MAX_EVENTS) {
      this.state.events.splice(0, this.state.events.length - MAX_EVENTS)
    }
    this.emit('event', entry)
    if (stateChanged) this.emit('state', this.snapshot())
  }

  handleClose(child, code) {
    if (this.child !== child) return
    if (this.killTimer) clearTimeout(this.killTimer)
    this.killTimer = null
    if (this.reader) {
      this.reader.close()
      this.reader = null
    }
    this.child = null
    this.stopping = false
    this.state.requesting = false
    this.rejectPendingControls(
      'The claude process exited before the control request completed.',
    )

    const wasError = this.state.status === 'error'
    if (!wasError) this.state.status = 'exited'
    this.state.exitCode = typeof code === 'number' ? code : null
    this.emit('state', this.snapshot())
    this.emit('exit', this.state.exitCode, { ...this.state, events: undefined })
  }

  pushStderr(line) {
    const text = String(line ?? '').slice(0, MAX_STDERR_LINE)
    if (!text) return
    this.state.stderr.push(text)
    if (this.state.stderr.length > MAX_STDERR_LINES) {
      this.state.stderr.splice(0, this.state.stderr.length - MAX_STDERR_LINES)
    }
  }
}
