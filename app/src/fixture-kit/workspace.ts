// The workspace every fixture session lives in, and builders for the store
// records of a session.
import type {
  LoadedSession,
  SessionMeta,
  SessionState,
  SessionStatus,
} from '../sessions'
import { emptyLoaded } from '../sessions/history'
import { FIXTURE_NOW, minutesAgo } from './clock'

export const REPO = 'C:\\work\\orchard'
export const PROJECT = 'orchard'
export const SLUG = 'c--work-orchard'
export const MODEL = 'claude-opus-4-6'

/** The process of a live fixture session started five minutes ago. */
export const STARTED_AT = minutesAgo(5)

export interface SessionMetaInput {
  id: string
  title: string
  status?: SessionStatus
  costUsd?: number | null
  agents?: number
  minutesAgo?: number
  isCurrent?: boolean
}

export function sessionMeta(input: SessionMetaInput): SessionMeta {
  return {
    id: input.id,
    title: input.title,
    cwd: REPO,
    project: PROJECT,
    slug: SLUG,
    createdAt: FIXTURE_NOW - 86_400_000,
    updatedAt: minutesAgo(input.minutesAgo ?? 3),
    costUsd: input.costUsd ?? null,
    agents: input.agents ?? 0,
    model: MODEL,
    permissionMode: 'acceptEdits',
    isCurrent: input.isCurrent ?? true,
    status: input.status ?? 'active',
  }
}

export function sessionState(
  sessionId: string,
  status: SessionStatus,
  overrides: Partial<SessionState> = {},
): SessionState {
  return {
    sessionId,
    status,
    processStatus: status === 'working' ? 'requesting' : 'idle',
    revision: 4,
    updatedAt: FIXTURE_NOW,
    cwd: REPO,
    permissionMode: 'acceptEdits',
    model: MODEL,
    startedAt: STARTED_AT,
    exitCode: null,
    eventCount: 0,
    stopping: false,
    requesting: false,
    perTaskStop: true,
    stderr: [],
    ...overrides,
  }
}

/** A loaded session of a fixture page: loaded at once, as if its history had arrived. */
export function loadedSession(
  overrides: Partial<LoadedSession> = {},
): LoadedSession {
  return { ...emptyLoaded(), loaded: true, version: 1, ...overrides }
}
