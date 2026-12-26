import { useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { EMPTY_MODEL } from '../../model'
import { DRAFT_SCOPE, useSessionsStore } from '../../sessions'
import type { DraftSession, LoadedSession, SessionMeta } from '../../sessions'
import { DRAFT_SESSION_WORD } from '../../status'
import type { ShownSession } from './shown-session'
import { useOfflineNotice } from './useOfflineNotice'

const NOTHING_LOADED: LoadedSession = {
  events: [],
  loaded: true,
  loading: false,
  error: null,
  truncated: false,
  dropped: 0,
  version: 0,
}

/** The draft in the shape of a session. It is not in the store and has no process. */
function draftMeta(draft: DraftSession, starting: boolean): SessionMeta {
  return {
    id: DRAFT_SCOPE,
    title: 'New session',
    cwd: draft.cwd,
    project: '',
    slug: '',
    createdAt: 0,
    updatedAt: 0,
    costUsd: null,
    agents: 0,
    // Nothing has been applied yet; what is chosen is in `startChoices`.
    model: null,
    permissionMode: null,
    isCurrent: true,
    status: starting ? 'starting' : 'idle',
  }
}

/**
 * The open draft as a session the shell can show; null without one. Nothing
 * talks to the server until the first prompt is sent. The session that prompt
 * creates goes on under the same key.
 */
export function useDraftSession(
  promptRef: RefObject<HTMLTextAreaElement>,
): (ShownSession & { key: string }) | null {
  const draft = useSessionsStore((store) => store.draft)
  const draftFocus = useSessionsStore((store) => store.draftFocus)
  const updateDraft = useSessionsStore((store) => store.updateDraft)
  const submitDraft = useSessionsStore((store) => store.submitDraft)
  const closeDraft = useSessionsStore((store) => store.closeDraft)
  const offline = useOfflineNotice()

  const cwdRef = useRef<HTMLInputElement>(null)
  /** The key of the draft whose first prompt is on its way. */
  const [startingKey, setStartingKey] = useState<string | null>(null)
  const startingRef = useRef<string | null>(null)

  const key = draft?.key ?? null
  const hasCwd = Boolean(draft?.cwd.trim())
  const hasCwdRef = useRef(hasCwd)
  hasCwdRef.current = hasCwd

  // A draft that opens, or is asked for again, takes the focus. Typing in its
  // fields must not move it.
  useEffect(() => {
    if (key === null) return
    const target = hasCwdRef.current ? promptRef.current : cwdRef.current
    target?.focus()
  }, [draftFocus, key, promptRef])

  // What the draft knows, on the title's tooltip as a session's facts are. The
  // session a refused first prompt created already has an id.
  const pendingId = draft?.pendingSessionId
  const titleFacts = useMemo(
    () => [
      pendingId || 'no session id',
      draft?.cwd.trim() || 'no working directory',
      'first send starts claude',
    ],
    [pendingId, draft?.cwd],
  )

  if (!draft || key === null) return null
  const starting = startingKey === key

  const onSend = async (text: string, attachmentIds: string[]) => {
    if (startingRef.current === key) return false
    startingRef.current = key
    setStartingKey(key)
    try {
      const ok = await submitDraft(text, attachmentIds)
      if (!ok) requestAnimationFrame(() => promptRef.current?.focus())
      return ok
    } finally {
      if (startingRef.current === key) startingRef.current = null
      setStartingKey((current) => (current === key ? null : current))
    }
  }

  return {
    key,
    session: draftMeta(draft, starting),
    loaded: NOTHING_LOADED,
    state: undefined,
    model: EMPTY_MODEL,
    statusWord: starting ? undefined : DRAFT_SESSION_WORD,
    titleFacts,
    onDiscard: closeDraft,
    hasCrew: false,
    intro: {
      cwd: draft.cwd,
      cwdRef,
      onCwdChange: (cwd) => updateDraft({ cwd }),
      offline,
    },
    prompt: {
      onSend,
      blockedBy: hasCwd ? null : 'Set a working directory first',
    },
    canQueue: false,
    canStop: false,
    startChoices: { chosen: draft, onChange: updateDraft },
  }
}
