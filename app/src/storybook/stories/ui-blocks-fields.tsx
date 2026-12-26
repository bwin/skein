import { useRef, useState } from 'react'
import { buildModel } from '../../model'
import { CrewRail } from '../../components/CrewRail'
import { DraftEmpty } from '../../components/DraftEmpty'
import { EmptyState } from '../../components/ui/EmptyState'
import { RangeField } from '../../components/ui/RangeField'
import { Segmented } from '../../components/ui/Segmented'
import { REPO } from '../../fixture-kit/workspace'
import spoolArt from '../../assets/spool.png'
import { Pair, PairStyles } from './ui-blocks-pair'

const EMPTY_MODEL = buildModel([])

/** The cwd bar is DraftEmpty's own; the primitive side repeats it so both frames match. */
function CwdBar() {
  return (
    <div className="draft-cwd-bar">
      <label className="draft-cwd-field">
        <span className="new-label">working directory</span>
        <input type="text" defaultValue={REPO} readOnly aria-label="Working directory" />
      </label>
      <span className="draft-cwd-note">claude starts here</span>
    </div>
  )
}

export function EmptyStateStory() {
  const cwdRef = useRef<HTMLInputElement>(null)
  return (
    <div className="ubs-story" data-story="ui-empty-state">
      <PairStyles />
      <Pair
        name="empty-default"
        space={440}
        todayLabel="production DraftEmpty"
        width="100%"
        bare
        today={
          <div style={{ height: 420, display: 'flex', flexDirection: 'column' }}>
            <DraftEmpty cwd={REPO} cwdRef={cwdRef} onCwdChange={() => undefined} />
          </div>
        }
      >
        <div style={{ height: 420, display: 'flex', flexDirection: 'column' }}>
          <CwdBar />
          <main className="transcript-scroll draft-transcript-scroll" aria-label="Draft session">
            <EmptyState
              illustration={<img src={spoolArt} alt="" />}
              label="draft"
              title="Nothing has started yet."
              note="No process, no session id and no API call until the first prompt. Sending creates the real session with these settings."
              steps={['01 · set cwd', '02 · choose permissions, model + effort', '03 · attach files and send the first prompt']}
            />
          </main>
        </div>
      </Pair>
      <Pair
        name="empty-compact"
        space={310}
        todayLabel="production CrewRail (no agents)"
        width={280}
        bare
        today={
          <div style={{ display: 'flex', height: 300 }}>
            <div style={{ flex: 1, display: 'flex', minWidth: 0 }}>
              <CrewRail model={EMPTY_MODEL} />
            </div>
          </div>
        }
      >
        <div style={{ display: 'flex', height: 300 }}>
          <aside className="rail" aria-label="Agent crew" style={{ flex: 1 }}>
            <div className="rail-head" aria-hidden="true">
              <div>
                <div className="rail-title">crew</div>
                <div className="rail-subtitle">0 agents</div>
              </div>
              <div className="rail-counts">
                <span className="rail-count">{0} active</span>
                <span className="rail-count">{0} done</span>
              </div>
            </div>
            <div className="rail-list">
              <EmptyState
                density="compact"
                title="No agents in this session."
                note="Subagent tasks appear here when Claude delegates."
              />
            </div>
          </aside>
        </div>
      </Pair>
    </div>
  )
}

const SEND_OPTIONS = [
  { value: 'ctrl-enter', label: 'Ctrl+Enter' },
  { value: 'enter', label: 'Enter' },
] as const

export function FieldStory() {
  const [width, setWidth] = useState(48)
  const [send, setSend] = useState<'ctrl-enter' | 'enter'>('ctrl-enter')
  const readout = `${width} rem`
  return (
    <div className="ubs-story" data-story="ui-fields">
      <PairStyles />
      <Pair name="field-range" space={90} width={420}>
        <RangeField
          id="ubs-primitive-range"
          label="Transcript width"
          min={30}
          max={80}
          step={0.25}
          value={width}
          valueText={readout}
          note="Maximum reading column, in rem. Applied after Save."
          onChange={setWidth}
        />
      </Pair>
      <Pair name="field-segmented" space={90} width={420}>
        <Segmented
          labelId="ubs-primitive-seg"
          label="Send with"
          options={SEND_OPTIONS}
          value={send}
          onChange={setSend}
          note="Plain Enter adds a line. Applies after Save."
        />
      </Pair>
    </div>
  )
}
