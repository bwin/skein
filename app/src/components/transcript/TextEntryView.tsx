import { memo } from 'react'
import type { TextEntry } from '../../model'
import { AttachmentStrip } from '../AttachmentStrip'
import { Markdown } from '../Markdown'
import { Tooltip } from '../Tooltip'
import { sameData } from './same-data'
import { UserMessage } from './UserMessage'

function QueueBadge({ entry }: { entry: TextEntry }) {
  const { queueState } = entry
  if (!queueState) return null
  const paused = queueState === 'queued' && entry.queuePaused === true
  const hint =
    queueState === 'failed'
      ? 'Not sent. Retry or cancel it in the queue above the composer.'
      : paused
        ? undefined
        : 'Held locally until the current turn finishes.'
  return (
    <Tooltip content={hint}>
      <span className={`queue-badge ${paused ? 'is-paused' : `is-${queueState}`}`}>
        {queueState === 'failed' ? 'send failed' : paused ? 'paused' : queueState}
      </span>
    </Tooltip>
  )
}

/**
 * One text entry. Exported for the text-entry story, which shows the standalone
 * ASSISTANT role line. The transcript's assistant half-turn owns the label, so
 * `EntryList` passes `showRoleLine={false}` for assistant text.
 */
export const TextEntryView = memo(function TextEntryView({
  entry,
  turn,
  showRoleLine = true,
}: {
  entry: TextEntry
  turn?: number
  /** Standalone specimens only; the half-turn header owns the label in lists. */
  showRoleLine?: boolean
}) {
  const attachments = entry.attachments?.length ? (
    <AttachmentStrip
      attachments={entry.attachments}
      className="transcript-attachments"
      label={`Attachments on this ${entry.role} message`}
    />
  ) : null

  if (entry.role === 'user') {
    return (
      <UserMessage
        entry={entry}
        turn={turn}
        badge={<QueueBadge entry={entry} />}
        attachments={attachments}
      />
    )
  }

  return (
    <article
      className={`text-entry text-${entry.role}`}
      data-mm-kind="text"
      data-mm-role={entry.role}
      data-turn={turn}
    >
      {showRoleLine ? (
        <div className="text-role-line">
          <span className="text-role">{entry.role}</span>
          <QueueBadge entry={entry} />
          <span className="text-rule" />
        </div>
      ) : null}
      <div className="text-body" data-mm-part="text">
        {entry.text ? (
          <Markdown text={entry.text} />
        ) : attachments ? (
          <span className="text-attachment-only">attachments only</span>
        ) : null}
      </div>
      {attachments}
    </article>
  )
}, sameData)
