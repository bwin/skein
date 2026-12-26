// The project MCP gate: which servers of a project's file the user allows for
// a process that is about to start. A stored approval answers for the same
// file version; otherwise the app-level sheet asks.
import { sessionsApi } from '../../shared/routes.mjs'
import { toRecord } from '../model/values'
import { readItem, STORAGE_KEYS, writeItem } from '../storage'
import { ApiError, errorMessage, fetchJson } from './connection'
import type { ConsentGate } from './consent-post'
import type {
  McpConsentDecision,
  McpConsentInspection,
  McpConsentMode,
  McpConsentOutcome,
  McpConsentSelection,
} from './mcp-types'
import { baseName, normalizeMcpConsent, stringList } from './normalize'
import type { SessionsApi, SessionsStore } from './types'

interface StoredMcpConsent {
  hash: string
  servers: string[]
}

function readMcpApprovals(): Record<string, StoredMcpConsent> {
  try {
    const raw = readItem(STORAGE_KEYS.mcpConsent)
    if (!raw) return {}
    const record = toRecord(JSON.parse(raw))
    if (!record) return {}
    const approvals: Record<string, StoredMcpConsent> = {}
    for (const [projectKey, value] of Object.entries(record)) {
      const entry = toRecord(value)
      if (!entry || typeof entry.hash !== 'string' || !entry.hash) continue
      const servers = stringList(entry.servers)
      // "Start without" is deliberately never persisted.
      if (servers.length === 0) continue
      approvals[projectKey] = { hash: entry.hash, servers }
    }
    return approvals
  } catch {
    return {}
  }
}

function rememberMcpApproval(
  projectKey: string,
  selection: { hash: string; servers: string[] },
) {
  const approvals = readMcpApprovals()
  approvals[projectKey] = selection
  // A failed write is fine: consent still applies to this attempt.
  writeItem(STORAGE_KEYS.mcpConsent, JSON.stringify(approvals))
}

function storedMcpConsent(info: McpConsentInspection): McpConsentSelection | null {
  if (!info.hash) return null
  const stored = readMcpApprovals()[info.projectKey]
  if (!stored || stored.hash !== info.hash) return null
  const known = new Set(info.servers.map((server) => server.name))
  if (stored.servers.length === 0) return null
  if (!stored.servers.every((name) => known.has(name))) return null
  return { hash: stored.hash, servers: stored.servers }
}

async function inspectProjectMcp(cwd: string): Promise<McpConsentInspection> {
  const data = await fetchJson(sessionsApi.mcpConsent(cwd))
  const info = normalizeMcpConsent(data)
  if (!info) throw new Error('MCP consent response is invalid.')
  return info
}

let consentResolver: ((outcome: McpConsentOutcome) => void) | null = null
let consentPromise: Promise<McpConsentOutcome> | null = null

function presentMcpConsent(
  api: SessionsApi,
  info: McpConsentInspection,
  mode: McpConsentMode,
  cwd: string,
): Promise<McpConsentOutcome> {
  const pending = api.getState().mcpConsent
  if (
    consentPromise &&
    pending &&
    pending.mode === mode &&
    pending.info.projectKey === info.projectKey &&
    pending.info.hash === info.hash
  ) {
    return consentPromise
  }
  // A second request (another session, another draft) supersedes the open
  // sheet. The first caller gets "cancelled" and must not spawn anything.
  if (consentResolver) {
    const previous = consentResolver
    consentResolver = null
    consentPromise = null
    previous('cancelled')
  }
  consentPromise = new Promise((resolve) => {
    consentResolver = resolve
  })
  const resolvedCwd = info.cwd || cwd
  api.setState({
    mcpConsent: {
      mode,
      cwd: resolvedCwd,
      projectName: baseName(resolvedCwd),
      info,
    },
  })
  return consentPromise
}

async function decideMcpConsent(
  api: SessionsApi,
  info: McpConsentInspection,
  mode: McpConsentMode,
  cwd: string,
): Promise<McpConsentOutcome> {
  // A file that disappeared (or became empty) between the POST and this fresh
  // inspection no longer needs a gate; retry without consent and no flags.
  if (info.servers.length === 0 && !info.error) return null
  const stored = storedMcpConsent(info)
  if (stored) return stored
  return presentMcpConsent(api, info, mode, cwd)
}

/** A 428/409 create or send carries a fresh inspection to render directly. */
function consentFromError(error: unknown): McpConsentInspection | null {
  if (!(error instanceof ApiError)) return null
  if (error.status !== 428 && error.status !== 409) return null
  return normalizeMcpConsent(error.consent)
}

/** The project gate for a POST that may start a process in `cwd`. */
export function consentGate(
  api: SessionsApi,
  cwd: string,
  mode: McpConsentMode,
): ConsentGate {
  return {
    ask: () => api.getState().ensureMcpConsent(cwd, mode),
    reask: (error) => {
      const fresh = consentFromError(error)
      return fresh ? decideMcpConsent(api, fresh, mode, fresh.cwd || cwd) : null
    },
  }
}

async function ensureMcpConsent(
  api: SessionsApi,
  cwd: string,
  mode: McpConsentMode,
): Promise<McpConsentOutcome> {
  const normalized = typeof cwd === 'string' ? cwd.trim() : ''
  if (!normalized) return null
  let info: McpConsentInspection
  try {
    info = await inspectProjectMcp(normalized)
  } catch (error) {
    // The create or send route will return its own 428 if it needs consent;
    // do not turn a failed inspection into an unconditional gate.
    api.setState({ error: errorMessage(error) })
    return null
  }
  if (info.servers.length === 0 && !info.error) return null
  return decideMcpConsent(api, info, mode, normalized)
}

function resolveMcpConsent(api: SessionsApi, decision: McpConsentDecision): void {
  const request = api.getState().mcpConsent
  const resolve = consentResolver
  if (!request || !resolve) return
  consentResolver = null
  consentPromise = null
  api.setState({ mcpConsent: null })

  if (decision.cancel) {
    resolve('cancelled')
    return
  }

  const known = new Set(request.info.servers.map((server) => server.name))
  const servers = Array.from(
    new Set(
      (decision.servers ?? []).filter(
        (name) => typeof name === 'string' && known.has(name),
      ),
    ),
  )

  // Only a non-empty approval is remembered. "Start without" must re-prompt
  // next time the project is used.
  if (servers.length > 0 && request.info.hash) {
    rememberMcpApproval(request.info.projectKey, {
      hash: request.info.hash,
      servers,
    })
  }
  resolve({ hash: request.info.hash, servers })
}

export function mcpConsentActions(
  api: SessionsApi,
): Pick<SessionsStore, 'ensureMcpConsent' | 'resolveMcpConsent'> {
  return {
    ensureMcpConsent: (cwd, mode) => ensureMcpConsent(api, cwd, mode),
    resolveMcpConsent: (decision) => resolveMcpConsent(api, decision),
  }
}
