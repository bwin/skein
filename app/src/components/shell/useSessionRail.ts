import { useEffect, useMemo, useState } from 'react'
import { useStoredFlag, useStoredWidth } from '../../layout'
import { useSessionsStore, visibleSessions } from '../../sessions'
import { useHoldPicker } from '../../ui/useHoldPicker'
import { usePeekablePane, type StoredFlag } from '../../ui/usePeekablePane'

export const RAIL_WIDTH = { initial: 300, min: 220, max: 480 }

/** At this width and below the rail is a drawer over the page, not a column. */
const DRAWER_MAX_WIDTH = 1100

const isDrawer = () => window.innerWidth <= DRAWER_MAX_WIDTH

/**
 * Whether the rail is open. The stored preference is the column's. A drawer
 * covers the page, so it starts closed and closes again after a choice; that
 * says nothing about the column and is kept in memory.
 */
function useRailFlag(): StoredFlag {
  const [column, storeColumn] = useStoredFlag('railOpen', true)
  /** Null while the rail follows the preference. */
  const [drawer, setDrawer] = useState(() => (isDrawer() ? false : null))
  const setOpen = (next: boolean) => {
    if (isDrawer()) {
      setDrawer(next)
      return
    }
    setDrawer(null)
    storeColumn(next)
  }
  return [drawer ?? column, setOpen]
}

/**
 * The session rail: its stored state and width, and the Ctrl picker that numbers
 * it and shows a closed one for as long as the key is held.
 */
export function useSessionRail() {
  const sessions = useSessionsStore((store) => store.sessions)
  const filter = useSessionsStore((store) => store.filter)
  const selectedId = useSessionsStore((store) => store.selectedId)
  const selectSession = useSessionsStore((store) => store.selectSession)
  const visible = useMemo(
    () => visibleSessions(sessions, filter),
    [filter, sessions],
  )

  const preference = useRailFlag()
  const [width, setWidth, resetWidth] = useStoredWidth(
    'railWidth',
    RAIL_WIDTH.initial,
    RAIL_WIDTH.min,
    RAIL_WIDTH.max,
  )

  const { hold, cancel, suppress } = useHoldPicker({
    modifier: 'Control',
    count: visible.length,
    current: visible.findIndex((session) => session.id === selectedId),
    onSelect: (index) => void selectSession(visible[index].id),
  })
  const pane = usePeekablePane(preference, { peek: hold.active })

  // Ctrl+Space dictates while Ctrl stays down; the numbers must not show.
  useEffect(() => {
    const onDictationStart = (event: Event) => {
      if ((event as CustomEvent<{ ctrl?: boolean }>).detail?.ctrl) suppress()
    }
    window.addEventListener('skein:dictation-start', onDictationStart)
    return () =>
      window.removeEventListener('skein:dictation-start', onDictationStart)
  }, [suppress])

  return {
    ...pane,
    hold,
    cancelHold: cancel,
    width,
    setWidth,
    resetWidth,
    /** Opening something closes the drawer; a column stays. */
    closeDrawer: () => {
      if (isDrawer()) pane.setOpen(false)
    },
  }
}
