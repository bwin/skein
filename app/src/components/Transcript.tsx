import { memo, useEffect, useRef, type ReactNode } from 'react'
import type { Entry, ReplayModel, TurnFooter } from '../model'
import { installStickyBlockHeaders } from '../sticky-block-headers'
import { EntryList } from './transcript/EntryList'
import { useTurnReveal } from './transcript/turn-reveal'
import { EmptyState, type EmptyStateProps } from './ui/EmptyState'

export { EntryList } from './transcript/EntryList'
export { TaskCard } from './transcript/TaskCard'
export { TaskPrompt } from './transcript/TaskPrompt'
export { TextEntryView } from './transcript/TextEntryView'
export { ToolRow } from './transcript/ToolRow'
export { TurnFooterView } from './transcript/TurnFooterView'

/** What an empty transcript says. Keep the object stable: `Transcript` is memoised. */
export type TranscriptEmpty = Omit<EmptyStateProps, 'density'>

interface TranscriptProps {
  model: ReplayModel
  onFocus: (taskId: string) => void
  /** Content of the empty state; wins over `emptyTitle` and `emptyNote`. */
  empty?: TranscriptEmpty
  emptyTitle?: string
  emptyNote?: string
  /** Mock gallery: start this branch expanded. Live sessions omit it. */
  initialExpandedTaskUseId?: string
  /** Turn footers for the rendered entries; omit when the source has none. */
  footers?: TurnFooter[]
  /** Entries to render. Defaults to the model's root transcript. */
  entries?: Entry[]
  /**
   * Depth of the agent whose transcript this is: 0, the default, for the main
   * session, `task.spawnDepth` for a subagent. Its own subagents render as
   * cards, deeper ones as rollup rows.
   */
  baseDepth?: number
  /**
   * Content rendered inside the entry list before `entries`, without a turn or
   * footer. Branches use it for the child's task prompt.
   */
  leading?: ReactNode
  /**
   * Content rendered inside the entry list after every entry, without a turn
   * or footer. The manual compaction seam uses it while it waits for the
   * durable boundary.
   */
  trailing?: ReactNode
}

export const Transcript = memo(function Transcript({
  model,
  onFocus,
  empty,
  emptyTitle = 'No transcript blocks at this point.',
  emptyNote = 'Play or step the replay to advance the capture.',
  initialExpandedTaskUseId,
  footers,
  entries = model.entries,
  baseDepth,
  leading,
  trailing,
}: TranscriptProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const reveal = useTurnReveal(rootRef)
  const isEmpty = entries.length === 0
  const bare = isEmpty && (leading ?? null) === null && (trailing ?? null) === null

  // One sticky-header manager per transcript scroller. It sees the main and
  // branch scrollers, plus a branch's leading hand-back, because it scans the
  // whole scroller rather than only this component's root. It watches the
  // scroller itself, so new entries need no new manager.
  useEffect(() => {
    const scroller = rootRef.current?.closest<HTMLElement>('.transcript-scroll')
    if (!scroller) return
    return installStickyBlockHeaders(scroller)
  }, [bare])

  const emptyState = isEmpty ? (
    <EmptyState {...(empty ?? { title: emptyTitle, note: emptyNote })} />
  ) : null
  if (bare) return emptyState

  // A branch prompt is transcript content even when the child file has no
  // blocks: the same list holds it before and after the first block arrives.
  return (
    <div
      className="transcript"
      data-mm-part="transcript"
      ref={rootRef}
      {...reveal}
    >
      <EntryList
        entries={entries}
        model={model}
        onFocus={onFocus}
        initialExpandedTaskUseId={initialExpandedTaskUseId}
        footers={footers}
        baseDepth={baseDepth}
        leading={leading}
        trailing={trailing}
      />
      {emptyState}
    </div>
  )
})
