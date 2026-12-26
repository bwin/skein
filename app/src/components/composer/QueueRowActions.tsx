import type { ReactNode } from 'react'
import type { QueuedMessage } from '../../sessions'
import { PencilIcon } from '../ui/icons'
import { Tooltip } from '../Tooltip'
import { PauseIcon, ResumeIcon } from '../ui/icons'

/** What the queue's owner can do with a row; a missing action is not offered. */
export interface QueueActions {
  cancel: (itemId: string) => void
  retry: (itemId: string) => void
  /** Move a row to the front of the runnable group. */
  steer?: (itemId: string) => void
  /** Take a row out of the queue and return its text to the composer. */
  edit?: (itemId: string) => void
  /** Why `edit` cannot be used at the moment. */
  editObstacle?: string | null
  pause?: (itemId: string) => void
  resume?: (itemId: string) => void
}

interface QueueRowActionsProps {
  item: QueuedMessage
  paused: boolean
  /** Names the row for a button: `Cancel queued message 2 note: the prompt…`. */
  describe: (action: string, note?: string) => string
  actions: QueueActions
  /** Present while the row's text is being edited in place. */
  edit: { canSave: boolean; save: () => void; cancel: () => void } | null
  /** Start the in-place edit; only a paused row has one. */
  onEditInPlace?: () => void
}

interface RowButtonProps {
  action: string
  label: string
  hint?: string
  onClick: () => void
  /** Why it does nothing now. It stays focusable, so the tooltip can say so. */
  obstacle?: string | null
  children: ReactNode
}

function RowButton({ action, label, hint, onClick, obstacle, children }: RowButtonProps) {
  return (
    <Tooltip content={obstacle ?? hint}>
      <button
        type="button"
        className={`composer-queue-${action}`}
        aria-label={label}
        aria-disabled={obstacle ? true : undefined}
        onClick={() => {
          if (!obstacle) onClick()
        }}
      >
        {children}
      </button>
    </Tooltip>
  )
}

function PauseToggle({
  item,
  paused,
  describe,
  actions,
  editing,
}: Pick<QueueRowActionsProps, 'item' | 'paused' | 'describe' | 'actions'> & {
  editing: boolean
}) {
  const toggle = paused ? actions.resume : actions.pause
  const label = paused
    ? describe('Resume paused', ' — not sent until resumed')
    : item.state === 'sending'
      ? describe('Pause unavailable while', ' is sending')
      : describe('Pause queued', ' — it is not sent until resumed')
  const hint = paused
    ? 'Put this prompt back in the queue.'
    : 'Hold this prompt; it is not sent until you resume it.'
  return (
    <Tooltip content={hint}>
      <button
        type="button"
        className="composer-queue-pause"
        aria-label={label}
        aria-pressed={paused}
        disabled={item.state !== 'queued' || editing || !toggle}
        onClick={() => toggle?.(item.id)}
      >
        {paused ? <ResumeIcon /> : <PauseIcon />}
      </button>
    </Tooltip>
  )
}

/**
 * The buttons at the end of a row. They all have no width at rest and take it
 * together when the pointer or keyboard focus is in the row's group.
 */
export function QueueRowActions({
  item,
  paused,
  describe,
  actions,
  edit,
  onEditInPlace,
}: QueueRowActionsProps) {
  const { id, state } = item
  const waiting = state === 'queued'
  const sent = state === 'sending'
  const { steer, edit: moveToPrompt } = actions
  return (
    <>
      {waiting && !paused && steer ? (
        <RowButton
          action="steer"
          label={describe('Steer queued', ' to the front')}
          hint="Move to the front of the pending queue; it runs next after the current turn."
          onClick={() => steer(id)}
        >
          steer
        </RowButton>
      ) : null}

      {(actions.pause || actions.resume) && state !== 'failed' ? (
        <PauseToggle
          item={item}
          paused={paused}
          describe={describe}
          actions={actions}
          editing={edit !== null}
        />
      ) : null}

      {edit ? (
        <span className="composer-queue-actions is-editing">
          <button
            type="button"
            className="composer-queue-steer"
            disabled={!edit.canSave}
            onClick={edit.save}
          >
            save
          </button>
          <RowButton
            action="edit"
            label={describe('Cancel editing paused')}
            onClick={edit.cancel}
          >
            ×
          </RowButton>
        </span>
      ) : (waiting || state === 'failed') && (onEditInPlace || moveToPrompt) ? (
        <span className="composer-queue-actions">
          <RowButton
            action="edit"
            label={describe(
              paused ? 'Edit paused' : 'Edit queued',
              onEditInPlace ? ' in place' : ' in the composer',
            )}
            hint={paused ? undefined : 'Move this prompt back into the composer.'}
            obstacle={onEditInPlace ? null : actions.editObstacle}
            onClick={onEditInPlace ?? (() => moveToPrompt?.(id))}
          >
            <PencilIcon />
          </RowButton>
        </span>
      ) : null}

      {state === 'failed' ? (
        <RowButton
          action="retry"
          label={describe('Retry queued')}
          hint="Try sending this prompt again"
          onClick={() => actions.retry(id)}
        >
          retry
        </RowButton>
      ) : null}

      <Tooltip
        content={
          sent
            ? 'This prompt has already been sent'
            : 'Remove this prompt before it runs'
        }
      >
        <button
          type="button"
          className="composer-queue-cancel"
          aria-disabled={sent || undefined}
          aria-label={describe('Cancel queued')}
          onClick={() => {
            if (!sent) actions.cancel(id)
          }}
        >
          ×
        </button>
      </Tooltip>
    </>
  )
}
