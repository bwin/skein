// What the storybook puts into the session store: four sessions, their states,
// the loaded transcripts, queues, settings and the draft.
import type {
  DraftSession,
  LoadedSession,
  QueuedMessage,
  SessionMeta,
  SessionSettingsState,
  SessionState,
} from '../../sessions'
import type { AppSettings } from '../../settings'
import { MODEL, REPO, loadedSession, sessionMeta, sessionState } from '../workspace'
import { SB_LIVE_EVENTS, SB_QUEUED_ONE, SB_QUEUED_TWO } from './audit-queue'
import { SB_SESSION_ID } from './audit-session'

export const SB_DOCS_SESSION_ID = 'sbx-docs-build'
export const SB_RELEASE_SESSION_ID = 'sbx-release-trace'
export const SB_PALETTE_SESSION_ID = 'sbx-palette-polish'

export const SB_PRIMARY_SESSION: SessionMeta = sessionMeta({
  id: SB_SESSION_ID,
  title: 'Audit exporter dead branches',
  status: 'active',
  costUsd: 0.234,
  agents: 1,
  minutesAgo: 2,
})

export const SB_SESSIONS: SessionMeta[] = [
  SB_PRIMARY_SESSION,
  sessionMeta({
    id: SB_DOCS_SESSION_ID,
    title: 'Check the docs build',
    status: 'idle',
    costUsd: 0.077,
    minutesAgo: 26,
    isCurrent: false,
  }),
  sessionMeta({
    id: SB_RELEASE_SESSION_ID,
    title: 'Trace the release script',
    status: 'exited',
    costUsd: 0.18,
    minutesAgo: 18 * 60,
    isCurrent: false,
  }),
  sessionMeta({
    id: SB_PALETTE_SESSION_ID,
    title: 'Polish the command palette',
    status: 'error',
    costUsd: 0.051,
    minutesAgo: 2 * 60,
    isCurrent: false,
  }),
]

export const SB_STATES: Record<string, SessionState> = {
  [SB_SESSION_ID]: sessionState(SB_SESSION_ID, 'active', {
    eventCount: SB_LIVE_EVENTS.length,
  }),
  [SB_DOCS_SESSION_ID]: sessionState(SB_DOCS_SESSION_ID, 'idle', {
    startedAt: null,
    eventCount: 12,
  }),
  [SB_RELEASE_SESSION_ID]: sessionState(SB_RELEASE_SESSION_ID, 'exited', {
    eventCount: 18,
    exitCode: 0,
  }),
  [SB_PALETTE_SESSION_ID]: sessionState(SB_PALETTE_SESSION_ID, 'error', {
    eventCount: 9,
    exitCode: 1,
    stderr: ['synthetic fixture: the palette session failed to attach'],
  }),
}

export const SB_LOADED: Record<string, LoadedSession> = {
  [SB_SESSION_ID]: loadedSession({ events: SB_LIVE_EVENTS, version: 12 }),
  [SB_DOCS_SESSION_ID]: loadedSession({ version: 3 }),
  [SB_RELEASE_SESSION_ID]: loadedSession({ version: 2 }),
  [SB_PALETTE_SESSION_ID]: loadedSession({
    error: 'Failed to read the palette session.',
  }),
}

export const SB_QUEUES: Record<string, QueuedMessage[]> = {
  [SB_SESSION_ID]: [SB_QUEUED_ONE, SB_QUEUED_TWO],
}

export const SB_SETTINGS: AppSettings = {
  defaultCwd: REPO,
  defaultModel: 'sonnet',
  defaultPermissionMode: 'acceptEdits',
  defaultEffort: 'high',
  sendShortcut: 'ctrl-enter',
  wideMinimap: false,
  minimapScale: 0.045,
  minimapMap: 'density',
  minimapTurns: 'hover',
  transcriptWidthRem: 58.75,
  composerWidthRem: 47.5,
  queueVisibleRows: 5,
}

export const SB_SESSION_SETTINGS: Record<string, SessionSettingsState> = {
  [SB_SESSION_ID]: {
    applied: {
      model: MODEL,
      effort: 'high',
      ultracode: false,
      ultracodeRequested: false,
      ultracodeAvailable: true,
      ultrathinkAvailable: true,
    },
    loading: false,
    saving: false,
    loaded: true,
    error: null,
  },
}

export const SB_DRAFT: DraftSession = {
  key: 'draft-specimen',
  cwd: REPO,
  permissionMode: 'acceptEdits',
  model: 'sonnet',
  effort: 'high',
}
