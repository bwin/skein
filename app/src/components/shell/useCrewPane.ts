import { useEffect, useRef } from 'react'
import { useStoredFlag, useStoredWidth } from '../../layout'
import { useHoldPicker } from '../../ui/useHoldPicker'
import { usePeekablePane } from '../../ui/usePeekablePane'
import type { CrewItem } from '../CrewRail'

export const CREW_WIDTH = { initial: 300, min: 240, max: 520 }

interface CrewPaneOptions {
  items: CrewItem[]
  selectedTaskId: string | null
  onSelectTask: (taskId: string | null) => void
  /** There is a crew pane to show. Without it the chord does nothing. */
  available: boolean
  /**
   * Start closed whatever the stored preference says, until the user opens the
   * pane. Read on mount only. A session that is born in this view keeps the
   * single pane, so the transcript cannot jump when the first turn lands.
   */
  startClosed: boolean
}

/**
 * The crew pane: its stored state and width, and the Alt picker that numbers it
 * and shows a closed one for as long as the key is held.
 */
export function useCrewPane({
  items,
  selectedTaskId,
  onSelectTask,
  available,
  startClosed,
}: CrewPaneOptions) {
  const preference = useStoredFlag(
    'crewOpen',
    typeof window === 'undefined' ? true : window.innerWidth > 900,
  )
  const [width, setWidth, resetWidth] = useStoredWidth(
    'crewWidth',
    CREW_WIDTH.initial,
    CREW_WIDTH.min,
    CREW_WIDTH.max,
  )

  // Position 1 is the main session, then the rail's own order.
  const taskIds = [null, ...items.map((item) => item.task.taskId)]
  const { hold } = useHoldPicker({
    modifier: 'Alt',
    count: taskIds.length,
    current: taskIds.indexOf(selectedTaskId),
    onSelect: (index) => onSelectTask(taskIds[index]),
  })
  const pane = usePeekablePane(preference, { peek: hold.active, startClosed })

  // App owns the Ctrl/Cmd+Alt+B chord. Without a pane to toggle there is no
  // listener, and the chord does nothing.
  const toggleRef = useRef(pane.toggle)
  useEffect(() => {
    toggleRef.current = pane.toggle
  })
  useEffect(() => {
    if (!available) return
    const toggle = () => toggleRef.current()
    window.addEventListener('skein:toggle-crew', toggle)
    return () => window.removeEventListener('skein:toggle-crew', toggle)
  }, [available])

  return { ...pane, hold, width, setWidth, resetWidth }
}

export type CrewPaneState = ReturnType<typeof useCrewPane>
