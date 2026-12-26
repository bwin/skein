import { useState, type CSSProperties } from 'react'
import { PickerBadge, PickerStrip } from '../../components/ui/PickerHud'
import { CREW_PICKER_LABEL, PICKER_LABEL } from '../../platform'
import { useHoldPicker, type HoldModifier, type PickerHold } from '../../ui/useHoldPicker'
import { usePeekablePane } from '../../ui/usePeekablePane'
import { DemoModal } from './ui-overlays-parts'

const STAGE: CSSProperties = {
  position: 'relative',
  display: 'flex',
  height: 330,
  border: '1px solid var(--line)',
  overflow: 'hidden',
}

const PANE: CSSProperties = {
  boxSizing: 'border-box',
  flex: 'none',
  display: 'flex',
  flexDirection: 'column',
  width: 190,
  background: 'var(--bg-raised)',
}

const ROW: CSSProperties = {
  position: 'relative',
  display: 'block',
  width: '100%',
  marginBottom: 4,
  textAlign: 'left',
}

function overlay(side: 'left' | 'right'): CSSProperties {
  return {
    ...PANE,
    position: 'absolute',
    top: 0,
    bottom: 0,
    [side]: 0,
    zIndex: 'var(--z-rail-peek)',
    boxShadow: 'var(--pop-shadow)',
  }
}

interface PaneProps {
  name: string
  items: string[]
  hold: PickerHold
  label: string
  selected: number
  style: CSSProperties
  onSelect: (index: number) => void
}

function DemoPane({ name, items, hold, label, selected, style, onSelect }: PaneProps) {
  return (
    <div style={style} data-demo-pane={name}>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 6 }}>
        {items.map((item, index) => (
          <button
            key={item}
            type="button"
            className="btn"
            style={ROW}
            aria-pressed={index === selected}
            onClick={() => onSelect(index)}
          >
            {item}
            {hold.active ? (
              <PickerBadge position={index + 1} exact={hold.exactIndex === index + 1} />
            ) : null}
          </button>
        ))}
      </div>
      {hold.active ? (
        <PickerStrip
          label={label}
          prefix={hold.prefix}
          target={hold.exactIndex === null ? null : `${name} ${hold.exactIndex}`}
        />
      ) : null}
    </div>
  )
}

const numbered = (name: string) =>
  Array.from({ length: 12 }, (_, index) => `${name} ${String.fromCharCode(97 + index)}`)

/** One rail's worth of state: a list, its picker and its pane. */
function useDemoRail(name: string, modifier: HoldModifier) {
  const [items] = useState(() => numbered(name))
  const [selected, setSelected] = useState(0)
  const picker = useHoldPicker({
    modifier,
    count: items.length,
    current: selected,
    onSelect: setSelected,
  })
  // The app passes `useStoredFlag(...)` here; a story writes no storage.
  const pane = usePeekablePane(useState(modifier === 'Control'), {
    peek: picker.hold.active,
  })
  return { name, items, selected, setSelected, picker, pane }
}

function HoldDemo() {
  const sessions = useDemoRail('session', 'Control')
  const crew = useDemoRail('crew', 'Alt')
  return (
    <>
      <div className="sb-inline-tools">
        {[sessions, crew].map(({ name, pane }) => (
          <button
            key={name}
            type="button"
            className="btn"
            data-demo={`toggle ${name}`}
            aria-pressed={pane.visible}
            onClick={pane.toggle}
          >
            {name} list {pane.open ? 'open' : pane.peeking ? 'peeking' : 'closed'}
          </button>
        ))}
        <DemoModal name="a modal" layer="settings" onDismiss={() => {}} />
        <button
          type="button"
          className="btn"
          data-demo="suppress"
          onClick={sessions.picker.suppress}
        >
          suppress ctrl
        </button>
      </div>
      <div style={STAGE} data-demo="stage">
        {sessions.pane.visible ? (
          <DemoPane
            {...sessions}
            hold={sessions.picker.hold}
            label={PICKER_LABEL}
            style={sessions.pane.peeking ? overlay('left') : PANE}
            onSelect={sessions.setSelected}
          />
        ) : null}
        <div style={{ flex: 1, minWidth: 0, padding: 10 }} data-demo="main">
          <textarea
            className="settings-input"
            aria-label="field"
            rows={3}
            style={{ width: '100%' }}
          />
          <p className="sb-note">
            session{' '}
            <span className="sb-readout" data-demo="session">
              {sessions.selected + 1}
            </span>
            , crew{' '}
            <span className="sb-readout" data-demo="crew">
              {crew.selected + 1}
            </span>
          </p>
        </div>
        {crew.pane.visible ? (
          <DemoPane
            {...crew}
            hold={crew.picker.hold}
            label={CREW_PICKER_LABEL}
            style={crew.pane.peeking ? overlay('right') : PANE}
            onSelect={crew.setSelected}
          />
        ) : null}
      </div>
    </>
  )
}

export function HoldPickerStory() {
  const [mounted, setMounted] = useState(true)
  return (
    <div className="sb-panel">
      <div className="sb-inline-tools">
        <button
          type="button"
          className="btn"
          data-demo="mount"
          aria-pressed={mounted}
          onClick={() => setMounted((value) => !value)}
        >
          {mounted ? 'unmount' : 'mount'} both pickers
        </button>
      </div>
      {mounted ? <HoldDemo /> : null}
    </div>
  )
}
