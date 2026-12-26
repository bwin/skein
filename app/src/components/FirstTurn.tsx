import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

/**
 * The live first-turn lift (brand study first-turn.html, variant 01c).
 *
 * One progress value drives both layers for 960ms with a single easing:
 * the draft sheet leaves at -p·H while the real transcript and its minimap
 * arrive together from (1-p)·H. The sheet is inset to the content column so
 * its bottom edge and the incoming transcript layer's top edge stay on the
 * same line at every instant. The minimap is part of that layer; it is not a
 * separate rail that stays fixed or swaps in at landing. Reduced motion keeps
 * the same clock contract but crossfades the whole layer for 360ms with no
 * travel.
 */
export const FIRST_TURN_DURATION = 960
export const FIRST_TURN_REDUCED_DURATION = 360
/** Bound the wait for the live first event so the empty state is not revealed. */
export const FIRST_TURN_WAIT_LIMIT = 250
const FIRST_TURN_EASING = 'cubic-bezier(.4, .05, .35, 1)'

function firstTurnReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

interface FirstTurnPaneProps {
  /** True from the promotion's first render until the motion lands. */
  active: boolean
  /** False holds the sheet at rest while the first live event is in flight. */
  ready: boolean
  /** Shown until there is a transcript; during the lift it leaves upward. */
  sheet: ReactNode
  /** The empty map rail next to the sheet, while there is no transcript. */
  waitingRail: ReactNode
  /** The transcript and its map; null until there is one. */
  transcript: ReactNode
  onDone?: () => void
}

/**
 * The clipped transcript pane. At rest it holds the sheet or the transcript;
 * during a first turn it holds both, owns the progress property and moves them.
 * The sheet that leaves is the element the draft was showing. The shell around
 * the pane never changes size.
 */
export function FirstTurnPane({
  active,
  ready,
  sheet,
  waitingRail,
  transcript,
  onDone,
}: FirstTurnPaneProps) {
  const paneRef = useRef<HTMLDivElement>(null)
  const [reduced] = useState(firstTurnReducedMotion)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  useEffect(() => {
    if (!active || !ready) return
    const pane = paneRef.current
    if (!pane) return
    if (typeof pane.animate !== 'function') {
      onDoneRef.current?.()
      return
    }

    const animation = pane.animate(
      [{ '--first-turn-p': 0 }, { '--first-turn-p': 1 }],
      {
        duration: reduced ? FIRST_TURN_REDUCED_DURATION : FIRST_TURN_DURATION,
        easing: FIRST_TURN_EASING,
        fill: 'forwards',
      },
    )
    let cancelled = false
    animation.finished.then(
      () => {
        if (cancelled) return
        onDoneRef.current?.()
      },
      () => {
        // A cancelled animation belongs to an interrupted handoff, not to a
        // completed first turn.
      },
    )

    return () => {
      cancelled = true
      // A finished animation holds p=1 for the frame that removes the layer;
      // only an interrupted one needs to reset to rest.
      if (animation.playState !== 'finished') animation.cancel()
    }
  }, [active, ready, reduced])

  const classes = [
    'session-transcript-pane',
    transcript ? '' : 'is-draft',
    active ? 'is-first-turn' : '',
    active && reduced ? 'is-first-turn-reduced' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div ref={paneRef} className={classes}>
      {transcript ? (
        <div className="first-turn-transcript">{transcript}</div>
      ) : null}
      {sheet ? (
        <div
          className={active ? 'first-turn-sheet' : 'draft-pane-main'}
          aria-hidden={active || undefined}
          ref={(node) => {
            node?.toggleAttribute('inert', active)
          }}
        >
          {sheet}
        </div>
      ) : null}
      {transcript ? null : waitingRail}
    </div>
  )
}
