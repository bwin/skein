// Server JSON into store records. What does not fit becomes null or a default.
import { numberValue, toRecord } from '../model/values'
import type { ReplayEvent } from '../types'
import type {
  McpConsentInspection,
  McpServerInfo,
  McpServerTransport,
} from './mcp-types'
import type {
  AppliedSettings,
  LiveEvent,
  SessionMeta,
  SessionState,
  SessionStatus,
} from './types'

const SESSION_STATUSES: SessionStatus[] = [
  'idle',
  'starting',
  'active',
  'working',
  'exited',
  'error',
]

export function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null
}

function normalizeStatus(value: unknown): SessionStatus {
  return SESSION_STATUSES.includes(value as SessionStatus)
    ? (value as SessionStatus)
    : 'idle'
}

export function baseName(value: string): string {
  if (!value) return ''
  const parts = value.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] ?? value
}

/** The effort field, present only when the server knows one. */
function recordedEffort(value: unknown): { effort?: string } {
  const effort = stringOrNull(value)
  return effort ? { effort } : {}
}

export function normalizeSession(value: unknown): SessionMeta | null {
  const record = toRecord(value)
  if (!record || typeof record.id !== 'string' || !record.id) return null
  const cwd = stringValue(record.cwd)
  return {
    id: record.id,
    title: stringValue(record.title) || 'Untitled session',
    cwd,
    project: stringValue(record.project) || baseName(cwd),
    slug: stringValue(record.slug),
    createdAt: numberValue(record.createdAt) ?? 0,
    updatedAt: numberValue(record.updatedAt) ?? 0,
    costUsd: numberValue(record.costUsd),
    agents: numberValue(record.agents) ?? 0,
    model: stringOrNull(record.model),
    ...recordedEffort(record.effort),
    permissionMode: stringOrNull(record.permissionMode),
    isCurrent: record.isCurrent === true,
    status: normalizeStatus(record.status),
  }
}

export function normalizeState(value: unknown): SessionState | null {
  const record = toRecord(value)
  if (!record || typeof record.sessionId !== 'string') return null
  return {
    sessionId: record.sessionId,
    status: normalizeStatus(record.status),
    processStatus: stringValue(record.processStatus),
    revision: numberValue(record.revision) ?? 0,
    updatedAt: numberValue(record.updatedAt) ?? 0,
    cwd: stringOrNull(record.cwd),
    permissionMode: stringOrNull(record.permissionMode),
    model: stringOrNull(record.model),
    ...recordedEffort(record.effort),
    startedAt: numberValue(record.startedAt),
    exitCode: numberValue(record.exitCode),
    eventCount: numberValue(record.eventCount) ?? 0,
    stopping: record.stopping === true,
    requesting: record.requesting === true,
    perTaskStop: record.perTaskStop === true,
    stderr: Array.isArray(record.stderr)
      ? record.stderr.filter((line): line is string => typeof line === 'string')
      : [],
  }
}

function booleanOrNull(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

export function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.length > 0)
}

const MCP_TRANSPORTS: McpServerTransport[] = ['stdio', 'http', 'sse', 'ws', 'unknown']

export function normalizeMcpConsent(value: unknown): McpConsentInspection | null {
  const record = toRecord(value)
  if (
    !record ||
    typeof record.cwd !== 'string' ||
    !record.cwd ||
    typeof record.projectKey !== 'string' ||
    !record.projectKey
  ) {
    return null
  }

  const servers: McpServerInfo[] = []
  const rawServers = Array.isArray(record.servers) ? record.servers : []
  for (const item of rawServers) {
    const server = toRecord(item)
    if (!server || typeof server.name !== 'string' || !server.name) continue
    const type = MCP_TRANSPORTS.includes(server.type as McpServerTransport)
      ? (server.type as McpServerTransport)
      : 'unknown'
    const info: McpServerInfo = {
      name: server.name,
      type,
      hasSecret: server.hasSecret === true,
      risk: stringValue(server.risk),
    }
    const command = stringOrNull(server.command)
    const argsDisplay = stringOrNull(server.argsDisplay)
    const url = stringOrNull(server.url)
    if (command) info.command = command
    if (argsDisplay) info.argsDisplay = argsDisplay
    if (url) info.url = url
    const envKeys = stringList(server.envKeys)
    const headerKeys = stringList(server.headerKeys)
    if (envKeys.length > 0) info.envKeys = envKeys
    if (headerKeys.length > 0) info.headerKeys = headerKeys
    servers.push(info)
  }

  return {
    cwd: record.cwd,
    projectKey: record.projectKey,
    filePath: stringValue(record.filePath),
    hash: stringOrNull(record.hash),
    servers,
    error: stringOrNull(record.error),
  }
}

export function normalizeAppliedSettings(value: unknown): AppliedSettings | null {
  const record = toRecord(value)
  if (!record) return null
  const permissionMode = stringOrNull(record.permissionMode)
  return {
    model: stringOrNull(record.model),
    effort: stringOrNull(record.effort),
    ...(permissionMode ? { permissionMode } : {}),
    ultracode: booleanOrNull(record.ultracode),
    ultracodeRequested: booleanOrNull(record.ultracodeRequested),
    ultracodeAvailable: booleanOrNull(record.ultracodeAvailable),
    ultrathinkAvailable: booleanOrNull(record.ultrathinkAvailable),
  }
}

export function normalizeEvent(value: unknown): LiveEvent | null {
  const record = toRecord(value)
  if (!record) return null
  const event = toRecord(record.event)
  if (!event || typeof event.type !== 'string') return null
  return {
    t: numberValue(record.t) ?? 0,
    event: record.event as ReplayEvent,
  }
}

/** The usable sessions of a list answer or an `index` frame. */
export function normalizeSessionList(value: unknown): SessionMeta[] {
  return Array.isArray(value)
    ? value.map(normalizeSession).filter((session) => session !== null)
    : []
}
