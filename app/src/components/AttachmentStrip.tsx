import type { TranscriptAttachment } from '../transcript-attachments'
import { AttachmentChip } from './AttachmentChip'

/**
 * Composer-only state is optional so the transcript can pass the plain
 * `TranscriptAttachment` view object without inventing upload states.
 */
export interface AttachmentDisplay extends TranscriptAttachment {
  status?: 'uploading' | 'ready' | 'error'
  error?: string | null
}

interface AttachmentStripProps {
  attachments: AttachmentDisplay[]
  className?: string
  label?: string
  onRemove?: (id: string) => void
}

/**
 * One list for the transcript and the composer.
 *
 * TODO(attachments): replace the blob new-tab link and the plain data-URL
 * thumb with an in-app lightbox (zoom/pan, focus trap). Data-URL thumbs are
 * intentionally not links: Chrome blocks top-level navigation to them.
 */
export function AttachmentStrip({
  attachments,
  className,
  label,
  onRemove,
}: AttachmentStripProps) {
  if (attachments.length === 0) return null
  const classes = ['attachment-list', className].filter(Boolean).join(' ')

  return (
    <ul className={classes} aria-label={label ?? 'Attachments'}>
      {attachments.map((attachment) => (
        <AttachmentChip
          key={attachment.id}
          attachment={attachment}
          onRemove={onRemove}
        />
      ))}
    </ul>
  )
}
