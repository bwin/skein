import { toAttachmentDisplay } from '../../useAttachmentTray'
import type { AttachmentTray } from '../../useAttachmentTray'
import { AttachmentStrip } from '../AttachmentStrip'
import { Tooltip } from '../Tooltip'

/** One line for the session error. */
export function ComposerError({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <Tooltip content={error}>
      <div className="composer-inline-error" role="alert">
        {error}
      </div>
    </Tooltip>
  )
}

/** The files of the next prompt, and why the last one was refused. */
export function ComposerAttachments({ tray }: { tray: AttachmentTray }) {
  const { attachments, attachmentError, remove } = tray
  if (attachments.length === 0 && !attachmentError) return null
  return (
    <div className="composer-attachments">
      <AttachmentStrip
        attachments={attachments.map(toAttachmentDisplay)}
        onRemove={remove}
      />
      {attachmentError ? (
        <div className="attachment-error" role="alert">
          {attachmentError}
        </div>
      ) : null}
    </div>
  )
}
