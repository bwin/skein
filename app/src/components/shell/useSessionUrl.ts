import { useEffect, useRef } from 'react'
import { useSessionsStore } from '../../sessions'

const sessionParam = () =>
  new URLSearchParams(window.location.search).get('session')

/** Writes `?session=` without a new history entry; null removes it. */
function writeSessionParam(id: string | null): void {
  const url = new URL(window.location.href)
  if (id) url.searchParams.set('session', id)
  else url.searchParams.delete('session')
  if (url.href !== window.location.href) {
    window.history.replaceState(null, '', url)
  }
}

/** Keeps `?session=<id>` and the selected session the same, from either side. */
export function useSessionUrl(): void {
  const sessions = useSessionsStore((store) => store.sessions)
  const selectedId = useSessionsStore((store) => store.selectedId)
  const draft = useSessionsStore((store) => store.draft)
  const selectSession = useSessionsStore((store) => store.selectSession)
  const openDraft = useSessionsStore((store) => store.openDraft)
  const started = useRef(false)
  /** The id that the URL and the selection were last made to agree on. */
  const applied = useRef<string | null>(null)

  // The app opens on a fresh draft rather than the empty home pane. An explicit
  // ?session= wins and is restored by the effect below. This runs once: clearing
  // the selection later (the palette's close command) is an intentional empty
  // state, not a restart.
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (new URLSearchParams(window.location.search).has('session')) return
    if (!selectedId && !draft) openDraft()
  }, [draft, openDraft, selectedId])

  // Restore ?session=<id> once the on-disk index has arrived.
  useEffect(() => {
    if (!sessions.length) return
    const id = sessionParam()
    if (!id || applied.current === id) return
    applied.current = id
    if (sessions.some((item) => item.id === id)) void selectSession(id)
    else writeSessionParam(null)
  }, [sessions, selectSession])

  // Reflect the selection into the URL. An incoming ?session stays until the
  // restore effect has read it.
  useEffect(() => {
    if (!selectedId && !applied.current) return
    writeSessionParam(selectedId)
    // This selection is now the URL's state. Without this, an in-app selection
    // leaves `applied` null and deselecting cannot clear the URL.
    applied.current = selectedId
  }, [selectedId])

  // The history was navigated another way. Back to the address without a
  // session shows what `/` shows: the draft, the one that was left.
  useEffect(() => {
    const onPopState = () => {
      const id = sessionParam()
      if (!id) {
        applied.current = null
        openDraft()
      } else if (sessions.some((item) => item.id === id)) {
        applied.current = id
        void selectSession(id)
      } else {
        writeSessionParam(null)
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [sessions, selectSession, openDraft])
}
