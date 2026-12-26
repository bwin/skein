import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { type MinimapTurns, MINIMAP_TURNS_OPTIONS } from '../../settings'
import { SessionMinimap } from '../../components/SessionMinimap'
import { Transcript } from '../../components/Transcript'
import { SB_EDGE_TURN_COUNT, SB_EDGE_TURN_MODEL } from '../../fixture-kit/specimens/turns'
import { afterFrames } from './shared'

/** The 132-turn variant of the `session-minimap` story; see `minimap.tsx`. */
export function MinimapEdgeStory() {
  const scrollRef = useRef<HTMLElement | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [turnMode, setTurnMode] = useState<MinimapTurns>('visible')
  const [measured, setMeasured] = useState({
    labels: 0,
    rail: 0,
    trackX: 0,
  })

  const measure = () => {
    const root = rootRef.current
    const rail = root?.querySelector<HTMLElement>('.session-minimap')
    const track = root?.querySelector<HTMLElement>('.session-minimap-track')
    if (!root || !rail || !track) return
    const railRect = rail.getBoundingClientRect()
    const trackRect = track.getBoundingClientRect()
    setMeasured({
      labels: root.querySelectorAll('.session-minimap-turn-label').length,
      rail: Math.round(railRect.width),
      trackX: Math.round(trackRect.x),
    })
  }

  useLayoutEffect(() => {
    measure()
  }, [turnMode])

  useEffect(() => {
    const dispose = afterFrames(4, measure)
    return dispose
  }, [])

  const scrollToEdge = (edge: 'top' | 'end') => {
    const scroller = scrollRef.current
    if (!scroller) return
    scroller.scrollTop = edge === 'top' ? 0 : scroller.scrollHeight
    afterFrames(3, measure)
  }

  return (
    <div className="sb-minimap-story" ref={rootRef}>
      <div className="sb-minimap-edge-bar">
        <span className="sb-cell-label">turn numbers</span>
        <div
          className="settings-seg"
          role="group"
          aria-label="Turn number mode"
        >
          {MINIMAP_TURNS_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className="settings-seg-btn"
              aria-pressed={turnMode === option.value}
              onClick={() => setTurnMode(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <span className="sb-readout">{turnMode}</span>
        <span className="sb-toolbar-spacer" />
        <button
          type="button"
          className="btn btn-small"
          onClick={() => scrollToEdge('top')}
        >
          scroll top
        </button>
        <button
          type="button"
          className="btn btn-small"
          onClick={() => scrollToEdge('end')}
        >
          scroll end
        </button>
        <span className="sb-readout" aria-live="polite">
          {SB_EDGE_TURN_COUNT} turns · labels {measured.labels} · rail{' '}
          {measured.rail}px · track x {measured.trackX}px
        </span>
      </div>

      <div className="session-transcript-pane">
        <main className="transcript-scroll sb-minimap-scroll" ref={scrollRef}>
          <Transcript model={SB_EDGE_TURN_MODEL} onFocus={() => {}} />
        </main>
        <SessionMinimap
          scrollerRef={scrollRef}
          mapMode="density"
          turnMode={turnMode}
          scale={0.02}
        />
      </div>

      <p className="sb-note">
        {SB_EDGE_TURN_COUNT} full turns at the 0.020× target; the short scaled
        map fills the rail, with label 1 at the top and label 132 at the bottom.
        Scroll top/end brings the matching transcript turn into view. Labels are
        full-turn numbers with no leading zeros; each number has a 2px tick,
        and the 4px clip margin keeps the first and last labels fully visible at
        the map edge. Hover the first user block for `user turn 1 /
        132`, then the first assistant block for `assistant turn 1 / 132`; both
        share the same full-turn count, and the legend footer reads 132 turns,
        not half-turn blocks. The specimen starts in Visible; production
        defaults to On hover. Switch Visible / On hover / Hidden: the track x
        and width stay fixed while hidden removes the lane. The companion mock
        scenario renders the same dense fixture beside the real 44px compact
        ComposerDock.
      </p>
    </div>
  )
}
