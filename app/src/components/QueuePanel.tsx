import { useId, useRef, useState } from 'react'
import {
  countQueue,
  isFailedQueueItem,
  isQueueItemPaused,
  orderQueueItems,
  queueGroupRank,
} from '../queue-order'
import type { QueuedMessage } from '../sessions'
import { QueueHead } from './composer/QueueHead'
import { QueueRow } from './composer/QueueRow'
import type { PausedEdit } from './composer/QueueRow'
import type { QueueActions } from './composer/QueueRowActions'
import { useQueueDrag } from './composer/useQueueDrag'
import { useQueueFocus } from './composer/useQueueFocus'

interface QueuePanelProps {
  items: QueuedMessage[]
  notice: string
  /** False while nothing takes the rows by itself: no process, or no turn ahead. */
  drains?: boolean
  onCancel: (itemId: string) => void
  onRetry: (itemId: string) => void
  /** Move a pending item before another pending item, or to the end when null. */
  onReorder?: (itemId: string, beforeItemId: string | null) => void
  /** Move a pending item to the front of the pending queue. */
  onSteer?: (itemId: string) => void
  /** Remove a pending item and return its text and files to the composer. */
  onEdit?: (itemId: string) => void
  /** Why `onEdit` cannot be used now; its buttons stay focusable and say it. */
  editObstacle?: string | null
  /** Hold a queued row at the bottom of the paused group. */
  onPause?: (itemId: string) => void
  /** Clear paused and re-enqueue at the bottom of the runnable group. */
  onResume?: (itemId: string) => void
  /** Edit a paused row in place; the row stays paused at the same position. */
  onUpdatePaused?: (itemId: string, text: string) => boolean
}

/** In the order they are shown; the index is the `queueGroupRank`. */
const GROUPS = [
  { name: 'runnable', label: 'Runnable queued messages' },
  { name: 'failed', label: 'Failed queued messages' },
  { name: 'paused', label: 'Paused queued messages' },
]

/** The one paused row whose text is being edited in place. */
function usePausedEdit(
  items: QueuedMessage[],
  onUpdate: QueuePanelProps['onUpdatePaused'],
  onDone: () => void,
) {
  const [draft, setDraft] = useState<{ id: string; text: string } | null>(null)
  const finish = () => {
    setDraft(null)
    onDone()
  }
  const save = () => {
    const item = items.find(({ id }) => id === draft?.id)
    const hasFiles = (item?.attachments?.length ?? 0) > 0
    if (!draft || (!draft.text.trim() && !hasFiles)) return
    const unchanged = items.some(
      ({ id, text }) => id === draft.id && text === draft.text,
    )
    if (unchanged || onUpdate?.(draft.id, draft.text)) finish()
  }
  const edit: PausedEdit | null = draft && {
    ...draft,
    onChange: (text) => setDraft({ ...draft, text }),
    save,
    cancel: finish,
  }
  return { edit, start: ({ id, text }: QueuedMessage) => setDraft({ id, text }) }
}

/**
 * The queue inside the composer card. Rows are 30px high. Every action of a row
 * has no width at rest; hover or keyboard focus anywhere in the row's group
 * gives all of them their width together, and the prompt is cut shorter.
 *
 * All rows are siblings, so a row that is paused, resumed or fails moves to its
 * new group as the same element. A group is the `data-group` of its rows; the
 * stylesheet gives it one hover area, and an empty element names it for
 * assistive technology.
 */
export function QueuePanel({
  items,
  notice,
  drains,
  onCancel,
  onRetry,
  onReorder,
  onSteer,
  onEdit,
  editObstacle = null,
  onPause,
  onResume,
  onUpdatePaused,
}: QueuePanelProps) {
  const [open, setOpen] = useState(true)
  const toggleRef = useRef<HTMLButtonElement | null>(null)
  const listId = `composer-queue-${useId().replace(/:/g, '')}`
  const focusToggle = () => toggleRef.current?.focus({ preventScroll: true })
  const drag = useQueueDrag(items, onReorder, toggleRef)
  const paused = usePausedEdit(items, onUpdatePaused, focusToggle)
  const listFocus = useQueueFocus(toggleRef)

  if (items.length === 0 && !notice) return null

  // The button goes away with its row. Focus moves first, so that the composer
  // can still take it when the text goes back there.
  const leaving = (action: (itemId: string) => void) => (itemId: string) => {
    focusToggle()
    action(itemId)
  }
  const actions: QueueActions = {
    cancel: leaving(onCancel),
    retry: leaving(onRetry),
    steer: onSteer && leaving(onSteer),
    edit: onEdit && leaving(onEdit),
    editObstacle,
    pause: onPause,
    resume: onResume,
  }
  const rowId = (item: QueuedMessage) => `${listId}-${item.id}`
  const ordered = orderQueueItems(items)

  return (
    <section className="composer-queue" aria-label="Queued messages">
      <QueueHead
        counts={countQueue(items)}
        failed={items.filter(isFailedQueueItem).length}
        sending={items.filter((item) => item.state === 'sending').length}
        open={open}
        onToggle={() => setOpen((current) => !current)}
        toggleRef={toggleRef}
        listId={listId}
        drains={drains}
      />
      {notice ? (
        <div className="composer-queue-notice" role="status" aria-live="polite">
          {notice}
        </div>
      ) : null}
      {open && items.length > 0 ? (
        <div
          className={`composer-queue-list${drag.dragId ? ' is-reordering' : ''}`}
          id={listId}
          role="list"
          {...listFocus}
        >
          {ordered.map((item) => (
            <QueueRow
              key={item.id}
              id={rowId(item)}
              group={GROUPS[queueGroupRank(item)].name}
              item={item}
              index={items.indexOf(item)}
              actions={actions}
              drag={drag}
              reorderable={Boolean(onReorder)}
              edit={paused.edit?.id === item.id ? paused.edit : null}
              onEditInPlace={
                isQueueItemPaused(item) && onUpdatePaused
                  ? () => paused.start(item)
                  : undefined
              }
            />
          ))}
          {GROUPS.map(({ name, label }, rank) => {
            const own = ordered.filter((item) => queueGroupRank(item) === rank)
            return own.length > 0 ? (
              <div
                key={name}
                className={`composer-queue-group is-${name}`}
                role="group"
                aria-label={label}
                aria-owns={own.map(rowId).join(' ')}
              />
            ) : null
          })}
        </div>
      ) : null}
    </section>
  )
}
