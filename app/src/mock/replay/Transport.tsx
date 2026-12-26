import { formatClock } from './clock'
import { FIXTURES } from './fixtures'
import { useReplayStore } from './store'
import type { FixtureData, FixtureName } from './types'

interface TransportProps {
  data: FixtureData | null
  cursor: number
  activeCount: number
}

const SPEEDS = [1, 2, 5, 10] as const

/** The study's top bar: choose a capture, play, pause, step, speed and scrub. */
export function Transport({ data, cursor, activeCount }: TransportProps) {
  const fixtureName = useReplayStore((state) => state.fixtureName)
  const status = useReplayStore((state) => state.status)
  const timeMs = useReplayStore((state) => state.timeMs)
  const playing = useReplayStore((state) => state.playing)
  const speed = useReplayStore((state) => state.speed)
  const loadFixture = useReplayStore((state) => state.loadFixture)
  const setTime = useReplayStore((state) => state.setTime)
  const togglePlay = useReplayStore((state) => state.togglePlay)
  const step = useReplayStore((state) => state.step)
  const setSpeed = useReplayStore((state) => state.setSpeed)

  const duration = data?.durationMs ?? 0
  const totalEvents = data?.events.length ?? 0
  const atEnd = data !== null && totalEvents > 0 && cursor >= totalEvents
  const playLabel = playing ? 'pause' : atEnd ? 'replay' : 'play'

  return (
    <header className="topbar">
      <div className="topbar-main">
        <div className="brand">
          skein<span className="brand-slash">/</span>replay
        </div>
        <span className="mode-tag">capture</span>
        <label className="fixture-picker">
          <span className="fixture-label">fixture</span>
          <select
            value={fixtureName}
            onChange={(event) => {
              void loadFixture(event.target.value as FixtureName)
            }}
            disabled={status === 'loading'}
            aria-label="Fixture"
          >
            {FIXTURES.map((fixture) => (
              <option key={fixture.name} value={fixture.name}>
                {fixture.name} — {fixture.note}
              </option>
            ))}
          </select>
        </label>

        <span className="topbar-spacer" />
        <span className={activeCount > 0 ? 'active-summary is-live' : 'active-summary'}>
          {activeCount} active
        </span>
        <span className="topbar-replay-tag">replay only</span>
      </div>

      <div className="transport">
        <button
          type="button"
          className="btn btn-primary"
          onClick={togglePlay}
          disabled={!data}
        >
          {playLabel}
        </button>
        <button
          type="button"
          className="btn"
          onClick={step}
          disabled={!data || cursor >= totalEvents}
        >
          step
        </button>

        <div className="speed-group" role="group" aria-label="Playback speed">
          <span className="speed-label">speed</span>
          {SPEEDS.map((value) => (
            <button
              key={value}
              type="button"
              className={value === speed ? 'speed-btn is-selected' : 'speed-btn'}
              onClick={() => setSpeed(value)}
              aria-pressed={value === speed}
            >
              {value}x
            </button>
          ))}
        </div>

        <div className="scrub">
          <input
            type="range"
            min={0}
            max={Math.max(1, duration)}
            step={1}
            value={Math.min(timeMs, duration)}
            onChange={(event) => setTime(Number(event.currentTarget.value))}
            disabled={!data}
            aria-label="Replay position"
          />
          <span className="scrub-time">
            {formatClock(timeMs)} / {formatClock(duration)}
          </span>
        </div>

        <span className="event-position">
          {cursor} / {totalEvents} events
        </span>
      </div>
    </header>
  )
}
