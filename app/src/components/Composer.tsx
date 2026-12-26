import { useId } from 'react'
import { sessionWord } from '../status'
import { ContextStatus } from './ContextStatus'
import { QueuePanel } from './QueuePanel'
import { ActionRow } from './composer/ActionRow'
import { CompactBar } from './composer/CompactBar'
import { PromptField } from './composer/PromptField'
import { ComposerAttachments, ComposerError } from './composer/PromptNotices'
import { SendSplit } from './composer/SendSplit'
import type { ComposerProps } from './composer/types'
import { useComposer } from './composer/useComposer'
import type { ComposerState } from './composer/useComposer'

export type { ComposerProps }

const ignore = () => {}

interface LayerProps {
  props: ComposerProps
  composer: ComposerState
}

/**
 * The context ring, once, beside the two layers: each keeps an empty slot for
 * it. Nothing when the usage is not tracked.
 */
function ContextRing({ props, composer }: LayerProps) {
  const { context, onCompact } = props
  if (!context) return null
  const insertCompact = () => {
    const before = composer.text.trimEnd()
    composer.replaceText(before ? `${before}\n/compact` : '/compact')
  }
  return (
    <div className="composer-context" ref={composer.ring.ringRef}>
      <ContextStatus
        context={context}
        status={props.status}
        stopping={props.stopping}
        requesting={props.requesting}
        statusWord={props.statusWord}
        sessionTitle={props.sessionTitle}
        appliedModel={props.appliedModel}
        appliedEffort={props.appliedEffort}
        onCompact={onCompact ?? insertCompact}
        compactRuns={onCompact !== undefined}
        moving={composer.animating}
      />
    </div>
  )
}

function Queue({ props, composer }: LayerProps) {
  const { queue = [], queueNotice = '', status, stopping, requesting } = props
  const { takeBack } = composer
  if (queue.length === 0 && !queueNotice) return null
  const live =
    status !== 'idle' && status !== 'exited' && status !== 'error' && !stopping
  // The process takes the rows only after a turn: one runs or starts, or a
  // prompt is on its way to one (a queued row, or this composer's own send).
  // The store's `sendInFlight` says the same from its own data, which does not
  // re-render; here it is read from the props and the composer's send.
  const turnAhead =
    status === 'starting' ||
    status === 'working' ||
    requesting ||
    composer.sendState.sending ||
    queue.some((item) => item.state === 'sending')
  return (
    <QueuePanel
      items={queue}
      notice={queueNotice}
      drains={live && turnAhead}
      onCancel={props.onCancelQueued ?? ignore}
      onRetry={props.onRetryQueued ?? ignore}
      onReorder={props.onReorderQueued}
      onSteer={props.onSteerQueued}
      onEdit={takeBack && ((itemId) => void takeBack(itemId))}
      editObstacle={composer.editObstacle}
      onPause={props.onPauseQueued}
      onResume={props.onResumeQueued}
      onUpdatePaused={props.onUpdatePausedQueued}
    />
  )
}

/** Notices, files, the prompt and the action row. */
function PromptBody({
  props,
  composer,
  placeholder,
}: LayerProps & { placeholder: string }) {
  const { tray, dictation, busy, sendState, counts } = composer
  return (
    <div className="composer-body">
      <ComposerError error={props.error} />
      <ComposerAttachments tray={tray} />
      <PromptField composer={composer} placeholder={placeholder} />
      <ActionRow
        contextSlotRef={composer.ring.rowSlotRef}
        settings={composer.settings}
        dictation={dictation}
        dictationDisabled={busy || sendState.sending}
        onAttach={tray.openPicker}
      >
        <SendSplit
          state={sendState}
          queued={counts.total}
          paused={counts.paused}
          onSend={composer.send}
          onHold={composer.hold}
          onStopTurn={props.onInterrupt}
          onStopAll={props.onStopAll}
        />
      </ActionRow>
      <input
        ref={tray.fileInputRef}
        type="file"
        multiple
        hidden
        aria-label="Attach files"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          tray.addFiles(files)
        }}
      />
    </div>
  )
}

/**
 * The prompt card. It has two layers that cross-fade: the folded 44px bar and
 * the open card with the queue, the prompt and the action row.
 */
export function Composer(props: ComposerProps) {
  const composer = useComposer(props)
  const { fold, tray } = composer
  const { expanded } = fold
  const fullId = useId()
  const placeholder =
    props.status === 'exited'
      ? 'Send to resume this session…'
      : 'Send a prompt to Claude…'
  const word = props.statusWord ?? sessionWord(props.status, props)

  return (
    <section
      ref={composer.attachCard}
      className={`composer composer-card ${expanded ? 'is-expanded' : 'is-compact'}${
        composer.animating ? ' is-height-animating' : ''
      }${tray.dragging ? ' is-dragging' : ''}`}
      aria-label={`Prompt for ${props.sessionId}`}
      data-composer-state={expanded ? 'expanded' : 'compact'}
      style={{ height: `${composer.height}px` }}
      {...fold.cardEvents}
      {...tray.dropHandlers}
      onKeyDown={composer.ring.onKeyDown}
    >
      <ContextRing props={props} composer={composer} />
      <CompactBar
        layerRef={composer.compactLayerRef}
        expanded={expanded}
        controls={fullId}
        text={composer.text}
        placeholder={placeholder}
        counts={composer.counts}
        word={word}
        contextSlotRef={composer.ring.barSlotRef}
        onOpen={() => fold.expand(true)}
      />
      <div
        className="composer-full-layer"
        ref={composer.fullLayerRef}
        id={fullId}
        aria-hidden={!expanded}
      >
        <Queue props={props} composer={composer} />
        <PromptBody props={props} composer={composer} placeholder={placeholder} />
      </div>
    </section>
  )
}
