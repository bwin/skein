import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { ContextMeter } from '../model'
import type { TextEntry } from '../model'
import type { QueuedMessage, SessionStatus } from '../sessions'
import {
  countPausedQueueItems,
  hasFailedQueueItem,
  insertRunnableItem,
  orderQueueItems,
  pauseQueueItem,
  reorderQueueItem,
  resumeQueueItem,
  retryQueueItem,
  runnableQueueHead,
  steerQueueItem,
  updateQueueItemText,
} from '../queue-order'
import { AttachmentStrip, type AttachmentDisplay } from '../components/AttachmentStrip'
import { Composer } from '../components/Composer'
import { TextEntryView } from '../components/Transcript'
import { seedAttachmentTray, useSeededAttachments } from '../fixture-kit/attachment-tray'
import { useLocalSettings } from '../fixture-kit/local-settings'
import { SPOOL_DATA_URL as MOCK_ATTACHMENT_IMAGE_DATA_URL } from '../fixture-kit/images'
import { MockInertComposer } from './MockInert'

const CONTEXT: ContextMeter = {
  used: 52_000,
  window: 1_000_000,
  percent: 5.2,
  model: 'claude-opus-4-6',
}

const QUEUE_LIMIT = 8
const ATTACHMENT_LIMIT = 8

const QUEUED_FIXTURES: QueuedMessage[] = [
  {
    id: 'mock-queue-1',
    text: 'Check the exporter entry point before the release build.',
    createdAt: 0,
    state: 'queued',
  },
  {
    id: 'mock-queue-2',
    text: 'Audit src/export/preview.ts for the unused manifest import.',
    createdAt: 0,
    state: 'queued',
  },
  {
    id: 'mock-queue-3',
    text: 'Hold the release notes until the paused chase is resumed.',
    createdAt: 0,
    state: 'queued',
    paused: true,
  },
  {
    id: 'mock-queue-4',
    text: 'Compare the transcript widths at 1440, 800 and 480.',
    createdAt: 0,
    state: 'queued',
  },
  {
    id: 'mock-queue-5',
    text: 'Retry the failed mock send without leaving the page.',
    createdAt: 0,
    state: 'failed',
    error: 'mock send failed — retry is local',
  },
  {
    id: 'mock-queue-6',
    text: 'Check the queue row controls with the keyboard only.',
    createdAt: 0,
    state: 'queued',
  },
  {
    id: 'mock-queue-7',
    text: 'Paused: verify the group actions stay hidden until hover.',
    createdAt: 0,
    state: 'queued',
    paused: true,
  },
  {
    id: 'mock-queue-8',
    text: 'Paused: list the branch-only blocks the shared renderer covers.',
    createdAt: 0,
    state: 'queued',
    paused: true,
  },
]

const ATTACHMENT_FIXTURES: AttachmentDisplay[] = [
  {
    id: 'mock-playground-attach-1',
    kind: 'image',
    mime: 'image/png',
    name: 'spool-sketch.png',
    size: 1_713,
    width: 64,
    height: 64,
    previewUrl: MOCK_ATTACHMENT_IMAGE_DATA_URL,
  },
  {
    id: 'mock-playground-attach-2',
    kind: 'image',
    mime: 'image/png',
    name: 'crop-mask.png',
    size: 2_408,
    width: 64,
    height: 64,
    previewUrl: MOCK_ATTACHMENT_IMAGE_DATA_URL,
  },
  {
    id: 'mock-playground-attach-3',
    kind: 'document',
    mime: 'text/markdown',
    name: 'drafter-notes.md',
    size: 3_842,
  },
  {
    id: 'mock-playground-attach-4',
    kind: 'document',
    mime: 'application/pdf',
    name: 'release-form.pdf',
    size: 184_320,
  },
  {
    id: 'mock-playground-attach-5',
    kind: 'document',
    mime: 'application/json',
    name: 'package-audit.json',
    size: 12_044,
  },
  {
    id: 'mock-playground-attach-6',
    kind: 'document',
    mime: 'text/csv',
    name: 'capture-metrics.csv',
    size: 8_921,
  },
  {
    id: 'mock-playground-attach-7',
    kind: 'image',
    mime: 'image/png',
    name: 'contact-sheet.png',
    size: 4_618,
    width: 64,
    height: 64,
    previewUrl: MOCK_ATTACHMENT_IMAGE_DATA_URL,
  },
  {
    id: 'mock-playground-attach-8',
    kind: 'document',
    mime: 'text/plain',
    name: 'stream-trace.log',
    size: 47_510,
  },
]

function cloneQueue(count: number): QueuedMessage[] {
  return orderQueueItems(
    QUEUED_FIXTURES.slice(0, count).map((item) => ({ ...item })),
  )
}

const ATTACHMENT_SCOPE = 'mock-attachment-playground'

function QueueSetButton({
  count,
  active,
  onSelect,
}: {
  count: number
  active: boolean
  onSelect: (count: number) => void
}) {
  return (
    <button
      type="button"
      className="btn mock-playground-set"
      aria-pressed={active}
      onClick={() => onSelect(count)}
    >
      {count}
    </button>
  )
}

/**
 * The control bar above a playground's composer. A press on one of its buttons
 * is not a press outside the card: it neither folds the card nor takes focus
 * from it. Any other press outside the card still folds it, as in the app.
 */
function PlaygroundBar({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Window capture runs before the card's outside-press listener on the
    // document; the cancelled press moves no focus, also on a disabled button.
    const keepCard = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Element) || !target.closest('button')) return
      if (!ref.current?.contains(target)) return
      event.stopPropagation()
      event.preventDefault()
    }
    window.addEventListener('pointerdown', keepCard, true)
    return () => window.removeEventListener('pointerdown', keepCard, true)
  }, [])
  return (
    <div ref={ref} className="mock-playground-bar">
      {children}
    </div>
  )
}

/** Real Composer + QueuePanel with an entirely local QueuedMessage[]. */
export function MockQueuePlayground() {
  const [queue, setQueue] = useState<QueuedMessage[]>(() => cloneQueue(3))
  const [notice, setNotice] = useState('')
  const [last, setLast] = useState('ready')
  const [status, setStatus] = useState<SessionStatus>('working')
  const [requesting, setRequesting] = useState(true)
  const settings = useLocalSettings({ status, value: { effort: 'high' } })
  const [visibleRows, setVisibleRows] = useState(5)
  const addSeq = useRef(0)

  const setCount = (count: number) => {
    setQueue(cloneQueue(Math.min(QUEUE_LIMIT, Math.max(0, count))))
    setNotice('')
    setLast(`set ${count} queued prompt${count === 1 ? '' : 's'}`)
  }

  const add = () => {
    if (queue.length >= QUEUE_LIMIT) return
    addSeq.current += 1
    const sequence = addSeq.current
    setQueue((current) =>
      insertRunnableItem(current, {
        id: `mock-queue-added-${sequence}`,
        text: `Queued follow-up ${sequence}: check the next shell state before sending.`,
        createdAt: 0,
        state: 'queued',
      }),
    )
    setNotice('')
    setLast('added one runnable prompt above the paused group')
  }

  const pauseFirst = () => {
    const target = queue.find(
      (item) => item.state === 'queued' && item.paused !== true,
    )
    if (!target) return
    setQueue((current) => pauseQueueItem(current, target.id))
    setNotice('')
    setLast('paused the first runnable prompt')
  }

  const resumeFirst = () => {
    const target = queue.find(
      (item) => item.state === 'queued' && item.paused === true,
    )
    if (!target) return
    setQueue((current) => resumeQueueItem(current, target.id))
    setNotice('')
    setLast('resumed a paused prompt · moved to the runnable bottom')
  }

  // The row the drain would send next; accepting it takes it out of the queue.
  const sending = queue.find((item) => item.state === 'sending')
  const next = hasFailedQueueItem(queue) ? null : runnableQueueHead(queue)
  const sendNext = () => {
    if (!sending && next?.state !== 'queued') return
    setQueue((current) =>
      sending
        ? current.filter((item) => item.id !== sending.id)
        : current.map((item) =>
            item.id === next?.id ? { ...item, state: 'sending' } : item,
          ),
    )
    setNotice('')
    setLast(sending ? 'accepted the sent prompt · left the queue' : 'sending the next prompt')
  }

  const pausedCount = countPausedQueueItems(queue)
  const runnableCount = queue.filter(
    (item) => item.state === 'queued' && item.paused !== true,
  ).length
  const pausedPreviewText =
    queue.find((item) => item.paused === true)?.text ??
    'Hold the release note until the paused chase is resumed.'
  const pausedBadgeEntry: TextEntry = {
    kind: 'text',
    key: 'mock-paused-badge',
    role: 'user',
    text: pausedPreviewText,
    parentToolUseId: null,
    order: 0,
    messageId: null,
    queueState: 'queued',
    queuePaused: true,
  }
  const countLabel = `${queue.length} / ${QUEUE_LIMIT} rows${
    pausedCount > 0 ? ` · ${pausedCount} paused` : ''
  }`

  return (
    <div
      className="mock-playground"
      data-playground="queue"
      style={{ '--queue-visible-rows': String(visibleRows) } as CSSProperties}
    >
      <PlaygroundBar>
        <div className="mock-playground-group" role="group" aria-label="Set queue size">
          <span className="mock-playground-label">queued</span>
          {[0, 3, 8].map((count) => (
            <QueueSetButton
              key={count}
              count={count}
              active={queue.length === count}
              onSelect={setCount}
            />
          ))}
          <button
            type="button"
            className="btn mock-playground-add"
            disabled={queue.length >= QUEUE_LIMIT}
            onClick={add}
          >
            add
          </button>
          <button
            type="button"
            className="btn mock-playground-add"
            disabled={runnableCount === 0}
            onClick={pauseFirst}
          >
            pause
          </button>
          <button
            type="button"
            className="btn mock-playground-add"
            disabled={pausedCount === 0}
            onClick={resumeFirst}
          >
            resume
          </button>
          <button
            type="button"
            className="btn mock-playground-add mock-playground-swap"
            disabled={!sending && next?.state !== 'queued'}
            onClick={sendNext}
          >
            <span aria-hidden={Boolean(sending)}>send</span>
            <span aria-hidden={!sending}>accept</span>
          </button>
        </div>
        <div
          className="mock-playground-group"
          role="group"
          aria-label="Visible queue rows"
        >
          <span className="mock-playground-label">rows</span>
          {[2, 5, 8].map((count) => (
            <button
              key={count}
              type="button"
              className="btn mock-playground-set"
              aria-pressed={visibleRows === count}
              onClick={() => {
                setVisibleRows(count)
                setLast(`visible rows · ${count}`)
              }}
            >
              {count}
            </button>
          ))}
        </div>
        <span className="mock-playground-count" aria-live="polite">
          {countLabel} · {visibleRows} rows
        </span>
        <span className="mock-playground-last" aria-live="polite">
          {last}
        </span>
      </PlaygroundBar>

      <MockInertComposer>
        <div className="mock-playground-card">
          <Composer
            sessionId="mock-queue-playground"
            status={status}
            stopping={false}
            requesting={requesting}
            queueCount={queue.length}
            queue={queue}
            queueNotice={notice}
            onCancelQueued={(id) => {
              setQueue((current) => current.filter((item) => item.id !== id))
              setNotice('')
              setLast('cancelled a queued prompt')
            }}
            onRetryQueued={(id) => {
              setQueue((current) => retryQueueItem(current, id))
              setNotice('')
              setLast('retried the failed prompt')
            }}
            onReorderQueued={(id, before) => {
              setQueue((current) => reorderQueueItem(current, id, before))
              setLast('reordered inside one group')
            }}
            onSteerQueued={(id) => {
              setQueue((current) => steerQueueItem(current, id))
              setLast('steered a runnable prompt to the front')
            }}
            onPauseQueued={(id) => {
              setQueue((current) => pauseQueueItem(current, id))
              setNotice('')
              setLast('paused a prompt · moved to the paused bottom')
            }}
            onResumeQueued={(id) => {
              setQueue((current) => resumeQueueItem(current, id))
              setNotice('')
              setLast('resumed a prompt · moved to the runnable bottom')
            }}
            onUpdatePausedQueued={(id, text) => {
              const next = updateQueueItemText(queue, id, text)
              if (next === queue) return false
              setQueue(next)
              setNotice('')
              setLast('edited a paused prompt in place')
              return true
            }}
            onQueuePaused={async (text, attachmentIds) => {
              if (!text.trim() && !attachmentIds.length) return false
              if (queue.length >= QUEUE_LIMIT) {
                setNotice('queue cap · 8 prompts already held')
                return false
              }
              addSeq.current += 1
              setQueue((current) =>
                orderQueueItems([
                  ...current,
                  {
                    id: `mock-queue-paused-${addSeq.current}`,
                    text: text.trim(),
                    createdAt: 0,
                    state: 'queued',
                    attachments: attachmentIds,
                    paused: true,
                  },
                ]),
              )
              setNotice('')
              setLast('queued paused · not sent until resumed')
              return true
            }}
            onEditQueued={(id) => {
              const item = queue.find((entry) => entry.id === id)
              if (!item || item.state === 'sending' || item.paused) return null
              setQueue((current) =>
                current.filter((entry) => entry.id !== id),
              )
              setLast('moved a prompt back into the composer')
              return item.text
            }}
            error={null}
            onSend={async (text) => {
              const prompt = text.trim()
              if (!prompt) return false
              if (queue.length >= QUEUE_LIMIT) {
                setNotice('queue cap · 8 prompts already held')
                return false
              }
              addSeq.current += 1
              setQueue((current) =>
                insertRunnableItem(current, {
                  id: `mock-queue-sent-${addSeq.current}`,
                  text: prompt,
                  createdAt: 0,
                  state: 'queued',
                }),
              )
              setNotice('')
              setLast('accepted a runnable local prompt')
              return true
            }}
            onInterrupt={async () => {
              setRequesting(false)
              setStatus('active')
              setLast('stopped the local turn · queue kept')
              return true
            }}
            onStopAll={async () => {
              setRequesting(false)
              setStatus('active')
              setQueue([])
              setNotice('queued messages dropped locally')
              setLast('stopped all · queue dropped')
              return true
            }}
            appliedModel="claude-opus-4-6"
            appliedEffort={settings.view.value.effort}
            settings={settings}
            context={CONTEXT}
            sessionTitle="Queue playground"
            defaultExpanded
          />
        </div>
      </MockInertComposer>

      <div
        className="mock-playground-preview"
        aria-label="Paused transcript badge"
      >
        <span className="mock-playground-label">transcript · paused badge</span>
        <TextEntryView entry={pausedBadgeEntry} />
      </div>

      <p className="mock-playground-note">
        The real Composer and QueuePanel render this local array. Pause, resume,
        edits, cancel, retry, reorder, steer, send and “Queue
        paused” only touch this page; the order is queued → failed → paused and
        paused rows are never sent. A failed row holds the queue until retry,
        edit or cancel; retry puts it at the front. Send marks the row the app
        sends next as sending; accept takes it out, as an accepted send does. The rows control applies a local 2/5/8
        visible-item cap with the same queue-body scroll as the app setting. Drag
        grips and every row action reveal only within the hovered or focused
        group. The transcript specimen uses the real optimistic row and shows a
        dashed PAUSED badge. Escape in the focused expanded prompt folds the
        card to compact and keeps the prompt; Escape on the compact card is
        unclaimed. The buttons above keep the card as it is; any other press
        outside folds it. No queue is stored, no prompt is posted.
      </p>
    </div>
  )
}

/** Real Composer + AttachmentStrip over a tray seeded with synthetic files. */
export function MockAttachmentPlayground() {
  const attachments = useSeededAttachments(ATTACHMENT_SCOPE)
  /** How many files were seeded, until they are shown. */
  const seeded = useRef<number | null>(null)
  const shown = useRef(0)
  const [last, setLast] = useState('ready')
  const settings = useLocalSettings({ status: 'active', value: { effort: 'high' } })

  const seed = (items: AttachmentDisplay[]) => {
    seeded.current = items.length
    seedAttachmentTray(ATTACHMENT_SCOPE, items)
  }
  useLayoutEffect(() => seed(ATTACHMENT_FIXTURES.slice(0, 3)), [])

  // A chip can also leave through its own button in the composer.
  useEffect(() => {
    const count = attachments.length
    if (seeded.current === null && count < shown.current) {
      setLast('removed a synthetic attachment')
    }
    if (seeded.current === count) seeded.current = null
    shown.current = count
  }, [attachments])

  const setCount = (count: number) => {
    seed(ATTACHMENT_FIXTURES.slice(0, count))
    setLast(`set ${count} attachment${count === 1 ? '' : 's'}`)
  }

  const add = () => {
    if (attachments.length >= ATTACHMENT_LIMIT) return
    const next = ATTACHMENT_FIXTURES.find(
      (item) => !attachments.some((current) => current.id === item.id),
    )
    if (!next) return
    seed([...attachments, next])
    setLast(`added ${next.name}`)
  }

  const countLabel = `${attachments.length} / ${ATTACHMENT_LIMIT} attached`
  return (
    <div className="mock-playground" data-playground="attachment">
      <PlaygroundBar>
        <div
          className="mock-playground-group"
          role="group"
          aria-label="Set attachment count"
        >
          <span className="mock-playground-label">attached</span>
          {[0, 3, 8].map((count) => (
            <QueueSetButton
              key={count}
              count={count}
              active={attachments.length === count}
              onSelect={setCount}
            />
          ))}
          <button
            type="button"
            className="btn mock-playground-add"
            disabled={attachments.length >= ATTACHMENT_LIMIT}
            onClick={add}
          >
            add
          </button>
        </div>
        <span className="mock-playground-count" aria-live="polite">
          {countLabel}
        </span>
        <span className="mock-playground-last" aria-live="polite">
          {last}
        </span>
      </PlaygroundBar>

      <MockInertComposer onBlocked={setLast}>
        <div className="mock-playground-card">
          <Composer
            sessionId={ATTACHMENT_SCOPE}
            status="active"
            stopping={false}
            requesting={false}
            queueCount={0}
            error={null}
            onSend={async (text) => {
              const prompt = text.trim()
              if (!prompt) return false
              setLast(
                `accepted a local prompt with ${attachments.length} attachment${
                  attachments.length === 1 ? '' : 's'
                }`,
              )
              seed([])
              return true
            }}
            onInterrupt={async () => false}
            onStopAll={async () => false}
            appliedModel="claude-opus-4-6"
            appliedEffort={settings.view.value.effort}
            settings={settings}
            context={CONTEXT}
            sessionTitle="Attachment playground"
            defaultExpanded
          />
        </div>
      </MockInertComposer>

      <div className="mock-playground-preview" aria-label="Attachment strip preview">
        <span className="mock-playground-label">strip · same chips</span>
        <AttachmentStrip
          attachments={attachments}
          label="Synthetic attachments"
          onRemove={(id) =>
            seedAttachmentTray(
              ATTACHMENT_SCOPE,
              attachments.filter((item) => item.id !== id),
            )
          }
        />
      </div>

      <p className="mock-playground-note">
        Both strips show this composer’s tray, seeded with synthetic files. Remove
        and send work on it; attach, paste and drop are off and nothing is uploaded.
      </p>
    </div>
  )
}
