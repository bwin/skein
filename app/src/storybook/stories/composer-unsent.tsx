import { useLayoutEffect, useState } from 'react'
import type { AttachmentDisplay } from '../../components/AttachmentStrip'
import { Composer } from '../../components/Composer'
import { QueuePanel } from '../../components/QueuePanel'
import { seedAttachmentTray, seedFiles } from '../../fixture-kit/attachment-tray'
import { useLocalSettings } from '../../fixture-kit/local-settings'
import { SB_QUEUED_ONE, SB_QUEUED_TWO } from '../../fixture-kit/specimens/audit-queue'
import { SB_CONTEXT } from '../../fixture-kit/specimens/surfaces'
import { MODEL } from '../../fixture-kit/workspace'
import { retryQueueItem } from '../../queue-order'
import type { QueuedMessage } from '../../sessions'
import type { CoverageRow, Ordered, Story, StoryContext } from './types'

const SCOPE = 'sbx-composer-unsent'

/** Ids per variant: a preview that has been asked for is not asked for again. */
const image = (variant: string): AttachmentDisplay => ({
  id: `sbx-unsent-image-${variant}`,
  fileId: `sbx-unsent-image-${variant}`,
  kind: 'image',
  mime: 'image/png',
  name: 'export-map.png',
  size: 3_570,
})
const notes = (variant: string): AttachmentDisplay => ({
  id: `sbx-unsent-notes-${variant}`,
  fileId: `sbx-unsent-notes-${variant}`,
  kind: 'document',
  mime: 'text/markdown',
  name: 'review-notes.md',
  size: 3_842,
})
const interrupted: AttachmentDisplay = {
  id: 'sbx-unsent-interrupted',
  kind: 'document',
  mime: 'text/plain',
  name: 'build-log.txt',
  size: 48_200,
  status: 'error',
  error: 'upload interrupted by the reload, attach it again',
}

function seedTray(variant: string) {
  const files = [image(variant), notes(variant)]
  if (variant === 'loading') seedFiles([])
  else if (variant === 'missing') seedFiles([files[0]], [files[1].id])
  else seedFiles(files)
  seedAttachmentTray(SCOPE, variant === 'interrupted' ? [...files, interrupted] : files)
}

function UnsentFilesStory({ variant }: StoryContext) {
  const settings = useLocalSettings({ status: 'active', value: { effort: 'high' }, last: { model: MODEL } })
  const [last, setLast] = useState('nothing sent')
  useLayoutEffect(() => seedTray(variant), [variant])
  return (
    <div className="sb-composer-story">
      <Composer
        sessionId={SCOPE}
        status="active"
        stopping={false}
        requesting={false}
        queueCount={0}
        error={null}
        appliedModel={MODEL}
        appliedEffort={settings.view.value.effort}
        settings={settings}
        context={SB_CONTEXT}
        sessionTitle="Files after a reload"
        onSend={async () => {
          setLast('sent (local only)')
          return true
        }}
        onInterrupt={async () => false}
        onStopAll={async () => false}
        defaultExpanded
      />
      <div className="sb-inline-tools">
        <span className="sb-note">{last} · removing a file sends no request</span>
        <button type="button" className="btn btn-small" onClick={() => seedTray(variant)}>
          reset
        </button>
      </div>
    </div>
  )
}

function queueItems(variant: string): QueuedMessage[] {
  const picture = image(`queue-${variant}`).id
  const text = notes(`queue-${variant}`).id
  return [
    { ...SB_QUEUED_ONE, attachments: [picture] },
    {
      ...SB_QUEUED_TWO,
      id: 'sbx-unsent-failed',
      text: '',
      state: 'failed',
      error: 'request timed out',
      attachments: [text],
    },
    { ...SB_QUEUED_TWO, id: 'sbx-unsent-paused', text: '', paused: true, attachments: [picture, text] },
  ]
}

function QueueFilesStory({ variant }: StoryContext) {
  const [items, setItems] = useState(() => queueItems(variant))
  useLayoutEffect(() => {
    const files = [image(`queue-${variant}`), notes(`queue-${variant}`)]
    if (variant === 'loading') seedFiles([])
    else if (variant === 'missing') seedFiles([files[0]], [files[1].id])
    else seedFiles(files)
  }, [variant])
  return (
    <div className="sb-panel sb-queue-panel">
      <QueuePanel
        items={items}
        notice=""
        onCancel={(id) => setItems((current) => current.filter((item) => item.id !== id))}
        onRetry={(id) => setItems((current) => retryQueueItem(current, id))}
      />
      <div className="sb-inline-tools">
        <span className="sb-note">Rows as they come back after a page reload. Cancel and retry are local.</span>
        <button type="button" className="btn btn-small" onClick={() => setItems(queueItems(variant))}>
          reset
        </button>
      </div>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'composer-unsent-files',
    order: 2510,
    level: 'composites',
    title: 'Files after a reload',
    blurb:
      'The tray of an unsent prompt that came back after a page reload. The server keeps the files; the browser keeps their ids, names and sizes.',
    source: 'app/src/attachment-tray.ts',
    variants: [
      { id: 'loading', label: 'before the server answers' },
      { id: 'ready', label: 'ready' },
      { id: 'missing', label: 'gone from the server' },
      { id: 'interrupted', label: 'interrupted upload' },
    ],
    layout: 'pad',
    previewHeight: 240,
    canvasHeight: 420,
    notes: [
      'Names and sizes are stored with the prompt, so the chips are complete at once; a picture replaces its mark in the same box.',
      'A file the server no longer has, and one whose upload the reload cut off, are failed items: they say why, block the send and can be removed.',
      'When the server cannot be asked, no file is called missing.',
      'With ready files and an empty field the send button is enabled: files alone are a prompt. With a failed or uploading file, or with nothing at all, it is not, and says why.',
    ],
    behavior: ['Remove a chip; reset brings the files back. Nothing is asked of a server here.'],
    accessibility: ['The reason is text in the second line of the chip and in its tooltip.'],
    usedIn: [
      { label: 'Composer', href: '#/composites/composer' },
      { label: 'SessionView, draft state', href: '#/views/draft-view' },
    ],
    render: (context) => <UnsentFilesStory key={context.variant} {...context} />,
  },
  {
    id: 'queue-files',
    order: 2520,
    level: 'controls',
    title: 'Queued files after a reload',
    blurb:
      'Waiting, failed and paused prompts with files. The queue stores ids; names and sizes come from the server.',
    source: 'app/src/components/composer/QueueRow.tsx',
    variants: [
      { id: 'loading', label: 'before the server answers' },
      { id: 'known', label: 'names known' },
      { id: 'missing', label: 'one gone from the server' },
    ],
    layout: 'pad',
    previewHeight: 220,
    canvasHeight: 360,
    notes: [
      'A row without text is called by its file names; until they are known, by their number.',
      'The tooltip of the file count lists every file with its size, and says how many are no longer on the server.',
    ],
    behavior: ['Hover the file count for the list. Cancel and retry change this story only.'],
    accessibility: ['The labels of the row actions use the same name as the row.'],
    usedIn: [{ label: 'QueuePanel', href: '#/controls/queue-panel' }],
    render: (context) => <QueueFilesStory key={context.variant} {...context} />,
  },
]

export const coverage: Ordered<CoverageRow>[] = [
  {
    file: 'AttachmentChip.tsx',
    order: 2510,
    status: 'parent',
    note: 'One file of the strip: thumbnail or mark, name, size and type or why it failed, remove. Shown in the attachment-strip and composer-unsent-files stories.',
  },
]
