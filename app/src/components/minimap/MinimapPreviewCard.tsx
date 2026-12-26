import type { RefObject } from 'react'
import { countOf } from '../transcript/count-of'
import type { MinimapPreview } from './preview'

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

function PreviewBody({ preview }: { preview: MinimapPreview }) {
  if (preview.report) {
    return (
      <div className="session-minimap-preview-cut">
        <span className="session-minimap-preview-k">report</span>
        <p className="session-minimap-preview-line">{preview.opening}</p>
      </div>
    )
  }
  if (preview.role === 'assistant' && !preview.hasText) {
    return (
      <div className="session-minimap-preview-cut">
        <span className="session-minimap-preview-k">activity</span>
        <p className="session-minimap-preview-line">{preview.summary}</p>
      </div>
    )
  }
  return (
    <>
      <p className="session-minimap-preview-line">{preview.opening}</p>
      {preview.showEllipsis ? (
        <>
          <span className="session-minimap-preview-ellipsis" aria-hidden="true">
            …
          </span>
          <p className="session-minimap-preview-line">{preview.closing}</p>
        </>
      ) : null}
    </>
  )
}

/** The hover card of one half-turn. It is absolute, so nothing reflows. */
export function MinimapPreviewCard({
  preview,
  cardRef,
}: {
  preview: MinimapPreview
  cardRef: RefObject<HTMLDivElement>
}) {
  const previewKind = preview.report ? 'hand-back' : preview.role
  return (
    <div
      ref={cardRef}
      className={`session-minimap-preview is-${previewKind}`}
      data-minimap-preview={previewKind}
      aria-hidden="true"
    >
      <div className="session-minimap-preview-head">
        <i className="session-minimap-preview-dot" />
        <span className="session-minimap-preview-role">
          {preview.report?.label ?? preview.role}
        </span>
        <span className="session-minimap-preview-block">
          turn {preview.turn} / {preview.total}
        </span>
      </div>
      <div className="session-minimap-preview-body">
        <PreviewBody preview={preview} />
      </div>
      <div className="session-minimap-preview-foot">
        {preview.report ? (
          <span>
            {preview.report.lines === null
              ? '—'
              : countOf(preview.report.lines, 'line')}
          </span>
        ) : (
          <span>
            {plural(preview.tools, 'tool')} · {plural(preview.thoughts, 'thought')}{' '}
            · {plural(preview.attachments, 'attachment')}
          </span>
        )}
      </div>
    </div>
  )
}
