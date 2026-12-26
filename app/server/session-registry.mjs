// Session registry: one LiveSession per started/created session, kept alive
// across client switches and page reloads. Disk metadata comes from the index;
// transcript history comes from the loader. Nothing here knows about HTTP.
import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { LiveError } from './live-error.mjs'
import { normalizeTaskId } from './live-input.mjs'
import { refuseFailedStart } from './live-start.mjs'
import { LiveSession } from './live-session.mjs'
import { SessionIndex } from './session-index.mjs'
import { loadSession } from './session-loader.mjs'
import { resolveMcpLaunchPlan } from './mcp-consent.mjs'
import { hasNoPrompt, liveTitle } from './live-title.mjs'
import { knownCost, mergeHistory, uniqueLiveAgents } from './live-history.mjs'
import { numberValue } from './values.mjs'
import {
  appliedValues,
  checkStartSettings,
  parseSettingsChange,
  refuseBypassWhileRunning,
  resolveStartSettings,
} from './session-settings.mjs'
import { DEFAULT_PERMISSION_MODE } from '../shared/permissions.mjs'
import { NEW_SESSION_TITLE } from '../shared/session-title.mjs'

export { mergeHistory }

const ACTIVE_PROCESS = new Set(['starting', 'running'])

export class SessionRegistry extends EventEmitter {
  constructor(options = {}) {
    super()
    this.claudeBin = options.claudeBin || process.env.CLAUDE_BIN || 'claude.exe'
    this.defaultCwd = path.resolve(options.defaultCwd || process.cwd())
    this.index = new SessionIndex({
      projectsDir: options.projectsDir,
      defaultCwd: this.defaultCwd,
    })
    /** @type {(sessionId: string) => string[]} CLI arguments to read a session's files; see `useAttachments`. */
    this.readRuleArgs = () => []
    this.records = new Map()
    this.attachPromises = new Map()
    this.refreshTimers = new Set()
  }

  /** The transport owns the attachment store; the registry takes what it needs from it. */
  useAttachments(store) {
    this.readRuleArgs = (id) => store.readRuleArgs(id)
    this.index.fileTitle = (id) => store.readTitle(id)
  }

  /** Is nothing yet asked of this session, here or on disk? */
  isFirstPrompt(id) {
    return hasNoPrompt(this.records.get(id))
  }

  /** The session is named by the files of its first prompt, which is on its way. */
  nameByFiles(id, title) {
    const record = this.records.get(id)
    if (record) record.fileTitle = title
    this.emit('index')
  }

  alive(record) {
    return Boolean(record && ACTIVE_PROCESS.has(record.live.state.status))
  }

  statusOf(record) {
    if (!record) return 'idle'
    const status = record.live.state.status
    if (status === 'error') return 'error'
    if (status === 'exited') return 'exited'
    if (status === 'starting') return 'starting'
    if (record.live.state.requesting || record.live.stopping) return 'working'
    return 'active'
  }

  stateFor(record) {
    const state = record.live.snapshot(false)
    return {
      sessionId: record.id,
      status: this.statusOf(record),
      processStatus: state.status,
      revision: record.revision ?? 0,
      updatedAt: Date.now(),
      cwd: state.cwd ?? record.meta?.cwd ?? null,
      permissionMode: state.permissionMode ?? record.meta?.permissionMode ?? null,
      model: state.model ?? record.meta?.model ?? null,
      effort: state.effort ?? record.meta?.effort ?? null,
      startedAt: state.startedAt,
      exitCode: state.exitCode,
      eventCount: state.eventCount,
      stopping: state.stopping === true,
      requesting: state.requesting === true,
      perTaskStop: state.perTaskStop === true,
      stderr: Array.isArray(state.stderr) ? state.stderr.slice(-20) : [],
    }
  }

  emitState(record) {
    record.revision = (record.revision ?? 0) + 1
    this.emit('state', this.stateFor(record))
  }

  states() {
    return Array.from(this.records.values()).map((record) => this.stateFor(record))
  }

  syntheticMeta(id, cwd, permissionMode, model) {
    const now = Date.now()
    const resolved = cwd || this.defaultCwd
    return {
      id,
      title: NEW_SESSION_TITLE,
      cwd: resolved,
      project: '',
      slug: '',
      createdAt: now,
      updatedAt: now,
      costUsd: null,
      agents: 0,
      model: model || null,
      permissionMode: permissionMode || DEFAULT_PERMISSION_MODE,
      isCurrent: this.index.isCurrent(resolved),
      filePath: null,
    }
  }

  wire(record) {
    const live = record.live
    live.on('event', (entry) => {
      record.lastEventAt = Date.now()
      if (entry.event?.type === 'result') {
        const cost = numberValue(entry.event.total_cost_usd)
        // total_cost_usd is cumulative. Never replace a known total with the
        // $0 an aborted result reports; the next result restates it.
        if (cost !== null) {
          record.lastResultCost =
            record.lastResultCost === null || record.lastResultCost === undefined
              ? cost
              : Math.max(record.lastResultCost, cost)
        }
        this.scheduleRefresh(350)
        this.scheduleRefresh(1800)
      }
      if (
        entry.event?.type === 'system' &&
        entry.event.subtype === 'task_started' &&
        entry.event.task_type === 'local_agent'
      ) {
        record.lastEventAt = Date.now()
      }
      this.emit('event', { sessionId: record.id, ...entry })
    })
    live.on('state', () => {
      this.emitState(record)
    })
    live.on('exit', () => {
      // The process has read the temp config (or is gone). Remove the private
      // copy before any later resume writes a fresh one.
      record.mcpCleanup?.()
      record.mcpCleanup = null
      this.scheduleRefresh(200)
      this.emitState(record)
    })
  }

  scheduleRefresh(delay) {
    const timer = setTimeout(() => {
      this.refreshTimers.delete(timer)
      void this.refreshIndex()
    }, delay)
    timer.unref?.()
    this.refreshTimers.add(timer)
  }

  async refreshIndex() {
    try {
      await this.index.scan()
      this.emit('index')
    } catch (error) {
      console.error('[sessions] index refresh failed', error)
    }
  }

  /**
   * @param {{ cwd?: string, permissionMode?: string, model?: string,
   *   effort?: string, mcpConsent?: any }} [options]
   */
  async create({ cwd, mcpConsent = null, ...settings } = {}) {
    const checked = checkStartSettings(settings)
    const { model, effort } = checked
    const permissionMode = /** @type {any} */ (checked.permissionMode ?? DEFAULT_PERMISSION_MODE)
    const id = randomUUID()
    const resolvedCwd =
      typeof cwd === 'string' && cwd.trim() ? path.resolve(cwd.trim()) : this.defaultCwd
    // Resolve consent before any record exists: a 428/409 must not leave a
    // half-created session or a temp config behind.
    const plan = resolveMcpLaunchPlan(resolvedCwd, mcpConsent)
    const live = new LiveSession({ claudeBin: this.claudeBin })
    const meta = this.syntheticMeta(id, resolvedCwd, permissionMode, model)
    const record = {
      id,
      live,
      meta,
      revision: 0,
      baseCost: 0,
      createdAt: Date.now(),
      lastEventAt: Date.now(),
      lastResultCost: null,
      firstPrompt: '',
      hasDisk: false,
      mcpCleanup: plan.cleanup,
    }
    this.records.set(id, record)
    this.wire(record)

    try {
      live.start({
        cwd: resolvedCwd,
        permissionMode,
        model,
        effort,
        sessionId: id,
        mcpArgs: [...this.readRuleArgs(id), ...plan.args],
      })
    } catch (error) {
      this.records.delete(id)
      live.removeAllListeners()
      live.dispose()
      plan.cleanup()
      throw error
    }

    record.meta = { ...meta, cwd: live.state.cwd ?? resolvedCwd }
    this.emitState(record)
    this.emit('index')
    return { session: this.viewMeta(record.meta, record), state: this.stateFor(record) }
  }

  async attach(id, options = {}) {
    options = { ...options, ...checkStartSettings(options) }
    const existing = this.records.get(id)
    if (existing && this.alive(existing)) {
      return this.stateFor(existing)
    }
    if (this.attachPromises.has(id)) return this.attachPromises.get(id)

    const promise = this.doAttach(id, existing, options).finally(() => {
      this.attachPromises.delete(id)
    })
    this.attachPromises.set(id, promise)
    return promise
  }

  async doAttach(id, existing, options = {}) {
    const entry = await this.index.get(id)
    if (!entry && !existing) {
      throw new LiveError(`Unknown session: ${id}`, 404)
    }

    let record = existing
    if (entry && record) {
      record.meta = entry
      record.hasDisk = Boolean(entry.filePath)
    }

    // An already-live process needs no new consent. A stopped or on-disk
    // session is about to resume, so the project gate applies here too.
    if (record && this.alive(record)) return this.stateFor(record)

    const cwd = entry?.cwd || record?.meta?.cwd || this.defaultCwd
    // Start settings chosen with the message apply only when this attach
    // starts the process; a live process returned above. Else the last values
    // the process applied, then what the transcript records.
    const meta = entry ?? record?.meta
    const { model, effort, permissionMode } = resolveStartSettings(
      options,
      record?.live.state ?? {},
      {
        model: meta?.model,
        effort: meta?.effort,
        permissionMode: entry?.permissionMode || record?.meta?.permissionMode,
      },
    )

    // Throws 428/409/400 before a record or process exists.
    const plan = resolveMcpLaunchPlan(cwd, options.mcpConsent ?? null)

    if (!record) {
      record = {
        id,
        live: new LiveSession({ claudeBin: this.claudeBin }),
        meta: entry,
        revision: 0,
        baseCost: entry.costUsd ?? 0,
        createdAt: entry.createdAt ?? Date.now(),
        lastEventAt: entry.updatedAt ?? Date.now(),
        lastResultCost: null,
        firstPrompt: '',
        hasDisk: Boolean(entry.filePath),
        mcpCleanup: plan.cleanup,
      }
      this.records.set(id, record)
      this.wire(record)
    }

    const live = record.live
    const priorTotal = (record.baseCost ?? 0) + (record.lastResultCost ?? 0)
    record.baseCost = Math.max(entry?.costUsd ?? 0, priorTotal)
    record.lastResultCost = null
    // Drop any previous stopped-run config before installing this resume's.
    if (existing) record.mcpCleanup?.()
    record.mcpCleanup = plan.cleanup

    try {
      live.start({
        cwd,
        permissionMode,
        model,
        effort,
        ...(record.hasDisk ? { resumeSessionId: id } : { sessionId: id }),
        mcpArgs: [...this.readRuleArgs(id), ...plan.args],
      })
    } catch (error) {
      plan.cleanup()
      record.mcpCleanup = null
      if (!existing) this.records.delete(id)
      throw error
    }

    this.emitState(record)
    return this.stateFor(record)
  }

  async send(id, text, content = null, options = {}) {
    const prompt = typeof text === 'string' ? text : ''
    const hasContent = Array.isArray(content) && content.length > 0
    if (!prompt.trim() && !hasContent) {
      throw new LiveError('Turn text is empty.')
    }
    // The first message starts or resumes the process (decision 39); viewing a
    // session never does. The attach is still gated: a project with servers
    // and no consent returns 428 rather than silently spawning with MCP enabled.
    await this.attach(id, options)
    const record = this.records.get(id)
    if (!record) throw new LiveError(`Unknown session: ${id}`, 404)
    // Title/first-prompt text is always the typed prompt, never the attachment
    // notes. An attachment-only turn leaves it empty.
    if (!record.firstPrompt && prompt.trim()) record.firstPrompt = prompt
    await refuseFailedStart(record.live)
    record.live.send(prompt, hasContent ? content : null)
    record.lastEventAt = Date.now()
    this.emitState(record)
    return this.stateFor(record)
  }

  /** The record of a session whose process runs; a viewed session has none. */
  liveRecord(id) {
    const record = this.records.get(id)
    if (!record || !this.alive(record)) {
      throw new LiveError(
        `Session is not live: ${id}. It starts with its next message.`,
        409,
      )
    }
    return record
  }

  /** Applied model, effort and permission mode, as the live process reports them. */
  async getSettings(id) {
    return this.liveRecord(id).live.getSettings()
  }

  /**
   * Change model, permission mode and/or effort of a running process. Answers
   * `{ applied, changed }`: what the process reports afterwards and which of
   * the fields were applied. Bad values are refused before anything is sent.
   * @param {string} id
   * @param {Record<string, unknown>} body
   */
  async changeSettings(id, body) {
    const change = parseSettingsChange(body)
    const record = this.liveRecord(id)
    refuseBypassWhileRunning(change)
    return record.live.applySettings(change)
  }

  async interrupt(id) {
    const record = this.records.get(id)
    if (!record) throw new LiveError(`Session is not attached: ${id}`, 409)
    record.live.interrupt()
    return this.stateFor(record)
  }

  /**
   * Stop one background task/subagent without touching the parent turn. The
   * CLI answers a stop for an id it does not know with an empty success, so an
   * unknown task id cannot be distinguished from a completed one here.
   */
  async stopTask(id, taskId) {
    const record = this.records.get(id)
    if (!record) throw new LiveError(`Session is not attached: ${id}`, 409)
    if (!this.alive(record)) {
      throw new LiveError(
        `Session is not live: ${id}. It starts with its next message.`,
        409,
      )
    }
    const normalizedTaskId = normalizeTaskId(taskId)
    const response = await record.live.stopTask(normalizedTaskId)
    return { ok: true, taskId: normalizedTaskId, response }
  }

  async stop(id) {
    const record = this.records.get(id)
    if (!record) throw new LiveError(`Session is not attached: ${id}`, 409)
    record.live.stop()
    return this.stateFor(record)
  }

  viewMeta(base, record) {
    const meta = { ...base }
    delete meta.filePath
    if (!meta.project && meta.cwd) meta.project = path.basename(meta.cwd)
    meta.status = this.statusOf(record)
    if (!record) return meta

    Object.assign(meta, appliedValues(record.live.state))
    meta.status = this.statusOf(record)
    meta.updatedAt = Math.max(meta.updatedAt ?? 0, record.lastEventAt ?? 0)
    meta.agents = Math.max(
      meta.agents ?? 0,
      uniqueLiveAgents(record.live.state.events),
    )

    meta.title = liveTitle(record, meta)
    meta.costUsd = knownCost(meta, record)
    return meta
  }

  async list() {
    const indexed = await this.index.scan()
    const byId = new Map(indexed.map((entry) => [entry.id, entry]))

    for (const record of this.records.values()) {
      if (!byId.has(record.id)) {
        byId.set(record.id, record.meta)
      }
    }

    const sessions = Array.from(byId.values()).map((base) => {
      const record = this.records.get(base.id) ?? null
      return this.viewMeta(base, record)
    })

    return { sessions, defaultCwd: this.defaultCwd }
  }

  async history(id) {
    const record = this.records.get(id) ?? null
    const indexed = await this.index.get(id)
    const base = indexed ?? record?.meta
    if (!base) throw new LiveError(`Unknown session: ${id}`, 404)

    let imported = { events: [], truncated: false, dropped: 0, eventCount: 0 }
    if (base.filePath) {
      imported = await loadSession({ ...base, id })
    }

    const live = record?.live.state.events ?? []
    const events = mergeHistory(imported.events, live)
    return {
      session: this.viewMeta(base, record),
      events,
      truncated: imported.truncated,
      dropped: imported.dropped,
      importedCount: imported.events.length,
      eventCount: events.length,
    }
  }

  dispose() {
    for (const timer of this.refreshTimers) clearTimeout(timer)
    this.refreshTimers.clear()
    for (const record of this.records.values()) {
      record.mcpCleanup?.()
      record.mcpCleanup = null
      record.live.removeAllListeners()
      record.live.dispose()
    }
    this.records.clear()
  }
}
