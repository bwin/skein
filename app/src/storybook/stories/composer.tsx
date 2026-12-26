import { useState, useEffect, useRef } from 'react'
import type { SessionStatus } from '../../sessions'
import { AttachmentStrip } from '../../components/AttachmentStrip'
import type { AttachmentDisplay } from '../../components/AttachmentStrip'
import { Composer } from '../../components/Composer'
import { EXPORT_MAP_DATA_URL as SB_IMAGE_DATA_URL } from '../../fixture-kit/images'
import { useLocalSettings } from '../../fixture-kit/local-settings'
import { SB_LONG_PROMPT_TEXT } from '../../fixture-kit/specimens/prompts'
import { SB_PRIMARY_SESSION } from '../../fixture-kit/specimens/store-records'
import { SB_CONTEXT } from '../../fixture-kit/specimens/surfaces'
import { MODEL } from '../../fixture-kit/workspace'
import { useDictationBridge } from './dictation-bridge'
import type { CoverageRow, Ordered, Story, StoryContext } from './types'
import { afterFrames } from './shared'

function attachmentItems(variant: string): AttachmentDisplay[] {
  const image: AttachmentDisplay = {
    id: 'sbx-attach-image',
    kind: 'image',
    mime: 'image/png',
    name: 'export-map.png',
    size: 3_570,
    previewUrl: SB_IMAGE_DATA_URL,
  }
  const doc: AttachmentDisplay = {
    id: 'sbx-attach-doc',
    kind: 'document',
    mime: 'text/markdown',
    name: 'review-notes.md',
    size: 3_842,
  }
  if (variant === 'uploading') {
    return [
      { ...image, status: 'uploading' },
      { ...doc, status: 'uploading' },
    ]
  }
  if (variant === 'error') {
    return [
      {
        ...image,
        status: 'error',
        error: 'upload rejected · file too large',
      },
      doc,
    ]
  }
  return [image, doc]
}

function AttachmentStory({ variant }: StoryContext) {
  const [items, setItems] = useState<AttachmentDisplay[]>(() => attachmentItems(variant))
  useEffect(() => {
    setItems(attachmentItems(variant))
  }, [variant])
  return (
    <div className="sb-panel sb-attachment-panel">
      <AttachmentStrip
        attachments={items}
        onRemove={(id) => setItems((current) => current.filter((item) => item.id !== id))}
      />
      <div className="sb-inline-tools">
        <span className="sb-note">
          {items.length} chip{items.length === 1 ? '' : 's'} · remove is local
        </span>
        <button
          type="button"
          className="btn btn-small"
          onClick={() => setItems(attachmentItems(variant))}
        >
          reset
        </button>
      </div>
    </div>
  )
}

/** Set a controlled field through React's native value setter. */
function setNativeText(element: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    'value',
  )?.set
  setter?.call(element, value)
  element.dispatchEvent(new Event('input', { bubbles: true }))
}

function ComposerSurface(context: StoryContext) {
  const ready = useDictationBridge(context.platform)
  return ready ? <ComposerStory key={context.platform} {...context} /> : null
}

function ComposerStory({ variant, preview }: StoryContext) {
  const [sent, setSent] = useState<string[]>([])
  const [status, setStatus] = useState<SessionStatus>(
    variant === 'exited' ? 'exited' : variant === 'working' ? 'working' : 'active',
  )
  const settings = useLocalSettings({ status, value: { effort: 'high' }, last: { model: MODEL } })
  const { reset: resetSettings } = settings
  const [requesting, setRequesting] = useState(variant === 'working')
  const [queueCount, setQueueCount] = useState(variant === 'working' ? 2 : 0)
  const rootRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    setStatus(
      variant === 'exited' ? 'exited' : variant === 'working' ? 'working' : 'active',
    )
    setRequesting(variant === 'working')
    setQueueCount(variant === 'working' ? 2 : 0)
    resetSettings()
    setSent([])
  }, [variant, resetSettings])
  // v09 starts as a 44px compact bar. Open it for detail views so the full
  // prompt row is inspectable; previews stay compact and inert. The long-tail
  // specimen runs its own expand → seed → fold chain below.
  useEffect(() => {
    if (preview || variant === 'long') return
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
  // The compact bar shows the tail of a long prompt. Seed one, then fold the
  // card so the detail view opens on the tail specimen.
  useEffect(() => {
    if (preview || variant !== 'long') return
    let dispose = () => {}
    dispose = afterFrames(2, () => {
      rootRef.current
        ?.querySelector<HTMLButtonElement>('.composer .composer-mini')
        ?.click()
      dispose = afterFrames(3, () => {
        const textarea =
          rootRef.current?.querySelector<HTMLTextAreaElement>('.composer-input')
        if (!textarea) return
        setNativeText(textarea, SB_LONG_PROMPT_TEXT)
        dispose = afterFrames(3, () => {
          document.body.dispatchEvent(
            new PointerEvent('pointerdown', { bubbles: true }),
          )
        })
      })
    })
    return () => dispose()
  }, [preview, variant])
  // Show the context popover for the dedicated variant. The row ring is in the
  // expanded action row, so wait for the expansion before focusing it.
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
      className={`sb-composer-story${variant === 'context' ? ' is-popover' : ''}`}
      ref={rootRef}
    >
      <Composer
        sessionId="sbx-composer"
        status={status}
        stopping={false}
        requesting={requesting}
        queueCount={queueCount}
        error={null}
        appliedModel={SB_PRIMARY_SESSION.model}
        appliedEffort={settings.view.value.effort}
        settings={settings}
        context={SB_CONTEXT}
        sessionTitle={SB_PRIMARY_SESSION.title}
        onCompact={() =>
          setSent((current) => [...current, 'compact requested (local only)'])
        }
        onSend={async (text) => {
          setSent((current) => [...current, text])
          return true
        }}
        onQueuePaused={async (text) => {
          setSent((current) => [
            ...current,
            `queue paused (local hold) · ${text}`,
          ])
          setQueueCount((count) => count + 1)
          return true
        }}
        onInterrupt={async () => {
          setRequesting(false)
          setStatus('active')
          return true
        }}
        onStopAll={async () => {
          setRequesting(false)
          setStatus('active')
          setQueueCount(0)
          return true
        }}
      />
      <div className="sb-local-log" aria-live="polite">
        <span className="sb-cell-label">harness log</span>
        {sent.length === 0 ? (
          <span className="sb-note">
            {variant === 'long'
              ? 'A long prompt was seeded locally and the card folded: the compact bar now shows the tail with a leading ellipsis. Click the bar to inspect the full prompt. No request leaves this page.'
              : variant === 'context'
                ? 'The context ring opened its portalled popover. Status, used/window/percent, session title, model, effort and compact all read from fixtures; compact is local.'
                : 'Detail views open the 44px compact bar so the full prompt row is inspectable; press Escape in the focused prompt to fold it back with the text kept. Send is local; the stub accepts the prompt and no request leaves this page.'}
          </span>
        ) : (
          <ol className="sb-log-list">
            {sent.map((text, index) => (
              <li key={`${index}-${text.slice(0, 12)}`}>
                <span className="sb-log-index">{String(index + 1).padStart(2, '0')}</span>
                <span>{text}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'attachment-strip',
    order: 130,
    level: 'controls',
    title: 'AttachmentStrip',
    blurb:
      'Image and document chips shared by the composer and the transcript, including uploading and failed states.',
    source: 'app/src/components/AttachmentStrip.tsx',
    variants: [
      { id: 'mixed', label: 'mixed' },
      { id: 'uploading', label: 'uploading' },
      { id: 'error', label: 'error' },
    ],
    layout: 'pad',
    previewHeight: 190,
    canvasHeight: 360,
    notes: [
      'The image thumb comes from an inline data URL; nothing is fetched.',
      'Composer state adds an uploading spinner or a failed error line.',
      'Remove buttons are optional; the transcript passes no onRemove.',
    ],
    behavior: ['Remove a chip locally; reset restores the fixture.'],
    accessibility: [
      'The strip is a ul with an aria-label.',
      'Every remove button names the attachment.',
      'The upload spinner is aria-hidden; the state is text in the meta line.',
    ],
    usedIn: [
      { label: 'Composer', href: '#/composites/composer' },
      { label: 'SessionView, draft state', href: '#/views/draft-view' },
      { label: 'Transcript', href: '#/views/transcript' },
    ],
    render: (context) => <AttachmentStory {...context} />,
  },
  {
    id: 'composer',
    order: 250,
    level: 'composites',
    title: 'Composer',
    blurb:
      'The v09 glass prompt surface: a 44px compact bar that expands to the prompt, attachments, the icon-only mic, context · attach · model, effort and permission mode · mic · send actions and the 10d popover-surface split menu. Sends, stops, compact and dictation are local.',
    source: 'app/src/components/Composer.tsx',
    platformAware: true,
    variants: [
      { id: 'active', label: 'active' },
      { id: 'working', label: 'working + queue' },
      { id: 'exited', label: 'stopped' },
      { id: 'context', label: 'context popover' },
      { id: 'long', label: 'long prompt tail' },
    ],
    layout: 'pad',
    previewHeight: 300,
    canvasHeight: 560,
    notes: [
      'The card is one glass surface; the story fixes its specimen at 760px. In the shell, Settings → Composer width (47.5rem default) sets the card width, capped by the pane. Transcript/composer width settings never apply to this story specimen.',
      'The compact bar is 44px; focus, pointer entry or a click expands the full prompt in place. Only status=starting blocks folding; a requesting or stopping card still folds on an outside click or blur. A prompt that a stop or start disables drops its focus without folding the card; the focus comes back with the prompt.',
      'Every preview and the long variant keep the real 44px compact bar; the minimap turn-label edge mock scenario also shows it folded below the dense 132-turn map.',
      'Escape while the expanded prompt textarea is focused folds the card to its compact bar, keeps the prompt text, and blurs the full layer so focus moves out before it turns inert. Escape on the compact card is unclaimed; Enter/send and click-outside/blur folding are unchanged.',
      'A prompt too long for the compact bar shows its tail with a leading ellipsis; the long-prompt variant seeds one and folds the card.',
      'The action row is context ring, attach, the session settings group (model, effort, permission mode), the icon-only mic and send. The group wraps to more lines where the card is narrow; the buttons stay level with the last one. There is no separator line between the prompt body and the action row — spacing only. There is no legend, hint or status row beneath it.',
      'The queue prompt text is the full prompt; it fills the available row width and truncates with CSS ellipsis against the row actions. Production type stays at the 9px floor.',
      'The compact queue badge keeps “N queued” accent and renders “· M paused” in the faint queue color; the expanded summary follows the same split. The compact “N queued” is the same runnable queued-status count; the queue circle remains the total.',
      'The context ring is one node above both layers. It slides between its empty slot in the bar and the one in the action row in 160ms; with reduced motion it is there at once.',
      'The context ring opens a portalled popover with status, used/window/percent, session title, model, effort and a compact action; the context variant opens it on load.',
      'Send is the 10d split: the main send remains primary; the chevron opens a popover-surface menu with queue paused, stop turn and stop all.',
      'Queue paused is enabled with text: it holds the prompt and ready attachments at the paused bottom, clears the composer and never sends. Its description says it is not sent until resumed.',
      'The send shortcut defaults to Ctrl/Cmd+Enter; a bare Enter adds a line. The setting can make plain Enter send.',
      'The chevron stays reachable while the main send is disabled (empty prompt, uploads, starting).',
      'Once a send is accepted, only the text and files that went out leave the composer; what was typed or attached meanwhile stays.',
      'The images of one message may total 4 MB; a further one is refused when it is attached, with the reason under the strip.',
      'The submission path is stubbed: accepted text is logged below.',
      'In the app surface the action row carries the icon-only 24×24 mic (14px glyph) before send instead of a “mic” text button; recording fills red with a 4px dot. It is Electron-only, so the web surface hides it and the app surface seeds a local dictation bridge.',
    ],
    behavior: [
      'Click the compact bar or type to expand the full prompt.',
      'Press Escape in the focused expanded prompt to fold to compact with the text kept; Escape on the compact bar does nothing. Enter/send and click-outside folding still behave as before.',
      'Open the send chevron for queue paused and the two stop actions; the menu is the 10d popover-surface panel, not the primary fill. Queue paused is local and never sends.',
      'Hover or focus the context ring for the popover; compact records a local action. Escape closes the popover first, then folds the card.',
      'Attach opens the native picker; the network guard rejects any upload.',
      'Stop options, the session settings and the icon-only mic are local no-ops that update this story only.',
      'The action row has no separator rule; changing width settings in the shell does not reflow this fixed story card.',
    ],
    accessibility: [
      'The textarea is labelled “Prompt”; the compact bar is a button with aria-expanded.',
      'Escape is claimed only from the focused expanded prompt. Focus leaves the full layer before it becomes inert; the compact card leaves Escape unclaimed.',
      'The turn state is aria-live; the send split names its main action and its menu trigger.',
      'The queue-paused row has its own label and description; it never replaces the send or stop actions.',
      'The context ring is a labelled button with aria-haspopup="dialog"; Escape closes the popover.',
      'Tab meets the ring where it is seen: before the bar when folded, between the prompt and attach when open.',
      'The icon-only mic carries a phase label and aria-pressed, so the button has no visible text but still has a name.',
      'The hidden file input carries an aria-label.',
    ],
    usedIn: [{ label: 'SessionView composer dock', href: '#/views/session-view' }],
    render: (context) => <ComposerSurface {...context} />,
  },
]

const part = (
  file: string,
  order: number,
  story: string,
  note: string,
): Ordered<CoverageRow> => ({
  file: `composer/${file}`,
  order,
  status: 'parent',
  note: `${note} Shown in the ${story} story.`,
})

export const coverage: Ordered<CoverageRow>[] = [
  {
    file: 'AttachmentStrip.tsx',
    order: 30,
    status: 'story',
    story: 'attachment-strip',
    note: 'Image, document, uploading and error chips; remove is live.',
  },
  {
    file: 'CompactionStrip.tsx',
    order: 60,
    status: 'story',
    story: 'compaction',
    note: 'Transient composer strip at requested/working/done/failed with queue 0/1/8; the automatic state intentionally mounts no strip.',
  },
  {
    file: 'Composer.tsx',
    order: 70,
    status: 'story',
    story: 'composer',
    note: 'V09 glass card: 44px compact bar, separator-free context/attach/settings/mic/send row, 10d popover-surface menu with queue paused plus stop actions, long-prompt tail, context popover and the app-only icon-only mic over a seeded dictation bridge; shell widths come from settings and sends are local. Queue paused holds the current prompt and ready attachments at the paused bottom and never posts. The compact queue badge keeps the runnable queued-status count accent and the paused segment faint; failed/sending rows are not counted as queued. Only status=starting blocks folding — requesting and stopping cards still fold on outside click or blur, but not when a stop or start disables the focused prompt. Escape in the focused expanded prompt folds to compact, keeps the text and blurs the full layer; Escape on the compact card is unclaimed. Enter/send and outside-click/blur folding are unchanged.',
  },
  {
    file: 'ComposerDock.tsx',
    order: 80,
    status: 'story',
    story: 'composer-dock',
    note: 'V09 glass card (47.5rem shell default; 760px specimen) with the queue inside, 30px full-text rows, queued → failed → paused groups, group-scoped action reveal, pause/resume with the other row actions, group-scoped reorder, separator-free action row, context popover and the app-only mic over a seeded dictation bridge, with the icon-only mic; all actions are local. The queue summary keeps the count accent and renders the paused count/status in the existing faint token; the story exposes the 2/5/8 visible-row cap locally. Escape in the focused expanded prompt folds to compact, keeps the text and blurs the full layer; Escape on the compact card is unclaimed. Enter/send and outside-click/blur folding are unchanged. The optional compaction prop mounts the real CompactionStrip above the card; absent, the dock is unchanged.',
  },
  {
    file: 'ContextStatus.tsx',
    order: 110,
    status: 'story',
    story: 'context-status',
    note: 'Normal/warn/over/unknown rings, compact bar and the portalled popover; compact records a local action.',
  },
  {
    file: 'QueuePanel.tsx',
    order: 280,
    status: 'story',
    story: 'queue-panel',
    note: 'V09 30px rows with full prompt text that fills and CSS-ellipsizes against the actions; the order is queued → failed → paused. Every secondary action is hidden at rest and revealed together by the whole group hover/focus region, including row gaps: grip, pause/resume, steer, edit, cancel and retry as applicable. Failed rows have no grip, pause or steer and are never a reorder target. Steer precedes pause on queued rows and uses the blue accent. The summary circle is the total; “N queued” counts only runnable queued rows, paused is separate, and failed/sending rows are never counted as queued. The 2/5/8 visible-row control uses the same queue-body scroll cap as the app setting.',
  },
  part('ActionRow.tsx', 1900, 'composer', 'Empty slot for the ring, attach, the settings group, mic and send.'),
  part('CompactBar.tsx', 1910, 'composer', 'The folded bar: end of the prompt, queue count, empty slot for the ring.'),
  part('ContextPopover.tsx', 1920, 'context-status', 'The panel of the context ring.'),
  part('PromptField.tsx', 1940, 'composer', 'The textarea and its keys.'),
  part('PromptNotices.tsx', 1950, 'composer', 'Session error, attachments and why one was refused.'),
  part('QueueHead.tsx', 1960, 'queue-panel', 'Toggle, total and summary of the queue.'),
  part('QueueRow.tsx', 1970, 'queue-panel', 'One queued prompt, also while it is edited in place.'),
  part('QueueRowActions.tsx', 1980, 'queue-panel', 'The buttons of a row, revealed with its group.'),
  part('SendSplit.tsx', 1990, 'composer', 'Send and the stop and hold menu.'),
]
