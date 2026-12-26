import type { ReactNode } from 'react'
import { PickerBadge, PickerStrip } from '../../components/ui/PickerHud'
import { Pair, PairStyles } from './ui-blocks-pair'

// The strip and the badge sit in host rails that use the production classes, so
// the production stylesheet lays them out. tests/ui-picker.test.mjs measures
// that the HUD moves nothing in its host and that the real SessionSidebar and
// CrewRail hotkey stories print this markup.

interface StripData {
  label: string
  prefix: string
  target: string | null
}

type Badge = (props: { position: number; exact: boolean }) => ReactNode

function SessionHost({ strip, badge: RowBadge, exact }: { strip: ReactNode; badge: Badge | null; exact: number | null }) {
  return (
    <aside className="session-rail is-open" style={{ position: 'relative', width: '100%', height: 250, transform: 'none' }}>
      <div className="session-list">
        {[1, 12, 123].map((position) => (
          <button
            key={position}
            type="button"
            className={`session-row${RowBadge ? ' is-hotkey-row' : ''}${position === exact ? ' is-hotkey-exact' : ''}`}
          >
            {RowBadge ? <RowBadge position={position} exact={position === exact} /> : null}
            <div className="session-row-top">
              <span className="session-row-title">A session with a title that is long enough to wrap</span>
              <span className="session-row-time">2h ago</span>
            </div>
          </button>
        ))}
      </div>
      {strip}
      <div className="session-rail-foot">
        <span>2 active</span>
      </div>
    </aside>
  )
}

function CrewHost({ strip, badge: CardBadge, exact }: { strip: ReactNode; badge: Badge | null; exact: number | null }) {
  return (
    <aside className="rail" style={{ height: 250 }}>
      <div className="rail-list">
        {[1, 2, 10].map((position) => (
          <button
            key={position}
            type="button"
            data-depth={position === 1 ? undefined : 1}
            className={`crew-card${position === 1 ? ' crew-main' : ''}${CardBadge ? ' is-hotkey-row' : ''}${position === exact ? ' is-hotkey-exact' : ''}`}
          >
            {CardBadge ? <CardBadge position={position} exact={position === exact} /> : null}
            <div className="crew-status-line">
              <span className="crew-status-text">done</span>
              <span className="crew-status-spacer" />
              <span className="crew-open">view</span>
            </div>
            <div className="crew-title">Map the auth module</div>
          </button>
        ))}
      </div>
      {strip}
    </aside>
  )
}

interface Case extends StripData {
  name: string
  exact: number | null
  width: number
  host: typeof SessionHost
}

const LONG = 'crew 10 · a description that is much longer than the rail is wide and ends in an ellipsis'

const CASES: Case[] = [
  { name: 'session-idle', host: SessionHost, width: 300, label: 'Ctrl', prefix: '', target: null, exact: null },
  { name: 'session-exact', host: SessionHost, width: 300, label: 'Ctrl', prefix: '12', target: 'session 12', exact: 12 },
  { name: 'session-narrow', host: SessionHost, width: 220, label: '⌃', prefix: '', target: null, exact: null },
  { name: 'session-three-digits', host: SessionHost, width: 440, label: '⌃', prefix: '123', target: 'session 123', exact: 123 },
  { name: 'crew-idle', host: CrewHost, width: 300, label: 'Alt', prefix: '', target: null, exact: null },
  { name: 'crew-exact', host: CrewHost, width: 300, label: 'Alt', prefix: '1', target: 'crew 1 · main session', exact: 1 },
  { name: 'crew-long', host: CrewHost, width: 240, label: '⌥', prefix: '10', target: LONG, exact: 10 },
]

export function PickerHudStory() {
  return (
    <div>
      <PairStyles />
      {CASES.map(({ name, host: Host, width, exact, ...strip }) => (
        <Pair key={name} name={`picker-${name}`} width={width} bare space={260}>
          <Host strip={<PickerStrip {...strip} />} badge={PickerBadge} exact={exact} />
        </Pair>
      ))}
    </div>
  )
}
