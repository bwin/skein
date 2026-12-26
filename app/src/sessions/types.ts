// The records of the session store and the store's own shape.
import type { StoreApi } from 'zustand'
import type { EffortLevel } from '../../shared/effort.mjs'
import type { CompactionMetadata } from '../model/types'
import type { SessionStatus } from '../sessions'
import type { AppSettings } from '../settings'
import type { ReplayEvent } from '../types'
import type {
  McpConsentDecision,
  McpConsentMode,
  McpConsentOutcome,
  McpConsentRequest,
} from './mcp-types'
import type { CreateTimeKey } from './draft-values'
import type { SettingsPatch, StartSettingsMap } from './start-settings'

export type { SessionStatus }

export type SessionsConnection =
  | 'disconnected'
  | 'connecting'
  | 'open'
  | 'unsupported'

export interface SessionMeta {
  id: string
  title: string
  cwd: string
  project: string
  slug: string
  createdAt: number
  updatedAt: number
  costUsd: number | null
  agents: number
  model: string | null
  /** The effort of the last answer on disk, or the last applied one; absent when unknown. */
  effort?: string | null
  permissionMode: string | null
  isCurrent: boolean
  status: SessionStatus
}

export interface SessionState {
  sessionId: string
  status: SessionStatus
  processStatus: string
  revision: number
  updatedAt: number
  cwd: string | null
  permissionMode: string | null
  model: string | null
  /** The last effort the process applied, else the recorded one; absent when unknown. */
  effort?: string | null
  startedAt: number | null
  exitCode: number | null
  eventCount: number
  stopping: boolean
  requesting: boolean
  /** The CLI accepted initialize.perTaskStopAffordance for this process. */
  perTaskStop: boolean
  stderr: string[]
}

/** Response from stopping one background task/subagent. */
export interface StopTaskResult {
  ok: boolean
  taskId: string
  /** The CLI control response; `{}` on a successful stop. */
  response: Record<string, unknown>
}

export interface LiveEvent {
  /** Milliseconds since the source timeline began. */
  t: number
  event: ReplayEvent
}

export interface LoadedSession {
  events: LiveEvent[]
  loaded: boolean
  loading: boolean
  error: string | null
  truncated: boolean
  dropped: number
  /** Bumps only when the transcript model could change. */
  version: number
  /**
   * The key of the draft this session grew out of on this page; absent for
   * every other session. Read it with `instanceKey`.
   */
  instanceKey?: string
}

/** A new session that exists only in the renderer until its first prompt. */
export interface DraftSession {
  /**
   * The draft's React key, given when it is opened and kept by the session it
   * becomes (`instance-key.ts`).
   */
  key: string
  cwd: string
  permissionMode: string
  model: string
  effort: EffortLevel | ''
  /**
   * The fields the user has changed; absent when there is none. They are stored.
   * The others follow the settings page and the last folder.
   */
  touched?: readonly CreateTimeKey[]
  /**
   * Set when the session was created but its first prompt was not accepted.
   * The draft stays up with its text and attachments; retry sends to this
   * session instead of creating a duplicate. Editing a create-time value
   * clears it, because that session used the old values.
   */
  pendingSessionId?: string
}

/**
 * The one-shot draft → first-session handoff. Set atomically with the
 * promotion of a successfully sent draft; the session view uses the cwd
 * for the inert exiting sheet, then clears it. Never persisted, so reloads and
 * later selections cannot replay it.
 */
export interface FirstTurnHandoff {
  sessionId: string
  cwd: string
}

/** Applied (not requested) process settings from the CLI control channel. */
export interface AppliedSettings {
  model: string | null
  effort: string | null
  /** Left out by a process that has not reported one. */
  permissionMode?: string
  ultracode: boolean | null
  ultracodeRequested: boolean | null
  ultracodeAvailable: boolean | null
  ultrathinkAvailable: boolean | null
}

export interface SessionSettingsState {
  applied: AppliedSettings | null
  loading: boolean
  saving: boolean
  loaded: boolean
  error: string | null
  /** `startedAt` of the process that reported `applied`. */
  process?: number | null
  /** What a change asked for, while it is on its way (`saving`). */
  requested?: SettingsPatch
}

export type QueuedMessageState = 'queued' | 'sending' | 'failed'

/**
 * A prompt held in the renderer until the current turn's result. The CLI
 * accepts mid-turn writes but cannot confirm or retract them one by one, so
 * the app keeps the queue and only writes the next prompt when it is safe.
 */
export interface QueuedMessage {
  id: string
  text: string
  createdAt: number
  state: QueuedMessageState
  error?: string
  /** Attachment ids resolved by this server run; sent when the item drains. */
  attachments?: string[]
  /**
   * Held in the paused group at the bottom of the queue. The drain skips it;
   * resuming clears the flag and re-enqueues it behind the runnable rows.
   */
  paused?: boolean
}

export type CompactionPhase = 'requested' | 'working' | 'done' | 'failed'

/**
 * The transient compaction surface above the composer. The durable record is
 * the `system/compact_boundary` seam in the transcript; this only mirrors the
 * current manual request, the live boundary or an honest failure.
 */
export interface CompactionUiState {
  phase: CompactionPhase
  /** A manual `/compact` is held in the app queue, not written yet. */
  queued: boolean
  /** Wall-clock of the request, used to order reload reconciliation. */
  at: number
  /** Real boundary metadata; null before the boundary and on a failure. */
  metadata: CompactionMetadata | null
}

export interface SessionsStore {
  connection: SessionsConnection
  error: string | null
  sessions: SessionMeta[]
  states: Record<string, SessionState>
  loaded: Record<string, LoadedSession>
  /** App-side pending prompts, keyed by session. Never more than one sending. */
  queues: Record<string, QueuedMessage[]>
  /** Status line above the composer: a dropped queue, or waiting prompts. */
  queueNotices: Record<string, string>
  /** Manual / live compaction status above the composer, keyed by session. */
  compactions: Record<string, CompactionUiState>
  /** Applied model/effort per live session, read over the control channel. */
  sessionSettings: Record<string, SessionSettingsState>
  /**
   * Chosen before a session's process starts (decision 40). Stored per session
   * while none runs, and read when the session is shown.
   */
  startSettings: StartSettingsMap
  settings: AppSettings
  selectedId: string | null
  draft: DraftSession | null
  /** The draft that was left for a session; "New" goes on with it. */
  leftDraft: DraftSession | null
  /** One-shot promotion handoff; null outside the first successful send. */
  firstTurn: FirstTurnHandoff | null
  /** Bumped on every openDraft() so the view can refocus an existing draft. */
  draftFocus: number
  /** Project MCP consent awaiting an answer; renders the app-level sheet. */
  mcpConsent: McpConsentRequest | null
  defaultCwd: string
  lastCwd: string
  filter: string
  connect: () => void
  refreshIndex: () => Promise<void>
  selectSession: (id: string) => Promise<void>
  clearSelection: () => void
  send: (id: string, text: string, attachments?: string[]) => Promise<boolean>
  interrupt: (id: string) => Promise<boolean>
  /** Stop one subagent/background task; the parent turn keeps running. */
  stopTask: (id: string, taskId: string) => Promise<StopTaskResult | null>
  /** Interrupt the running turn and drop every app-side queued prompt. */
  stopAll: (id: string) => Promise<boolean>
  /** Read `get_settings.applied` for a live session. */
  getSessionSettings: (id: string) => Promise<AppliedSettings | null>
  /**
   * Change the settings of a running process (a blank effort clears it) and
   * store what it reports. Refused while another change is on its way.
   */
  changeSessionSettings: (
    id: string,
    patch: SettingsPatch,
  ) => Promise<AppliedSettings | null>
  /** Choose for the send that starts the process; blank takes it back. */
  setStartSettings: (id: string, patch: SettingsPatch) => void
  cancelQueued: (id: string, itemId: string) => boolean
  retryQueued: (id: string, itemId: string) => Promise<void>
  /** Hold a queued row at the bottom of the paused group. */
  pauseQueued: (id: string, itemId: string) => boolean
  /** Clear paused, move to the runnable bottom and trigger the drain. */
  resumeQueued: (id: string, itemId: string) => boolean
  /** Add a prompt directly to the paused group; never sends. */
  queuePaused: (id: string, text: string, attachments?: string[]) => boolean
  /** Edit a paused row in place; the paused flag and group order stay. */
  updatePausedQueued: (
    id: string,
    itemId: string,
    text: string,
  ) => boolean
  reorderQueued: (
    id: string,
    itemId: string,
    beforeItemId: string | null,
  ) => boolean
  steerQueued: (id: string, itemId: string) => boolean
  editQueued: (id: string, itemId: string) => string | null
  stop: (id: string) => Promise<boolean>
  clearError: () => void
  setFilter: (filter: string) => void
  openDraft: () => void
  closeDraft: () => void
  dismissFirstTurn: () => void
  updateDraft: (patch: Partial<DraftSession>) => void
  updateSettings: (settings: AppSettings) => void
  /** Inspect the project file and open the sheet unless a stored approval matches. */
  ensureMcpConsent: (
    cwd: string,
    mode: McpConsentMode,
  ) => Promise<McpConsentOutcome>
  /** Answer the open sheet. Approved non-empty subsets persist app-side. */
  resolveMcpConsent: (decision: McpConsentDecision) => void
  submitDraft: (
    text: string,
    attachmentIds?: string[],
  ) => Promise<boolean>
}

/**
 * Read and write access to the store. The modules of this folder take it as
 * their first argument, so only `store.ts` knows the store itself.
 */
export type SessionsApi = StoreApi<SessionsStore>
