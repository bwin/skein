import { useState } from 'react'
import {
  MINIMAP_SCALE_DEFAULT,
  TRANSCRIPT_WIDTH_DEFAULT,
  COMPOSER_WIDTH_DEFAULT,
  MINIMAP_SCALE_MIN,
  MINIMAP_SCALE_MAX,
  formatMinimapScale,
  TRANSCRIPT_WIDTH_MIN,
  TRANSCRIPT_WIDTH_MAX,
  formatWidthRem,
  COMPOSER_WIDTH_MIN,
  COMPOSER_WIDTH_MAX,
} from '../../settings'
import { AttachmentStrip } from '../../components/AttachmentStrip'
import { RangeField } from '../../components/ui/RangeField'
import type { AttachmentDisplay } from '../../components/AttachmentStrip'
import { EXPORT_MAP_DATA_URL as SB_IMAGE_DATA_URL } from '../../fixture-kit/images'
const FORM_ATTACHMENTS: AttachmentDisplay[] = [
  {
    id: 'sbx-form-image',
    kind: 'image',
    mime: 'image/png',
    name: 'export-map.png',
    size: 3_570,
    previewUrl: SB_IMAGE_DATA_URL,
  },
  {
    id: 'sbx-form-doc',
    kind: 'document',
    mime: 'text/markdown',
    name: 'review-notes.md',
    size: 3_842,
  },
]

export function FormWidths({ onAction }: { onAction: (text: string) => void }) {
  const [minimapScale, setMinimapScale] = useState(MINIMAP_SCALE_DEFAULT)
  const [transcriptWidth, setTranscriptWidth] = useState(
    TRANSCRIPT_WIDTH_DEFAULT,
  )
  const [composerWidth, setComposerWidth] = useState(COMPOSER_WIDTH_DEFAULT)

  return (
    <section className="sb-form-card">
      <div className="sb-form-head">
        <span className="sb-cell-label">layout widths</span>
        <span className="sb-readout">rem · px</span>
      </div>
      <RangeField
        id="sb-forms-minimap-scale"
        label="Minimap scale"
        min={MINIMAP_SCALE_MIN}
        max={MINIMAP_SCALE_MAX}
        step={0.005}
        value={minimapScale}
        valueText={formatMinimapScale(minimapScale)}
        note="0.02–0.40× · map px per transcript px"
        onChange={(value) => {
          setMinimapScale(value)
          onAction('changed the minimap scale')
        }}
      />
      <RangeField
        id="sb-forms-transcript-width"
        label="Transcript width"
        min={TRANSCRIPT_WIDTH_MIN}
        max={TRANSCRIPT_WIDTH_MAX}
        step={0.25}
        value={transcriptWidth}
        valueText={formatWidthRem(transcriptWidth)}
        note="40–90rem · shell reading column"
        onChange={(value) => {
          setTranscriptWidth(value)
          onAction('changed the transcript width')
        }}
      />
      <RangeField
        id="sb-forms-composer-width"
        label="Composer width"
        min={COMPOSER_WIDTH_MIN}
        max={COMPOSER_WIDTH_MAX}
        step={0.25}
        value={composerWidth}
        valueText={formatWidthRem(composerWidth)}
        note="30–70rem · shell composer card"
        onChange={(value) => {
          setComposerWidth(value)
          onAction('changed the composer width')
        }}
      />
    </section>
  )
}

export function FormAttachments({ onAction }: { onAction: (text: string) => void }) {
  const [attachments, setAttachments] = useState<AttachmentDisplay[]>(
    FORM_ATTACHMENTS,
  )

  return (
    <section className="sb-form-card sb-form-card--wide">
      <div className="sb-form-head">
        <span className="sb-cell-label">attachments</span>
        <span className="sb-readout">
          {attachments.length} local chip{attachments.length === 1 ? '' : 's'}
        </span>
      </div>
      <AttachmentStrip
        attachments={attachments}
        onRemove={(id) => {
          setAttachments((current) =>
            current.filter((item) => item.id !== id),
          )
          onAction('removed an attachment locally')
        }}
      />
      <div className="sb-form-inline">
        <button
          type="button"
          className="btn btn-small"
          onClick={() => {
            setAttachments(FORM_ATTACHMENTS)
            onAction('restored the attachment chips')
          }}
        >
          reset chips
        </button>
        <span className="sb-note">
          The real AttachmentStrip; remove is local. No file chooser, upload,
          bridge or network request runs here.
        </span>
      </div>
    </section>
  )
}
