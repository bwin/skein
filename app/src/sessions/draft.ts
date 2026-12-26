// A new session before it exists: the draft, and the first prompt that
// creates the session, sends and promotes the draft to it.
import { sessionsApi } from '../../shared/routes.mjs'
import { loadTray } from '../attachment-tray'
import { emptyTray } from '../tray-uploads'
import { DRAFT_SCOPE, dropText, rememberCwd } from './composer-text'
import { errorMessage, fetchJson, postJson } from './connection'
import { postWithConsent } from './consent-post'
import { followDefaults, patchDraft, storedDraft, withPendingSession } from './draft-values'
import { deleteFiles } from './file-removal'
import { emptyLoaded, upsertSession, withState } from './history'
import { withInstanceKey } from './instance-key'
import { consentGate } from './mcp-consent'
import { normalizeSession, normalizeSessionList, normalizeState } from './normalize'
import { optimisticPrompt } from './optimistic'
import { normalizeAttachmentIds } from './queue'
import { postSend } from './send'
import { filesOnTheirWay } from './sent-files'
import type {
  DraftSession,
  SessionMeta,
  SessionsApi,
  SessionsStore,
  SessionState,
} from './types'
import { patchUnsent } from './unsent-record'

/**
 * POST the create. The project gate runs before it and re-opens once on a stale
 * answer; cancelling leaves the draft untouched.
 */
function requestSession(
  api: SessionsApi,
  draft: DraftSession,
  cwd: string,
): Promise<Record<string, unknown> | 'cancelled'> {
  const createBody = {
    cwd,
    permissionMode: draft.permissionMode,
    // Keep both create-time keys present even when blank. The server treats
    // an empty model/effort as the CLI default, and a stable shape makes the
    // first-send payload auditable.
    model: draft.model.trim(),
    effort: draft.effort,
  }
  return postWithConsent(consentGate(api, cwd, 'create'), (mcpConsent) =>
    postJson(sessionsApi.list(), { ...createBody, mcpConsent }),
  )
}

/**
 * Add the created session without selecting it: the draft stays up until the
 * first prompt has been accepted, so a failure leaves the draft and its text.
 */
function adoptCreated(
  api: SessionsApi,
  cwd: string,
  data: Record<string, unknown>,
): SessionMeta {
  const created = normalizeSession(data.session)
  if (!created) throw new Error('Create returned no session.')
  const state = normalizeState(data.state)
  rememberCwd(cwd)
  api.setState((store) => ({
    sessions: upsertSession(store.sessions, created),
    states: withState(store.states, created.id, state),
    loaded: { ...store.loaded, [created.id]: { ...emptyLoaded(), loaded: true } },
    lastCwd: cwd,
  }))
  return created
}

/**
 * Change the draft that sent a prompt, also when the user has left it meanwhile.
 * A newer draft is another draft and is left alone.
 */
function changeDraft(
  api: SessionsApi,
  key: string,
  change: (draft: DraftSession) => DraftSession,
): void {
  api.setState(({ draft, leftDraft }) => {
    if (draft?.key === key) return { draft: change(draft) }
    return leftDraft?.key === key ? { leftDraft: change(leftDraft) } : {}
  })
}

/**
 * The session a refused first prompt has created. After a reload the list may
 * not be there yet, and the session may be gone; then there is none.
 */
async function pendingSession(
  api: SessionsApi,
  id: string | undefined,
): Promise<SessionMeta | undefined> {
  if (!id) return undefined
  const listed = () => api.getState().sessions.find((item) => item.id === id)
  if (listed()) return listed()
  const { sessions } = await fetchJson(sessionsApi.list())
  api.setState({ sessions: normalizeSessionList(sessions) })
  return listed()
}

async function submitDraft(
  api: SessionsApi,
  text: string,
  attachmentIds?: string[],
): Promise<boolean> {
  const { draft } = api.getState()
  const prompt = text.trim()
  const cwd = draft?.cwd.trim() ?? ''
  const attachments = normalizeAttachmentIds(attachmentIds)
  const nothingToSend = !prompt && attachments.length === 0
  if (!draft || !cwd || nothingToSend) return false

  api.setState({ error: null })

  // Discarding the draft from here on must not delete what is being sent.
  const answered = filesOnTheirWay(attachments)
  let id: string
  try {
    // A previous attempt may have created the session but failed to accept the
    // prompt. Reuse it so retry cannot create a duplicate.
    let meta = await pendingSession(api, draft.pendingSessionId)
    if (!meta) {
      const data = await requestSession(api, draft, cwd)
      if (data === 'cancelled') {
        answered(true)
        return false
      }
      meta = adoptCreated(api, cwd, data)
      // From now on the draft stands for this session, also after a reload.
      const created = meta.id
      changeDraft(api, draft.key, (current) => withPendingSession(current, created))
    }
    id = meta.id
  } catch (error) {
    answered(true)
    api.setState({ error: errorMessage(error) })
    return false
  }

  const optimistic = optimisticPrompt(api, id, prompt, attachments)
  try {
    // The create has started the process. If it ended before a retry, this
    // send starts it again, with the same choices. Until the prompt is accepted
    // the draft stays up with its text and attachments.
    const data = await postSend(
      api,
      id,
      { text: prompt, attachments },
      optimistic.show,
      draft,
    )
    if (data === 'cancelled') {
      optimistic.withdraw()
      return false
    }
    promote(api, draft, id, cwd, normalizeState(data.state))
    return true
  } catch (error) {
    // If the draft was left meanwhile, nothing opens: the user stays where they
    // are, and the error is shown.
    optimistic.withdraw()
    api.setState({ error: errorMessage(error) })
    return false
  } finally {
    // `postSend` has noted which files may have arrived.
    answered(true)
  }
}

/**
 * The first prompt is accepted, wherever the user is now. Only the draft that
 * sent it becomes the session on screen; if it was left meanwhile, the session
 * is in the list and the user stays where they are.
 */
function promote(
  api: SessionsApi,
  { key }: DraftSession,
  id: string,
  cwd: string,
  state: SessionState | null,
): void {
  const { draft, leftDraft } = api.getState()
  const shown = draft?.key === key
  // The text and the files are cleared by the composer that handed them over.
  if (shown || leftDraft?.key === key) clearStoredDraft()
  api.setState((store) =>
    shown
      ? {
          selectedId: id,
          draft: null,
          leftDraft: null,
          loaded: withInstanceKey(store.loaded, id, key),
          // Only a fully accepted first prompt promotes with the handoff. A
          // create or send failure never sets it.
          firstTurn: { sessionId: id, cwd },
          states: withState(store.states, id, state),
          error: null,
        }
      : {
          leftDraft: store.leftDraft?.key === key ? null : store.leftDraft,
          states: withState(store.states, id, state),
        },
  )
}

const clearStoredDraft = () =>
  patchUnsent(DRAFT_SCOPE, { start: undefined, pendingSessionId: undefined })

/** Nothing of the draft is left: its text, its files and its record. */
function discardDraft(api: SessionsApi): void {
  loadTray(DRAFT_SCOPE)
  const files = emptyTray(DRAFT_SCOPE)
  dropText(DRAFT_SCOPE)
  clearStoredDraft()
  api.setState({
    selectedId: null,
    draft: null,
    leftDraft: null,
    firstTurn: null,
    error: null,
  })
  deleteFiles(api, files)
}

export function draftActions(
  api: SessionsApi,
): Pick<
  SessionsStore,
  'openDraft' | 'closeDraft' | 'updateDraft' | 'submitDraft' | 'dismissFirstTurn'
> {
  return {
    openDraft: () =>
      api.setState((state) => ({
        selectedId: null,
        firstTurn: null,
        error: null,
        draftFocus: state.draftFocus + 1,
        draft:
          state.draft ??
          (state.leftDraft ? followDefaults(state.leftDraft, state) : storedDraft(state)),
        leftDraft: null,
      })),
    closeDraft: () => discardDraft(api),
    updateDraft: (patch) =>
      api.setState((state) =>
        state.draft ? { draft: patchDraft(state.draft, patch) } : {},
      ),
    submitDraft: (text, attachmentIds) => submitDraft(api, text, attachmentIds),
    dismissFirstTurn: () => api.setState({ firstTurn: null }),
  }
}
