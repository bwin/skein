import { useState, useEffect, type CSSProperties } from 'react'
import type { QueuedMessage } from '../../sessions'
import {
  orderQueueItems,
  pauseQueueItem,
  resumeQueueItem,
  retryQueueItem,
  updateQueueItemText,
  countPausedQueueItems,
} from '../../queue-order'
import { SENT_BEFORE_RELOAD } from '../../sessions/queue-storage'
import { QueuePanel } from '../../components/QueuePanel'
import { SB_QUEUED_ONE, SB_QUEUED_TWO } from '../../fixture-kit/specimens/audit-queue'
import type { Ordered, Story, StoryContext } from './types'
import { VisibleRowsButtons } from './visible-rows'
import { editQueuedItem, moveQueuedItem, steerQueuedItem } from './shared'

const QUEUE_VARIANT_ITEMS = (variant: string): QueuedMessage[] => {
  if (variant === 'sending') {
    return orderQueueItems([
      { ...SB_QUEUED_ONE, state: 'sending' },
      { ...SB_QUEUED_TWO, state: 'queued' },
      {
        ...SB_QUEUED_ONE,
        id: 'sbx-q-sending-paused',
        text: 'Paused while the other prompt is sending.',
        state: 'queued',
        paused: true,
      },
    ])
  }
  if (variant === 'failed') {
    return orderQueueItems([
      {
        ...SB_QUEUED_ONE,
        state: 'failed',
        error: 'request timed out after 30s',
      },
      {
        ...SB_QUEUED_ONE,
        id: 'sbx-q-failed-reload',
        text: 'Tag the release candidate once the checks pass.',
        state: 'failed',
        error: SENT_BEFORE_RELOAD,
      },
      { ...SB_QUEUED_TWO, state: 'queued' },
    ])
  }
  if (variant === 'paused') {
    return orderQueueItems([
      { ...SB_QUEUED_ONE, state: 'queued' },
      { ...SB_QUEUED_TWO, state: 'queued' },
      {
        ...SB_QUEUED_ONE,
        id: 'sbx-q-paused-1',
        text: 'Hold the migration note until the release chase is resumed.',
        state: 'queued',
        paused: true,
      },
      {
        ...SB_QUEUED_TWO,
        id: 'sbx-q-paused-2',
        text: 'Paused: re-check the attachment copy after resume.',
        state: 'queued',
        paused: true,
      },
    ])
  }
  if (variant === 'files') {
    return orderQueueItems([
      { ...SB_QUEUED_ONE, state: 'queued', attachments: ['sbx-file-1'] },
      {
        ...SB_QUEUED_TWO,
        id: 'sbx-q-files',
        text: '',
        state: 'queued',
        paused: true,
        attachments: ['sbx-file-2', 'sbx-file-3'],
      },
    ])
  }
  if (variant === 'single') return [{ ...SB_QUEUED_ONE, state: 'queued' }]
  return [SB_QUEUED_ONE, SB_QUEUED_TWO]
}

function QueueStory({ variant }: StoryContext) {
  const [items, setItems] = useState<QueuedMessage[]>(() => QUEUE_VARIANT_ITEMS(variant))
  const [notice, setNotice] = useState(variant === 'notice' ? 'queued message cancelled' : '')
  const [last, setLast] = useState('idle')
  const [visibleRows, setVisibleRows] = useState(5)
  useEffect(() => {
    setItems(QUEUE_VARIANT_ITEMS(variant))
    setNotice(variant === 'notice' ? 'queued message cancelled' : '')
    setLast('idle')
    setVisibleRows(5)
  }, [variant])
  return (
    <div
      className="sb-panel sb-queue-panel"
      style={{ '--queue-visible-rows': String(visibleRows) } as CSSProperties}
    >
      <QueuePanel
        items={items}
        notice={notice}
        editObstacle={
          variant === 'uploading' ? 'Not editable yet · Wait for uploads to finish' : null
        }
        onCancel={(id) => {
          setItems((current) => current.filter((item) => item.id !== id))
          setNotice('queued message cancelled')
          setLast('cancelled')
        }}
        onRetry={(id) => {
          setItems((current) => retryQueueItem(current, id))
          setNotice('')
          setLast('retried')
        }}
        onReorder={(id, before) => {
          setItems((current) => moveQueuedItem(current, id, before))
          setLast('reordered')
        }}
        onSteer={(id) => {
          setItems((current) => steerQueuedItem(current, id))
          setLast('steered to front')
        }}
        onEdit={(id) => {
          setItems((current) => editQueuedItem(current, id).items)
          setLast('edited in composer')
        }}
        onPause={(id) => {
          setItems((current) => pauseQueueItem(current, id))
          setNotice('')
          setLast('paused · moved to the paused bottom')
        }}
        onResume={(id) => {
          setItems((current) => resumeQueueItem(current, id))
          setNotice('')
          setLast('resumed · moved to the runnable bottom')
        }}
        onUpdatePaused={(id, text) => {
          const next = updateQueueItemText(items, id, text)
          if (next === items) return false
          setItems(next)
          setNotice('')
          setLast('edited paused text in place')
          return true
        }}
      />
      <div className="sb-inline-tools">
        <span className="sb-note">
          {items.length} local item{items.length === 1 ? '' : 's'} ·{' '}
          {countPausedQueueItems(items)} paused · last{' '}
          <span className="sb-readout">{last}</span> · no send
        </span>
        <VisibleRowsButtons
          visibleRows={visibleRows}
          onPick={(count) => {
            setVisibleRows(count)
            setLast(`visible rows · ${count}`)
          }}
        />
        <button
          type="button"
          className="btn btn-small"
          onClick={() => {
            setItems(QUEUE_VARIANT_ITEMS(variant))
            setNotice('')
            setLast('idle')
            setVisibleRows(5)
          }}
        >
          reset
        </button>
      </div>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'queue-panel',
    order: 240,
    level: 'controls',
    title: 'QueuePanel',
    blurb:
      'The v09 queue control: a collapsible card with 30px rows, full prompt text that fills each row and truncates with CSS ellipsis, queue-hover grip/steer/edit/cancel, live in-place reorder and retry for failed sends. The live queue is rendered inside the glass Composer card; this standalone story is the control specimen.',
    source: 'app/src/components/QueuePanel.tsx',
    variants: [
      { id: 'pending', label: 'pending' },
      { id: 'single', label: 'single' },
      { id: 'failed', label: 'failed' },
      { id: 'sending', label: 'sending' },
      { id: 'paused', label: 'paused group' },
      { id: 'files', label: 'files without text' },
      { id: 'uploading', label: 'edit unavailable' },
      { id: 'notice', label: 'notice only' },
    ],
    layout: 'pad',
    previewHeight: 220,
    canvasHeight: 420,
    notes: [
      'In the live shell the queue lives inside the glass composer card, not in a separate 06 shelf above it.',
      'Rows are pinned at 30px. The visible prompt is the full text; it fills the available width and CSS trims it with an ellipsis against the row actions, so a long prompt never widens the row.',
      'Hovering or focusing anywhere in a group reveals every action of its rows at once, truncating the prompt instead of the row.',
      'Dragging the grip reorders live in place: the row itself moves under the pointer, with no blue drop line and no extra spacing.',
      'Internal queue drags carry QUEUE_DRAG_TYPE and never reach the attachment drop target, so they cannot raise a folder or upload error.',
      'While a row is failed the queue sends nothing by itself, and the summary says “waits for the failed prompt”. Steer, resume and retry still send. In the failed variant the second failed row was being sent when the page was reloaded.',
      'Queued rows can steer, edit or cancel; sending cannot be cancelled; failed rows retry, edit or cancel.',
      'The order is queued/runnable → failed → paused. Failed rows are a stable group between queued and paused and cannot be reordered. Paused rows trail, show a dashed paused tag and never auto-run; unpausing moves one above the failed group.',
      'The pause/resume control is absent on failed rows; a sending row keeps it disabled. Failed rows keep edit, retry and cancel, and all secondary actions share the group reveal.',
      'Drag and keyboard reorder stay inside the queued or paused group; failed rows have no grip and are never a drop target. A paused row cannot cross above queued/failed, or the reverse.',
      'Paused text edits in place (Enter saves, Escape cancels) and keeps the row paused; removing it deletes it.',
      'The summary reads “N queued · M paused” and paused rows say not sent until resumed. The queued count stays accent; the paused count and its status are faint. With no paused items, the run status stays accent. The pause/resume control has the shared tooltip, like its siblings.',
      'The circle after QUEUE is the total. “N queued” counts only runnable queued-status rows, not the total; paused is separate. With failed/sending rows the total can exceed queued + paused (e.g. 4 total · 1 queued · 1 paused), and failed rows are never counted as queued.',
      'The visible-rows control applies the same 2/5/8 cap as Settings → General → layout: exactly N 30px rows plus 4px gaps across all three groups, then the queue body scrolls. Fewer rows do not scroll; the header is outside the cap.',
      'Every secondary action is hidden at rest. The whole runnable, failed or paused group is one invisible hover/focus region, including the row gaps; a pointer crossing a gap keeps the same actions visible. No group paint or spacing changes. Actions take their width together; the grip is zero-width at rest.',
      'On queued rows steer precedes pause and uses the blue accent; paused rows have no steer; failed rows have neither steer nor pause/play. Edit on a failed row returns its text and files to the composer, like edit on a queued row.',
      'All rows are siblings in one list, so a row that is paused, resumed or fails stays the same element in its new group. Each group is named by an empty element that owns its rows.',
      'A row without text is called by its file names. Until the server has named them, as in the files variant, only their number is known.',
      'While the prompt field has an upload running or failed, or dictation runs, edit is dimmed but stays focusable and its tooltip says why. Editing a paused row in place is not affected.',
      'A dropped queue leaves a status notice instead of a blank card.',
      'Inside the composer the queue sits above a separator-free action row; production type stays at the 9px floor and the mic is icon-only.',
    ],
    behavior: [
      'Cancel filters locally; retry turns a failed row back into queued at the front of the queued group; it runs next.',
      'Hover or keyboard-focus a whole group to reveal all of its actions: grip, pause/resume, steer, edit, cancel and retry as applicable. Moving across gaps keeps the same group open.',
      'Pause moves a row to the paused bottom; resume clears paused and re-enqueues it at the queued bottom before failed. Edit a paused row in place with Enter to save or Escape to cancel.',
      'Drag a grip or use Arrow Up/Down and Home/End; the order changes in place without a drop indicator and never crosses the queued/failed/paused boundaries. Failed rows cannot be dragged or targeted.',
      'Choose 2/5/8 visible rows to apply the local cap; with four paused items, 2 scrolls and 5/8 fit.',
      'A row that changes its group keeps the keyboard focus; when the focused control goes away, the focus goes to the queue toggle.',
      'The queue toggle collapses and expands the rows in place.',
    ],
    accessibility: [
      'Each action button names the prompt position and preview.',
      'Pause/resume is a labelled toggle with aria-pressed; it has no width at rest and 20px while its group is revealed, with either icon.',
      'The resume label says the prompt is not sent until resumed; no action is described as “disabled”.',
      'The queue toggle is a button with aria-expanded; summary and notice are aria-live.',
      'The grip is keyboard reorderable with arrows, Home and End inside the row’s group.',
      'The paused edit input is labelled and supports Enter/Escape.',
    ],
    usedIn: [{ label: 'SessionView composer dock', href: '#/views/session-view' }],
    render: (context) => <QueueStory {...context} />,
  },
]
