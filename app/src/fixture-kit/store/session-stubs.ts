// Session actions of a fixture page. A send never starts a process: the prompt
// shows up, the session looks busy, and a scenario step brings the answer.
import { useModelsStore } from '../../models'
import { displayAttachments } from '../../attachments'
import { insertRunnableItem } from '../../queue-order'
import { useSessionsStore, type AppliedSettings } from '../../sessions'
import { leaveDraft } from '../../sessions/draft-values'
import { keepQueueWaiting, newQueueItem, setQueueNotice } from '../../sessions/queue'
import { addQueuedRow } from '../../sessions/queue-rows'
import { MODEL, loadedSession } from '../workspace'
import {
  clearCompaction,
  dismissCompaction,
  failCompaction,
  isCompactPrompt,
  requestCompaction,
} from './compaction'
import { dropQueue } from './queue-stubs'
import {
  appendEvents,
  localId,
  patchState,
  sessionsState,
  without,
  type SessionsState,
} from './state'

export const CREATE_REFUSED = 'storybook harness · creating a session is local-only'

/** Store what the process would report, and drop the pre-start choice. */
function applySettings(id: string, applied: AppliedSettings | null): void {
  useSessionsStore.setState((state) => ({
    startSettings: without(state.startSettings, id),
    sessionSettings: {
      ...state.sessionSettings,
      [id]: { applied, loading: false, saving: false, loaded: true, error: null },
    },
  }))
}

/** The CLI answers an alias with its full id. */
function fullModelId(name: string): string {
  const entry = useModelsStore
    .getState()
    .catalog?.models.find((model) => model.alias === name)
  return entry?.id || name
}

/** A prompt held in the queue. Its id is counted, so a scenario replays with the same ids. */
function enqueue(id: string, text: string, attachments: string[]): void {
  const item = { ...newQueueItem(text, attachments), id: localId('queued') }
  useSessionsStore.setState((state) => ({
    queues: {
      ...state.queues,
      [id]: insertRunnableItem(state.queues[id] ?? [], item),
    },
  }))
  setQueueNotice(useSessionsStore, id, '')
  addQueuedRow(useSessionsStore, id, item)
  if (isCompactPrompt(text)) requestCompaction(id, true)
}

export const sessionStubs = {
  // "Try again" on an offline page: the server is back at once. No request.
  connect: () => {
    if (sessionsState().connection === 'unsupported') {
      useSessionsStore.setState({ connection: 'open' })
    }
  },
  refreshIndex: async () => {},

  selectSession: async (id) => {
    useSessionsStore.setState((state) => ({
      ...leaveDraft(state),
      selectedId: id,
      firstTurn: null,
      error: null,
      loaded: state.loaded[id]
        ? state.loaded
        : { ...state.loaded, [id]: loadedSession() },
    }))
  },

  send: async (id, text, attachments = []) => {
    // Text, or at least one file; whitespace alone is no text.
    const prompt = text.trim() ? text : ''
    if (!prompt && attachments.length === 0) return false
    dismissCompaction(id)
    const { states, queues } = sessionsState()
    const busy = states[id]?.requesting === true || states[id]?.status === 'working'
    if (busy || (queues[id]?.length ?? 0) > 0) {
      enqueue(id, prompt, attachments)
      return true
    }
    appendEvents(id, [
      {
        type: 'user',
        uuid: localId('sent'),
        parent_tool_use_id: null,
        session_id: id,
        skein_local: true,
        message: {
          role: 'user',
          content: prompt ? [{ type: 'text', text: prompt }] : [],
        },
        ...(attachments.length > 0
          ? {
              skein_attachment_count: attachments.length,
              skein_attachments: displayAttachments(attachments),
            }
          : {}),
      },
    ])
    patchState(id, {
      status: 'working',
      processStatus: 'requesting',
      requesting: true,
      stopping: false,
    })
    if (isCompactPrompt(text)) requestCompaction(id, false)
    useSessionsStore.setState({ error: null })
    return true
  },

  interrupt: async (id) => {
    patchState(id, {
      status: 'active',
      processStatus: 'idle',
      requesting: false,
      stopping: false,
    })
    return true
  },

  stopTask: async (id, taskId) => {
    appendEvents(id, [
      {
        type: 'system',
        subtype: 'task_updated',
        task_id: taskId,
        patch: { status: 'stopped', end_time: Date.now() },
      },
    ])
    return { ok: true, taskId, response: {} }
  },

  stopAll: async (id) => {
    dropQueue(id, 'dropped')
    patchState(id, {
      status: 'active',
      processStatus: 'idle',
      requesting: false,
      stopping: false,
    })
    failCompaction(id)
    return true
  },

  stop: async (id) => {
    keepQueueWaiting(useSessionsStore, id)
    patchState(id, {
      status: 'exited',
      processStatus: 'exited',
      requesting: false,
      stopping: false,
      exitCode: 0,
    })
    clearCompaction(id)
    return true
  },

  getSessionSettings: async (id) => {
    const applied = sessionsState().sessionSettings[id]?.applied ?? null
    applySettings(id, applied)
    return applied
  },

  changeSessionSettings: async (id, patch) => {
    const { sessionSettings, states } = sessionsState()
    const previous = sessionSettings[id]?.applied
    const applied: AppliedSettings = {
      model: MODEL,
      ultracode: false,
      ultracodeRequested: false,
      ultracodeAvailable: true,
      ultrathinkAvailable: true,
      ...previous,
      effort: patch.effort ?? previous?.effort ?? '',
    }
    if (patch.model) applied.model = fullModelId(patch.model)
    applySettings(id, applied)
    patchState(id, {
      model: applied.model ?? null,
      permissionMode: patch.permissionMode || (states[id]?.permissionMode ?? null),
    })
    return applied
  },

  // No project file to inspect: nothing needs consent. A sheet a scenario
  // seeded closes on any answer; the real action waits for its own request.
  ensureMcpConsent: async () => null,
  resolveMcpConsent: () => useSessionsStore.setState({ mcpConsent: null }),

  submitDraft: async () => {
    useSessionsStore.setState({ error: CREATE_REFUSED })
    return false
  },
} satisfies Partial<SessionsState>
