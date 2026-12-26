import { useEffect } from 'react'
import type { KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Tooltip } from './Tooltip'
import { Chevron } from './ui/Chevron'
import { isActiveStatus } from '../model'
import type { SessionStatus } from '../sessions'
import { sessionWord, taskWord } from '../status'
import type { SessionStatusFlags } from '../status'
import { useRovingList } from '../ui/useRovingList'
import { usePopover } from '../ui/usePopover'
import type { CrewItem } from './CrewRail'
import { StatusDot } from './ui/StatusDot'

const MENU_WIDTH = 300
const MENU_GAP = 6

export interface HeaderAgentSelectProps {
  items: CrewItem[]
  selectedTaskId: string | null
  sessionStatus: SessionStatus
  /** The session's transient flags, so the main row prints the header's word. */
  sessionFlags?: SessionStatusFlags
  sessionTitle: string
  onSelect: (taskId: string | null) => void
}

/**
 * Title-adjacent v08 selector. It lists the main session plus every crew task
 * and swaps the branch; it is not a second crew rail. The trigger label is the
 * running count on main and the selected agent's description on a branch.
 * The panel is portalled and fixed so it never shifts the header or clips,
 * with the same flip/clamp behaviour as the stop split menu.
 */
export function HeaderAgentSelect({
  items,
  selectedTaskId,
  sessionStatus,
  sessionFlags,
  sessionTitle,
  onSelect,
}: HeaderAgentSelectProps) {
  const popover = usePopover({
    side: 'below',
    align: 'start',
    flipAlign: true,
    gap: MENU_GAP,
    width: MENU_WIDTH,
  })
  const { open, close, popoverProps } = popover
  const list = useRovingList({
    listRef: popover.popoverRef,
    itemSelector: '[role="option"]',
    onTab: () => close('tab'),
  })

  const selectedItem =
    selectedTaskId === null
      ? null
      : items.find((item) => item.task.taskId === selectedTaskId) ?? null
  const running = items.filter((item) => isActiveStatus(item.status)).length
  const label = selectedItem
    ? selectedItem.task.description
    : `${running}/${items.length} subagents`
  const selectedLabel = selectedItem
    ? selectedItem.task.description
    : 'main session'

  // The last agent is gone while the menu is open: nothing is left to show.
  const empty = items.length === 0
  useEffect(() => {
    if (empty && open) close('detached')
  }, [empty, open, close])

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const target = event.key === 'ArrowUp' ? 'last' : 'first'
    popover.openPopover('key', { focus: () => list.item(target) })
  }

  const select = (taskId: string | null) => {
    close('select', { keepFocus: true })
    onSelect(taskId)
    requestAnimationFrame(() => {
      popover.triggerRef.current?.focus({ preventScroll: true })
    })
  }

  if (empty) return null

  return (
    <span className="header-agent-select">
      <Tooltip content={`Subagents — ${label}`}>
        <button
          {...popover.triggerProps}
          type="button"
          className="header-agent-trigger"
          aria-haspopup="dialog"
          aria-label={`Subagent selector: ${label}`}
          onClick={() =>
            popover.toggle('press', { focus: () => list.item('selected') })
          }
          onKeyDown={onTriggerKeyDown}
        >
          <span className="header-agent-trigger-label">{label}</span>
          <Chevron variant="agent" open={open} />
        </button>
      </Tooltip>

      {open
        ? createPortal(
            <div
              {...popoverProps}
              role="dialog"
              aria-label="Subagents"
              className={`header-agent-pop ${
                popover.side === 'above' ? 'is-above' : 'is-below'
              }`}
              onKeyDown={list.onKeyDown}
            >
              <div className="header-agent-head" aria-hidden="true">
                <span>subagents</span>
                <Tooltip content={selectedLabel}>
                  <span>{selectedLabel}</span>
                </Tooltip>
              </div>
              <div
                className="header-agent-list"
                role="listbox"
                aria-label="Choose an agent"
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={selectedTaskId === null}
                  tabIndex={-1}
                  className={`header-agent-option${
                    selectedTaskId === null ? ' is-selected' : ''
                  }`}
                  onClick={() => select(null)}
                >
                  <StatusDot word={sessionWord(sessionStatus, sessionFlags)} />
                  <span className="header-agent-option-body">
                    <span className="header-agent-name">main</span>
                    <span className="header-agent-meta">{sessionTitle}</span>
                  </span>
                  <span className="header-agent-current" aria-hidden="true">
                    {selectedTaskId === null ? 'current' : ''}
                  </span>
                </button>

                {items.map((item) => {
                  const selected = item.task.taskId === selectedTaskId
                  return (
                    <button
                      key={item.task.taskId}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      tabIndex={-1}
                      className={`header-agent-option${
                        selected ? ' is-selected' : ''
                      }`}
                      onClick={() => select(item.task.taskId)}
                    >
                      <StatusDot word={taskWord(item.status)} />
                      <span className="header-agent-option-body">
                        <span className="header-agent-name">
                          {item.task.description}
                        </span>
                        <span className="header-agent-meta">
                          {taskWord(item.status)} · depth {item.depth}
                        </span>
                      </span>
                      <span className="header-agent-current" aria-hidden="true">
                        {selected ? 'current' : ''}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>,
            document.body,
          )
        : null}
    </span>
  )
}
