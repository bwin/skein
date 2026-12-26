import { useState, useRef, useEffect, useCallback, type CSSProperties } from 'react'
import type { QueuedMessage, SessionStatus } from '../../sessions'
import {
  countPausedQueueItems,
  orderQueueItems,
  pauseQueueItem,
  resumeQueueItem,
  retryQueueItem,
  updateQueueItemText,
  insertRunnableItem,
} from '../../queue-order'
import { ComposerDock } from '../../components/ComposerDock'
import { useLocalSettings } from '../../fixture-kit/local-settings'
import { SB_QUEUED_ONE, SB_QUEUED_TWO } from '../../fixture-kit/specimens/audit-queue'
import { SB_PRIMARY_SESSION } from '../../fixture-kit/specimens/store-records'
import { SB_CONTEXT } from '../../fixture-kit/specimens/surfaces'
import { MODEL } from '../../fixture-kit/workspace'
import { useDictationBridge } from './dictation-bridge'
import type { Ordered, Story, StoryContext } from './types'
import { VisibleRowsButtons } from './visible-rows'
import { afterFrames, editQueuedItem, moveQueuedItem, steerQueuedItem } from './shared'

function ComposerDockSurface(context: StoryContext) {
  const ready = useDictationBridge(context.platform)
  return ready ? <ComposerDockStory key={context.platform} {...context} /> : null
}

const HELD_ROW: QueuedMessage = {
  ...SB_QUEUED_ONE,
  id: 'sbx-dock-paused-1',
  text: 'Hold the release note in the paused group.',
  state: 'queued',
  paused: true,
}

const ENDED_NOTICE = "Claude's process ended · 3 prompts wait until you send or resume one"

const seedQueue = (variant: string): QueuedMessage[] => {
  if (variant === 'paused' || variant === 'ended') {
    return orderQueueItems([
      { ...SB_QUEUED_ONE, state: 'queued' },
      { ...SB_QUEUED_TWO, state: 'queued' },
      HELD_ROW,
    ])
  }
  if (variant === 'sending') return [{ ...SB_QUEUED_ONE, state: 'sending' }]
  if (variant === 'sending-paused') return [{ ...SB_QUEUED_ONE, state: 'sending' }, HELD_ROW]
  return ['queued', 'idle', 'context', 'compaction'].includes(variant)
    ? [SB_QUEUED_ONE, SB_QUEUED_TWO]
    : []
}

const seedNotice = (variant: string): string => {
  if (variant === 'ended') return ENDED_NOTICE
  return variant === 'dropped' ? 'queued messages dropped locally' : ''
}

const seedStatus = (variant: string): SessionStatus => {
  if (variant === 'ended') return 'exited'
  if (variant === 'idle') return 'active'
  return seedQueue(variant).length > 0 ? 'working' : 'active'
}

function ComposerDockStory({ variant, preview }: StoryContext) {
  const [queue, setQueue] = useState<QueuedMessage[]>([])
  const [notice, setNotice] = useState('')
  const [status, setStatus] = useState<SessionStatus>('working')
  const [requesting, setRequesting] = useState(true)
  const settings = useLocalSettings({ status, value: { effort: 'high' }, last: { model: MODEL } })
  const { reset: resetSettings } = settings
  const [last, setLast] = useState('idle')
  const [visibleRows, setVisibleRows] = useState(5)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const pausedCount = countPausedQueueItems(queue)
  const compaction =
    variant === 'compaction'
      ? {
          phase: 'working' as const,
          queued: queue.filter(
            (item) => item.state === 'queued' && !item.paused,
          ).length,
        }
      : null
  const seed = useCallback(() => {
    const next = seedStatus(variant)
    setQueue(seedQueue(variant))
    setNotice(seedNotice(variant))
    setStatus(next)
    setRequesting(next === 'working')
    resetSettings()
    setLast('idle')
    setVisibleRows(5)
  }, [variant, resetSettings])
  useEffect(seed, [seed])

  // The v09 card starts as a 44px bar. Detail views open it so the queue and
  // prompt are visible; previews stay compact and inert.
  useEffect(() => {
    if (preview) return
    let frame = 0
    const first = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        rootRef.current
          ?.querySelector<HTMLButtonElement>('.composer .composer-mini')
          ?.click()
      })
    })
    return () => {
      cancelAnimationFrame(first)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [preview, variant])

  // Keep one detail variant on the context popover so the dock shows the same
  // ring/popover as the standalone Composer.
  useEffect(() => {
    if (preview || variant !== 'context') return
    return afterFrames(5, () => {
      rootRef.current
        ?.querySelector<HTMLButtonElement>('.composer-context .context-status')
        ?.focus()
    })
  }, [preview, variant])

  return (
    <div
      className="sb-composer-dock-wrap"
      ref={rootRef}
      style={{ '--queue-visible-rows': String(visibleRows) } as CSSProperties}
    >
      <div className="sb-composer-dock-story">
        <div className="sb-dock-bar">
          <span className="sb-cell-label">ComposerDock · v09 glass card</span>
          <span className="sb-readout">
            44px bar · {queue.length} queued · {pausedCount} paused ·{' '}
            {settings.view.value.effort || 'CLI default'}
          </span>
        </div>
        <div className="sb-dock-fill" />
        <ComposerDock
          queue={queue}
          queueNotice={notice}
          compaction={compaction}
          onCancelQueued={(id) => {
            setQueue((current) => current.filter((item) => item.id !== id))
            setNotice('queued message cancelled')
            setLast('cancelled a queued prompt')
          }}
          onRetryQueued={(id) => {
            setQueue((current) => retryQueueItem(current, id))
            setNotice('')
            setLast('retried a queued prompt')
          }}
          onReorderQueued={(id, before) => {
            setQueue((current) => moveQueuedItem(current, id, before))
            setLast('reordered the queue')
          }}
          onSteerQueued={(id) => {
            setQueue((current) => steerQueuedItem(current, id))
            setLast('steered a prompt to the front')
          }}
          onEditQueued={(id) => {
            const result = editQueuedItem(queue, id)
            setQueue(result.items)
            if (result.text !== null) setLast('moved a prompt back to the composer')
            return result.text
          }}
          onPauseQueued={(id) => {
            setQueue((current) => pauseQueueItem(current, id))
            setLast('paused · moved to the paused bottom')
          }}
          onResumeQueued={(id) => {
            setQueue((current) => resumeQueueItem(current, id))
            setLast('resumed · moved to the runnable bottom')
          }}
          onUpdatePausedQueued={(id, text) => {
            const next = updateQueueItemText(queue, id, text)
            if (next === queue) return false
            setQueue(next)
            setLast('edited paused text in place')
            return true
          }}
          onQueuePaused={async (text, attachments) => {
            const prompt = text.trim()
            if (!prompt && attachments.length === 0) return false
            const id = `sbx-dock-paused-${Date.now().toString(36)}`
            setQueue((current) =>
              orderQueueItems([
                ...current,
                {
                  id,
                  text: prompt,
                  attachments,
                  createdAt: Date.now(),
                  state: 'queued',
                  paused: true,
                },
              ]),
            )
            setLast('queue paused · not sent until resumed')
            return true
          }}
          sessionId="sbx-composer-dock"
          status={status}
          stopping={false}
          requesting={requesting}
          queueCount={queue.length}
          error={null}
          appliedModel={SB_PRIMARY_SESSION.model}
          appliedEffort={settings.view.value.effort}
          settings={settings}
          context={SB_CONTEXT}
          sessionTitle={SB_PRIMARY_SESSION.title}
          onCompact={() => setLast('compact requested (local only)')}
          onSend={async (text) => {
            const prompt = text.trim()
            if (!prompt) return false
            setLast(`accepted “${prompt.slice(0, 42)}”`)
            if (requesting || queue.length > 0) {
              const id = `sbx-dock-${Date.now().toString(36)}`
              setQueue((current) =>
                insertRunnableItem(current, {
                  id,
                  text: prompt,
                  createdAt: Date.now(),
                  state: 'queued',
                }),
              )
            } else {
              setStatus('working')
              setRequesting(true)
            }
            return true
          }}
          onInterrupt={async () => {
            setRequesting(false)
            setStatus('active')
            setLast('stop turn · queue kept')
            return true
          }}
          onStopAll={async () => {
            setQueue([])
            setNotice('queued messages dropped locally')
            setRequesting(false)
            setStatus('active')
            setLast('stop all · queue dropped')
            return true
          }}
        />
      </div>
      <div className="sb-inline-tools">
        <span className="sb-note" aria-live="polite">
          Last local action: <span className="sb-readout">{last}</span>. Hover a
          queue row to reveal grips only for that row’s runnable or paused group,
          plus steer, edit and cancel on every row. Drag a row only inside its own
          group. The 2/5/8 buttons apply the visible-row cap locally. “Queue
          paused” from the send menu holds the prompt at the paused bottom and
          never sends. Expand, send, queue actions, compact and effort all update
          local state only.
        </span>
        <VisibleRowsButtons
          visibleRows={visibleRows}
          onPick={(count) => {
            setVisibleRows(count)
            setLast(`visible rows · ${count}`)
          }}
        />
        <button type="button" className="btn btn-small" onClick={seed}>
          reset
        </button>
      </div>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'composer-dock',
    order: 260,
    level: 'composites',
    title: 'ComposerDock',
    blurb:
      'The v09 glass composer: queue inside the card, a 44px compact bar that expands in place, over the fixed 50vh transcript reserve in SessionView, with the icon-only mic, a 10d popover-surface split menu and the context ring.',
    source: 'app/src/components/ComposerDock.tsx',
    platformAware: true,
    variants: [
      { id: 'queued', label: 'working + queue' },
      { id: 'idle', label: 'idle + queue' },
      { id: 'paused', label: 'paused group' },
      { id: 'sending', label: 'last row sending' },
      { id: 'sending-paused', label: 'sending beside paused' },
      { id: 'empty', label: 'empty queue' },
      { id: 'dropped', label: 'dropped notice' },
      { id: 'ended', label: 'process ended' },
      { id: 'context', label: 'context popover' },
      { id: 'compaction', label: 'compaction strip' },
    ],
    layout: 'pad',
    previewHeight: 400,
    canvasHeight: 600,
    notes: [
      'One glass card; the story fixes its specimen at 760px. In the shell, Settings → Composer width (47.5rem default) sets the card width, capped by the pane. Transcript/composer width settings apply to the shell, not this story specimen.',
      'The compaction variant mounts the real CompactionStrip above the card. It counts only queued prompts; the strip is a status line, not a second queue.',
      'The compact bar is 44px; expanding reveals the queue and prompt in place without changing the transcript reserve.',
      'Escape while the expanded prompt textarea is focused folds the card to its compact bar, keeps the prompt text, and blurs the full layer so focus moves out before it turns inert. Escape on the compact card is unclaimed; Enter/send and click-outside/blur folding are unchanged.',
      'Queue rows are pinned at 30px; hovering or focusing anywhere in a group reveals grip, steer, pause/resume, edit and cancel for all of its rows together.',
      'Paused rows form a trailing group with a dashed paused tag. The toggle swaps pause and resume, and resume re-enqueues at the runnable bottom without sending when the turn is busy.',
      'Paused rows reorder only within the paused group and runnable rows only within the runnable group; a drag cannot cross the boundary.',
      'Queue paused in the send menu holds the typed prompt and ready attachments at the paused bottom, clears the composer and does not send.',
      'When the process ends, by itself or by “stop current session”, the queue stays. The notice says why it waits; the summary reads “waits for your next prompt” for runnable rows, and with a paused row, as in the ended variant, “paused waits for resume”; nothing is sent until the user sends or resumes one. With a failed row it waits until that row is retried or cancelled. The dropped notice is for “stop all”.',
      'With a live process and no turn running or on its way (for example after a refused send) the summary reads “waits for your next prompt”: the rows go out after the next prompt’s turn. The idle variant shows it, and so does stop turn here, because nothing in this story sends; “runs after the current turn” is shown only while a turn runs or a prompt is on its way.',
      'While the last runnable row is on its way to the server the summary reads “0 queued · sending 1 now”, as in the sending variant, and beside a paused row “0 queued · 1 paused · sending 1 now”, as in the sending-beside-paused variant; with no row being sent and none runnable, for example only a failed row, it reads “no runnable prompts”. A row waiting behind the one being sent keeps “1 queued · runs after the current turn”.',
      'Editing a queued row brings its text and files back. What the prompt field holds, also files alone, is first saved as a paused row at the paused bottom.',
      'The queue shows the full prompt text, not a fixed character preview. It fills the available row width and truncates with CSS ellipsis against the row actions; production type stays at the 9px floor.',
      'Dragging a row reorders it live in place with no blue drop line; internal queue drags use QUEUE_DRAG_TYPE and never raise a folder error.',
      'Context ring, attach, the session settings group, the icon-only mic and send share the action row. There is no separator line between the prompt body and that row; there is no legend, hint or status row beneath it.',
      'The context ring opens the portalled popover; the context variant opens it on load.',
      'The send split uses the 10d popover-surface menu; the main send remains primary, and the send shortcut defaults to Ctrl/Cmd+Enter.',
      'In SessionView the dock floats over a fixed 50vh transcript padding, so folding or expanding the card never changes transcript geometry.',
      'In the app surface the action row carries the icon-only 24×24 mic (14px glyph, 4px recording dot) before send, not a “mic” text button. It is Electron-only: the web surface hides it and the app surface seeds a local dictation bridge.',
    ],
    behavior: [
      'Click the compact bar to expand; focus or pointer entry also opens the full card.',
      'Press Escape in the focused expanded prompt to fold to compact with the text kept; Escape on the compact bar does nothing. Enter/send and click-outside folding still behave as before.',
      'Hover the queue for all row controls; drag the grip or use arrow keys to reorder inside one group. A long prompt stays on one row and ellipsizes at the actions.',
      'Pause a queued row to move it to the paused bottom; resume it to move it to the runnable bottom. Edit paused text in place with Enter/Escape.',
      'Send queues while the turn is in flight; stop turn keeps the queue including paused rows, stop all drops it.',
      'Open the context popover; compact records locally. Change model, effort or permission mode next to attach; the icon-only mic sits before send; every change is local and reset restores the fixture.',
      'Queue paused from the send menu adds a local paused row and never sends.',
      'Type something, then edit a queued row: the typed prompt becomes the last paused row.',
    ],
    accessibility: [
      'The queue is a labelled section with a toggle button and aria-live summary and notice.',
      'Every row action names the prompt position and preview; the grip is keyboard reorderable inside its group.',
      'The pause/resume toggle exposes aria-pressed and has a tooltip; its resume label says not sent until resumed.',
      'The composer textarea, split trigger, context ring, icon-only mic and the session settings keep their labels.',
      'Escape is claimed only from the focused expanded prompt; focus leaves the full layer before it turns inert and the compact card leaves Escape unclaimed.',
    ],
    usedIn: [{ label: 'SessionView', href: '#/views/session-view' }],
    render: (context) => <ComposerDockSurface {...context} />,
  },
]
