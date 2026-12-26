// The session store and what the app reads from it. The parts live in
// `./sessions/`; import them from here.
import { useEffect } from 'react'
import {
  EFFORT_BLANK_LABEL_SESSION,
  EFFORT_LEVELS as SHARED_EFFORT_LEVELS,
  effortOptions,
  type EffortLevel,
} from '../shared/effort.mjs'
import { useSessionsStore } from './sessions/store'

export type { EffortLevel }
export type {
  McpConsentDecision,
  McpConsentInspection,
  McpConsentMode,
  McpConsentOutcome,
  McpConsentRequest,
  McpConsentSelection,
  McpServerInfo,
  McpServerTransport,
} from './sessions/mcp-types'
export type {
  AppliedSettings,
  CompactionPhase,
  CompactionUiState,
  DraftSession,
  FirstTurnHandoff,
  LiveEvent,
  LoadedSession,
  QueuedMessage,
  QueuedMessageState,
  SessionMeta,
  SessionsConnection,
  SessionSettingsState,
  SessionState,
  StopTaskResult,
} from './sessions/types'
// Declared here, not in `./sessions/types`: `status.test.mjs` reads the union
// from this file's text.
export type SessionStatus =
  | 'idle'
  | 'starting'
  | 'active'
  | 'working'
  | 'exited'
  | 'error'

export {
  DRAFT_SCOPE,
  readComposerDraft,
  writeComposerDraft,
} from './sessions/composer-text'
export { mergeEvents } from './sessions/history'
export { instanceKey } from './sessions/instance-key'
export {
  normalizeAppliedSettings,
  normalizeMcpConsent,
  normalizeSession,
} from './sessions/normalize'
export {
  compareSessions,
  matchesSessionQuery,
  sortSessions,
  visibleSessions,
} from './sessions/rail-order'
export { summarizeSession } from './sessions/summary'
export { useSessionsStore }

export const EFFORT_LEVELS: EffortLevel[] = [...SHARED_EFFORT_LEVELS]

/** Blank is the CLI default and must omit `--effort`. */
export const EFFORT_OPTIONS: { value: EffortLevel | ''; label: string }[] =
  effortOptions(EFFORT_BLANK_LABEL_SESSION)

/** Connect once per browser page; the rail and session view share one stream. */
export function useSessionsConnection() {
  const connect = useSessionsStore((state) => state.connect)
  const refreshIndex = useSessionsStore((state) => state.refreshIndex)

  useEffect(() => {
    connect()
    void refreshIndex()
  }, [connect, refreshIndex])
}
