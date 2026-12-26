import { memo, useMemo, type CSSProperties, type RefObject } from 'react'
import { bandStatusWord, TYPE_WORD } from './classify'
import { hasEdge, layoutBlock, type BandRect, type LayoutBlock } from './layout'
import type { MeasuredFold, MeasuredMessage } from './types'

/** A 7px inline label needs a rendered child band at least this tall. */
const LABEL_MIN_HEIGHT = 12

type BlockStyle = CSSProperties & { '--mm-gap-mask'?: string }

/** `type · status`, on the tall bands of the wide rail. */
function BandLabel({ band }: { band: BandRect }) {
  return (
    <span className="session-minimap-band-label">
      <i
        className={`session-minimap-band-dot${
          band.status ? ` status-${band.status}` : ''
        }`}
      />
      <span className="session-minimap-band-type">{TYPE_WORD[band.tone]}</span>
      {band.status ? (
        <>
          <span className="session-minimap-band-sep">·</span>
          <span className="session-minimap-band-status">
            {bandStatusWord(band.status)}
          </span>
        </>
      ) : null}
    </span>
  )
}

function Band({ band, wide }: { band: BandRect; wide: boolean }) {
  const edge = hasEdge(band.tone)
  return (
    <span
      className={`session-minimap-band is-${band.tone}${
        band.status ? ` status-${band.status}` : ''
      }${band.container ? ' is-container' : ''}${edge ? ' has-edge' : ''}`}
      data-tone={band.tone}
      data-status={band.status ?? 'none'}
      data-container={band.container ?? undefined}
      data-has-edge={edge ? 'true' : undefined}
      style={{ top: `${band.top}px`, height: `${band.height}px` }}
    >
      {wide && band.height >= LABEL_MIN_HEIGHT ? <BandLabel band={band} /> : null}
    </span>
  )
}

function Block({
  block,
  wide,
  showBands,
}: {
  block: LayoutBlock
  wide: boolean
  showBands: boolean
}) {
  const style: BlockStyle = {
    top: `${block.top}px`,
    height: `${block.height}px`,
    '--mm-gap-mask': block.gapMask ?? undefined,
  }
  return (
    <div
      className={`session-minimap-message is-${block.role}${
        showBands && block.role === 'assistant' ? ' has-ticks' : ''
      }${block.gapMask ? ' has-gap' : ''}`}
      data-role={block.role}
      style={style}
    >
      {block.lines.map((line) => (
        <span
          className="session-minimap-tick"
          key={line.key}
          aria-hidden="true"
          style={{
            top: `${line.top}px`,
            left: `${line.left}px`,
            width: `${line.width}px`,
          }}
        />
      ))}
      {block.bands.map((band) => (
        <Band key={band.key} band={band} wide={wide} />
      ))}
      {block.containers.map((container) => (
        <span
          className="session-minimap-container-outline"
          key={container.key}
          data-container-outline={container.key}
          aria-hidden="true"
          style={{
            top: `${container.top}px`,
            height: `${container.height}px`,
          }}
        />
      ))}
    </div>
  )
}

/**
 * The static map. It never receives the scroll position, so a scroll, drag or
 * wheel update cannot re-render a single half-turn block or band. The layout
 * runs only when the measured transcript or the map scale changes; the parent
 * moves this whole subtree with one compositor transform.
 */
export const MinimapPage = memo(function MinimapPage({
  messages,
  folds,
  scale,
  mapHeight,
  surfaceWidth,
  wide,
  showBands,
  pageRef,
}: {
  messages: MeasuredMessage[]
  folds: MeasuredFold[]
  scale: number
  mapHeight: number
  surfaceWidth: number
  wide: boolean
  showBands: boolean
  pageRef: RefObject<HTMLDivElement>
}) {
  const blocks = useMemo(
    () =>
      messages.map((message) =>
        layoutBlock(message, scale, surfaceWidth, showBands),
      ),
    [messages, scale, showBands, surfaceWidth],
  )

  return (
    <div
      className="session-minimap-page"
      ref={pageRef}
      style={{ height: `${mapHeight}px` }}
      aria-hidden="true"
    >
      {blocks.map((block) => (
        <Block key={block.key} block={block} wide={wide} showBands={showBands} />
      ))}
      {folds.map((fold) => (
        <div
          className="session-minimap-fold"
          key={fold.key}
          data-minimap-fold="compaction"
          data-fold-post={fold.postTokens ?? undefined}
          style={{ top: `${fold.top * scale}px` }}
        >
          <span className="session-minimap-fold-line" />
        </div>
      ))}
    </div>
  )
})
