import { useRef, useState } from 'react'
import type { DragEvent, HTMLAttributes, KeyboardEvent, RefObject } from 'react'
import { isQueueItemPaused } from '../../queue-order'
import type { QueuedMessage } from '../../sessions'
import { QUEUE_DRAG_TYPE } from '../../useAttachmentTray'

type Reorder = (itemId: string, beforeItemId: string | null) => void

/**
 * Where an arrow, Home or End key moves a row: the row it then stands before,
 * null for the end, undefined when it cannot move that way.
 */
export function keyTarget(
  key: string,
  group: QueuedMessage[],
  index: number,
): string | null | undefined {
  if (key === 'ArrowUp') return group[index - 1]?.id
  if (key === 'ArrowDown') return group[index + 2]?.id ?? null
  if (key === 'Home') return index === 0 ? undefined : group[0]?.id
  return index === group.length - 1 ? undefined : null
}

const MOVE_KEYS = ['ArrowUp', 'ArrowDown', 'Home', 'End']

/** Queued rows that are paused, or those that are not: a row stays in its group. */
const groupOf = (items: QueuedMessage[], item: QueuedMessage) =>
  items.filter(
    (entry) =>
      entry.state === 'queued' &&
      isQueueItemPaused(entry) === isQueueItemPaused(item),
  )

/**
 * Reordering by drag and by keyboard. The order changes while dragging: the row
 * itself moves under the pointer.
 */
export function useQueueDrag(
  items: QueuedMessage[],
  onReorder: Reorder | undefined,
  toggleRef: RefObject<HTMLButtonElement | null>,
) {
  const [dragId, setDragId] = useState<string | null>(null)
  const itemsRef = useRef(items)
  /** The last move asked for, so it is not repeated before it has rendered. */
  const requestedRef = useRef<string | null | undefined>(undefined)
  itemsRef.current = items

  const endDrag = () => {
    // A mouse drag must not fold the composer. Do not blur the grip: the group
    // reveal is :focus-visible, so a mouse-focused grip cannot pin the handles
    // open. If the native drag dropped focus outside the card, restore it to a
    // control in the card instead of leaving it on the body.
    const card = dragId
      ? toggleRef.current?.closest<HTMLElement>('.composer-card')
      : null
    if (card) {
      const active = document.activeElement
      const onVisibleGrip = active?.matches('.composer-queue-grip:focus-visible')
      if (!card.contains(active) || onVisibleGrip) {
        const prompt = card.querySelector<HTMLTextAreaElement>('.composer-input')
        ;(prompt ?? toggleRef.current)?.focus({ preventScroll: true })
      }
    }
    setDragId(null)
    requestedRef.current = undefined
  }

  /** Move the dragged row next to `target`; returns whether it may go there. */
  const moveNextTo = (target: QueuedMessage, after: boolean): boolean => {
    const dragged = itemsRef.current.find((entry) => entry.id === dragId)
    if (!dragged || !onReorder || dragged.id === target.id) return false
    const group = groupOf(itemsRef.current, dragged)
    const index = group.findIndex((entry) => entry.id === target.id)
    if (index < 0) return false
    const before = after ? (group[index + 1]?.id ?? null) : target.id
    const from = group.findIndex((entry) => entry.id === dragged.id)
    const current = group[from + 1]?.id ?? null
    const unchanged = before === current || before === dragged.id
    if (!unchanged && requestedRef.current !== before) {
      requestedRef.current = before
      onReorder(dragged.id, before)
    }
    return true
  }

  // Only a queue drag belongs to the row; a file drag bubbles to the tray.
  const claim = (event: DragEvent) => {
    if (!dragId) return false
    event.stopPropagation()
    event.preventDefault()
    return true
  }

  const rowProps = (item: QueuedMessage): HTMLAttributes<HTMLDivElement> => ({
    onDragEnter: claim,
    onDragOver: (event) => {
      if (!claim(event)) return
      const { top, height } = event.currentTarget.getBoundingClientRect()
      const moved = moveNextTo(item, event.clientY > top + height / 2)
      event.dataTransfer.dropEffect = moved ? 'move' : 'none'
    },
    onDragLeave: (event) => {
      if (dragId) event.stopPropagation()
    },
    onDrop: (event) => {
      if (claim(event)) endDrag()
    },
  })

  const gripProps = (item: QueuedMessage) => ({
    draggable: true,
    onDragStart: (event: DragEvent) => {
      setDragId(item.id)
      requestedRef.current = undefined
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData(QUEUE_DRAG_TYPE, item.id)
      event.dataTransfer.setData('text/plain', item.id)
    },
    onDragEnd: endDrag,
    onKeyDown: (event: KeyboardEvent) => {
      const group = groupOf(items, item)
      const index = group.findIndex((entry) => entry.id === item.id)
      if (!MOVE_KEYS.includes(event.key) || index < 0) return
      event.preventDefault()
      const before = keyTarget(event.key, group, index)
      if (before !== undefined) onReorder?.(item.id, before)
    },
  })

  return { dragId, rowProps, gripProps }
}

export type QueueDrag = ReturnType<typeof useQueueDrag>
