import type { ToolEntry } from '../../model'
import { stringField } from '../../model'
import { countLines, formatBytes } from '../../format'
import {
  inlinePreviewFor,
  type TranscriptAttachment,
} from '../../transcript-attachments'
import { Tooltip } from '../Tooltip'
import { countOf } from './count-of'

/** Windows and POSIX paths both end at the last separator. */
function pathBasename(value: string): string {
  const clean = value.trim()
  if (!clean) return ''
  return clean.split(/[\\/]/).filter(Boolean).pop() ?? ''
}

/**
 * Result head count. Text-only rows read `1 line` / `n lines`; an image
 * result reads `1 image` / `n images` and never reports `(no output)`.
 */
function resultCountLabel(lines: number, images: number): string {
  if (images === 0) return countOf(lines, 'line')
  const imageLabel = countOf(images, 'image')
  if (lines === 0) return imageLabel
  return `${countOf(lines, 'line')} · ${imageLabel}`
}

/**
 * Previews registered by the model through `attachmentFromBlock`. The map
 * owns the data URL; this row only reads it back, so the base64 is never
 * copied into the entry.
 */
function ToolResultImages({
  images,
  filePath,
}: {
  images: TranscriptAttachment[]
  filePath: string
}) {
  const fileName = pathBasename(filePath)
  return (
    <ul className="tool-result-images" aria-label="Result images">
      {images.map((image) => {
        const src = inlinePreviewFor(image.id) ?? image.previewUrl
        const name = fileName || image.name
        const size =
          typeof image.size === 'number' && Number.isFinite(image.size)
            ? formatBytes(image.size)
            : ''
        return (
          <li className="tool-result-image" key={image.id}>
            {src ? (
              <img src={src} alt={name} loading="lazy" decoding="async" />
            ) : (
              <span className="tool-result-image-missing">
                preview unavailable
              </span>
            )}
            <span className="tool-result-image-caption">
              <Tooltip content={name}>
                <span className="tool-result-image-name">{name}</span>
              </Tooltip>
              {size ? (
                <span className="tool-result-image-size">{size}</span>
              ) : null}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** The command section of an open tool row, for a command its head cuts off. */
export function ToolCommand({ command }: { command: string }) {
  return (
    <div className="tool-command">
      <div className="tool-result-head">
        <span className="result-word">command</span>
      </div>
      <pre className="tool-command-body">{command}</pre>
    </div>
  )
}

/** The result section of an open tool row. Without a result it says so. */
export function ToolResult({ entry }: { entry: ToolEntry }) {
  const text = entry.result?.text ?? ''
  const images = entry.result?.images ?? []
  return (
    <div className="tool-result">
      <div className="tool-result-head">
        <span className="result-word">result</span>
        <span className="result-count">
          {entry.result
            ? resultCountLabel(countLines(text), images.length)
            : 'running'}
        </span>
      </div>
      {entry.result && (text || images.length === 0) ? (
        <div className="tool-result-body">{text || '(no output)'}</div>
      ) : null}
      {images.length > 0 ? (
        <ToolResultImages
          images={images}
          filePath={stringField(entry.input, 'file_path')}
        />
      ) : null}
    </div>
  )
}
