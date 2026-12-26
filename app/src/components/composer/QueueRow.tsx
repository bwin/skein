import { isQueueItemPaused } from '../../queue-order'
import { formatBytes } from '../../format'
import type { UploadedAttachment } from '../../attachments'
import { NOT_ON_SERVER, useFiles, useKnownFiles } from '../../known-files'
import type { QueuedMessage } from '../../sessions'
import { GripIcon } from '../ui/icons'
import { Tooltip } from '../Tooltip'
import { QueueRowActions } from './QueueRowActions'
import type { QueueActions } from './QueueRowActions'
import type { QueueDrag } from './useQueueDrag'

/** The in-place edit of one paused row. */
export interface PausedEdit {
  id: string
  text: string
  onChange: (text: string) => void
  save: () => void
  cancel: () => void
}

export interface QueueRowProps {
  item: QueuedMessage
  /** DOM id; its group's label refers to it. */
  id: string
  /** The group it is shown in. Hover anywhere in a group reveals its actions. */
  group: string
  /** Position in the whole queue, from 0. */
  index: number
  actions: QueueActions
  drag: QueueDrag
  /** False when the queue cannot be reordered: the row has no grip. */
  reorderable: boolean
  edit: PausedEdit | null
  onEditInPlace?: () => void
}

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/** One line of at most `limit` characters, for labels and short cells. */
function shorten(text: string, limit: number): string {
  const line = flat(text)
  return line.length > limit ? `${line.slice(0, limit - 1)}…` : line
}

const plural = (count: number) => `${count} file${count === 1 ? '' : 's'}`

type KnownFile = UploadedAttachment | null

/**
 * What a row is called: its prompt, or its files when it has no text. Right
 * after a page reload the names are not known yet, only how many files there are.
 */
function rowText({ text }: QueuedMessage, files: KnownFile[]): string {
  if (text.trim()) return text
  if (files.length === 0) return 'empty prompt'
  const names = files.flatMap((file) => file?.name ?? [])
  const unnamed = files.length - names.length
  if (names.length === 0) return `${plural(unnamed)} without a prompt`
  return [...names, ...(unnamed > 0 ? [plural(unnamed)] : [])].join(', ')
}

/** The files with their sizes, for the tooltip of their count. */
function useFilesHint(ids: string[], files: KnownFile[]): string {
  const missing = useKnownFiles((state) => state.missing)
  const known = files.flatMap((file) =>
    file ? `${file.name} (${formatBytes(file.size)})` : [],
  )
  const gone = ids.filter((id) => missing[id]).length
  const count = `${files.length} attachment${files.length === 1 ? '' : 's'} sent with this prompt`
  const list = [...known, ...(gone > 0 ? [`${gone} ${NOT_ON_SERVER}`] : [])]
  return list.length > 0 ? `${count}: ${list.join(', ')}` : count
}

function EditField({ edit, label }: { edit: PausedEdit; label: string }) {
  return (
    <input
      className="composer-queue-input"
      value={edit.text}
      autoFocus
      spellCheck={false}
      aria-label={label}
      onChange={(event) => edit.onChange(event.currentTarget.value)}
      onFocus={({ currentTarget: field }) =>
        field.setSelectionRange(field.value.length, field.value.length)
      }
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== 'Escape') return
        event.preventDefault()
        if (event.key === 'Enter') edit.save()
        else edit.cancel()
      }}
    />
  )
}

/** The prompt on one line, its file count and, for a failed row, the reason. */
function RowText({ item, files }: { item: QueuedMessage; files: KnownFile[] }) {
  const text = rowText(item, files)
  const hint = useFilesHint(item.attachments ?? [], files)
  const reason = item.state === 'failed' ? item.error : undefined
  return (
    <>
      {/* The reason is here too: a narrow row has no room for its own cell. */}
      <Tooltip content={reason ? `${text}\n${reason}` : text}>
        <span className="composer-queue-text">{flat(text)}</span>
      </Tooltip>
      {files.length > 0 ? (
        <Tooltip content={hint}>
          <span className="composer-queue-files">{plural(files.length)}</span>
        </Tooltip>
      ) : null}
      {reason ? (
        <Tooltip content={reason}>
          <span className="composer-queue-error">{shorten(reason, 38)}</span>
        </Tooltip>
      ) : null}
    </>
  )
}

export function QueueRow({
  item,
  id,
  group,
  index,
  actions,
  drag,
  reorderable,
  edit,
  onEditInPlace,
}: QueueRowProps) {
  const files = useFiles(item.attachments ?? [])
  const paused = isQueueItemPaused(item)
  const word = paused ? 'paused' : item.state
  const describe = (action: string, note = '') =>
    `${action} message ${index + 1}${note}: ${shorten(rowText(item, files), 92)}`
  const dragging = drag.dragId === item.id
  return (
    <div
      id={id}
      data-group={group}
      className={`composer-queue-row is-${item.state}${paused ? ' is-paused' : ''}${
        dragging ? ' is-dragging' : ''
      }`}
      role="listitem"
      {...drag.rowProps(item)}
    >
      {item.state === 'queued' && reorderable ? (
        <Tooltip content="Drag to reorder · Arrow Up/Down">
          <button
            type="button"
            className="composer-queue-grip"
            aria-label={describe(`Reorder ${word}`)}
            {...drag.gripProps(item)}
          >
            <GripIcon />
          </button>
        </Tooltip>
      ) : null}
      <span className={`composer-queue-state is-${word}`}>{word}</span>
      {edit ? (
        <EditField edit={edit} label={describe('Edit paused')} />
      ) : (
        <RowText item={item} files={files} />
      )}
      <QueueRowActions
        item={item}
        paused={paused}
        describe={describe}
        actions={actions}
        edit={
          edit && {
            canSave:
              edit.text.trim() !== '' || (item.attachments?.length ?? 0) > 0,
            save: edit.save,
            cancel: edit.cancel,
          }
        }
        onEditInPlace={onEditInPlace}
      />
    </div>
  )
}
