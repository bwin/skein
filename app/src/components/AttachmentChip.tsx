import { useRef } from 'react'
import { RASTER_IMAGES, STORED_EXTENSIONS } from '../../shared/attachments.mjs'
import { formatBytes } from '../format'
import { usePreview } from '../file-previews'
import { NOT_ON_SERVER, useFiles, useKnownFiles } from '../known-files'
import { inlinePreviewFor } from '../transcript-attachments'
import type { AttachmentDisplay } from './AttachmentStrip'
import { Tooltip } from './Tooltip'

/** `PNG`, `PDF`, or the subtype itself when the app does not store it by name. */
function mimeLabel(mime: string): string {
  const key = mime.toLowerCase()
  if (key === 'application/octet-stream') return 'FILE'
  const label =
    RASTER_IMAGES.find((image) => image.mime === key)?.label ??
    STORED_EXTENSIONS.get(key)?.slice(1) ??
    key.split('/').pop()
  return (label ?? key).toUpperCase()
}

function metaText(attachment: AttachmentDisplay): string {
  if (attachment.status === 'uploading') return 'uploading…'
  if (attachment.status === 'error') {
    return attachment.error ?? 'upload failed'
  }
  const size =
    attachment.size !== null && Number.isFinite(attachment.size)
      ? formatBytes(attachment.size)
      : ''
  const type = mimeLabel(attachment.mime)
  return size ? `${size} · ${type}` : type
}

/** The file as the server describes it, or as missing there, once it has answered. */
function useDescribed(attachment: AttachmentDisplay): AttachmentDisplay {
  const { fileId } = attachment
  const [file] = useFiles(fileId ? [fileId] : [])
  const missing = useKnownFiles((state) => Boolean(fileId && state.missing[fileId]))
  if (missing) return { ...attachment, status: 'error', error: NOT_ON_SERVER }
  if (!file) return attachment
  return {
    ...attachment,
    name: file.name,
    mime: file.mime,
    size: file.size,
    kind: file.kind === 'image' ? 'image' : 'document',
  }
}

/** The thumbnail, or a mark of the same size while there is none. */
function Thumb({ src, attachment }: { src?: string; attachment: AttachmentDisplay }) {
  if (!src) {
    return (
      <span className="attachment-mark" aria-hidden="true">
        {attachment.kind === 'image' ? 'img' : 'file'}
      </span>
    )
  }
  const isBlob = src.startsWith('blob:')
  const image = (
    <img
      className="attachment-thumb"
      src={src}
      alt=""
      data-preview-kind={isBlob ? 'blob' : src.startsWith('data:') ? 'data' : 'other'}
      loading="lazy"
      decoding="async"
    />
  )
  if (!isBlob) return image
  return (
    <Tooltip content={`Open ${attachment.name}`}>
      <a
        className="attachment-thumb-link"
        href={src}
        target="_blank"
        rel="noreferrer noopener"
        aria-label={`Open ${attachment.name}`}
      >
        {image}
      </a>
    </Tooltip>
  )
}

/** One file of an `AttachmentStrip`. */
export function AttachmentChip({
  attachment: given,
  onRemove,
}: {
  attachment: AttachmentDisplay
  onRemove?: (id: string) => void
}) {
  const attachment = useDescribed(given)
  const { id, kind, status, name } = attachment
  const ref = useRef<HTMLLIElement>(null)
  const isImage = kind === 'image'
  const previewId = isImage && status !== 'error' ? attachment.fileId : undefined
  const preview = usePreview(previewId, ref)
  const src = isImage
    ? (preview ?? inlinePreviewFor(id) ?? attachment.previewUrl)
    : undefined
  return (
    <li
      ref={ref}
      className={`attachment-chip is-${kind}${status ? ` is-${status}` : ''}`}
      data-mm-part="attachment"
      data-attachment-id={id}
      data-attachment-kind={kind}
    >
      <Thumb src={src} attachment={attachment} />
      <span className="attachment-body">
        <Tooltip content={status === 'error' ? (attachment.error ?? name) : name}>
          <span className="attachment-name">{name}</span>
        </Tooltip>
        <span className="attachment-meta">{metaText(attachment)}</span>
      </span>
      {onRemove ? (
        <Tooltip content="Remove attachment">
          <button
            type="button"
            className="attachment-remove"
            onClick={() => onRemove(id)}
            aria-label={`Remove attachment ${name}`}
          >
            ×
          </button>
        </Tooltip>
      ) : null}
      {status === 'uploading' ? (
        <span className="attachment-spinner" aria-hidden="true" />
      ) : null}
    </li>
  )
}
