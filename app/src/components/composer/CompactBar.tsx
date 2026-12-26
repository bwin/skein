import type { RefObject } from 'react'
import type { QueueCounts } from '../../queue-order'
import type { SessionWord } from '../../status'
import { Tooltip } from '../Tooltip'
import { StatusDot } from '../ui/StatusDot'
import { useTailPreview } from './useTailPreview'

interface CompactBarProps {
  layerRef: RefObject<HTMLDivElement>
  expanded: boolean
  /** The full layer this bar opens. */
  controls: string
  text: string
  placeholder: string
  counts: QueueCounts
  word: SessionWord
  /** The empty slot under the context ring; null shows the status dot instead. */
  contextSlotRef: RefObject<HTMLSpanElement> | null
  onOpen: () => void
}

function barLabel(preview: string | null, { total, runnable, paused }: QueueCounts) {
  const prompt = preview ? `Edit prompt: ${preview}` : 'Write a prompt'
  if (total === 0) return prompt
  return `${prompt}. ${runnable} queued${paused > 0 ? `, ${paused} paused` : ''}`
}

/** The folded composer: the end of the prompt and the queue count. */
export function CompactBar({
  layerRef,
  expanded,
  controls,
  text,
  placeholder,
  counts,
  word,
  contextSlotRef,
  onOpen,
}: CompactBarProps) {
  const preview = text.replace(/\s+/g, ' ').trim() || null
  const { tail, hostRef, measureRef } = useTailPreview(
    !expanded,
    preview,
    `${counts.total}`,
  )
  const contextClass = contextSlotRef ? ' has-context' : ''
  return (
    <div
      className={`composer-mini-layer${contextClass}`}
      ref={layerRef}
      aria-hidden={expanded}
    >
      {contextSlotRef ? (
        <span className="composer-mini-context" ref={contextSlotRef} />
      ) : null}
      <Tooltip content={preview ? text : placeholder}>
        <button
          type="button"
          className={`composer-mini${preview ? '' : ' is-placeholder'}${contextClass}`}
          aria-label={barLabel(preview, counts)}
          aria-controls={controls}
          aria-expanded={expanded}
          tabIndex={expanded ? -1 : 0}
          onClick={onOpen}
        >
          {contextSlotRef ? null : <StatusDot word={word} size="small" />}
          <span
            ref={hostRef}
            className={`composer-mini-text${tail === null ? '' : ' is-tail'}`}
          >
            {tail === null ? null : (
              <span className="composer-mini-ellipsis" aria-hidden="true">
                …
              </span>
            )}
            {tail ?? preview ?? placeholder}
          </span>
          <span
            ref={measureRef}
            className="composer-mini-measure"
            aria-hidden="true"
          />
          {counts.total > 0 ? (
            <span className="composer-mini-queue">
              <span className="composer-mini-queue-count">
                {counts.runnable} queued
              </span>
              {counts.paused > 0 ? (
                <span className="composer-mini-queue-paused">
                  {' · '}
                  {counts.paused} paused
                </span>
              ) : null}
            </span>
          ) : null}
        </button>
      </Tooltip>
    </div>
  )
}
