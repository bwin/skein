import { useState } from 'react'
import { MOD_LABEL, IS_MAC } from '../../platform'
import { crewOrder } from '../../components/CrewRail'
import { HeaderAgentSelect } from '../../components/HeaderAgentSelect'
import { SidebarToggle } from '../../components/SidebarToggle'
import { SplitButton } from '../../components/SplitButton'
import { SB_MODEL } from '../../fixture-kit/specimens/audit-models'
import { SB_PRIMARY_SESSION } from '../../fixture-kit/specimens/store-records'
import { REPO } from '../../fixture-kit/workspace'
import type { Ordered, Story } from './types'
import { SendGlyph } from './shared'

const SEND_SHORTCUT = `${MOD_LABEL}${IS_MAC ? '' : '+'}Enter`

function ButtonsStory() {
  const [last, setLast] = useState('none yet')
  const [agent, setAgent] = useState<string | null>(null)
  const [railOpen, setRailOpen] = useState(true)
  const [crewOpen, setCrewOpen] = useState(false)
  return (
    <div className="sb-button-story">
      <div className="sb-button-row">
        <button type="button" className="btn" onClick={() => setLast('secondary')}>
          secondary
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setLast('primary')}
        >
          send
        </button>
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => setLast('danger')}
        >
          stop
        </button>
        <button
          type="button"
          className="btn btn-small"
          onClick={() => setLast('small')}
        >
          retry
        </button>
        <button
          type="button"
          className="text-button"
          onClick={() => setLast('text button')}
        >
          show full report
        </button>
        <button type="button" className="btn" disabled>
          disabled
        </button>
      </div>
      <div className="sb-button-variant">
        <span className="sb-type-label">with options</span>
        <span className="sb-note">
          10g split · primary main · 10d popover-surface menu (300px, 1px border,
          3px radius) · the chevron opens a local panel
        </span>
        <SplitButton
          label="Send prompt"
          hint={`Send prompt (${SEND_SHORTCUT}) · Enter adds a line`}
          icon={<SendGlyph />}
          menuLabel="Prompt options: stop turn keeps the queue; stop all drops it"
          onClick={() => setLast('split · send')}
          items={[
            {
              label: 'stop turn · keep queue',
              description: 'Stop the running turn. Queued messages stay and run next.',
              onSelect: () => setLast('split · stop turn, queue kept'),
            },
            {
              label: 'stop all · drop queue',
              description: 'Stop the running turn and drop any queued messages.',
              danger: true,
              onSelect: () => setLast('split · stop all, queue dropped'),
            },
          ]}
        />
      </div>
      <div className="sb-button-variant">
        <span className="sb-type-label">dropdown + rail toggles</span>
        <span className="sb-note">
          The real title-adjacent agent selector and the production 24×24 rail
          toggles. The trigger is transparent at rest; the 300px 10d menu is
          on the popover surface (1px border, 3px radius). An active toggle keeps a
          transparent box — its accent icon and bar carry the state, and
          hover/press add only a tint.
        </span>
        <div className="sb-button-row">
          <HeaderAgentSelect
            items={crewOrder(SB_MODEL)}
            selectedTaskId={agent}
            sessionStatus="active"
            sessionTitle={SB_PRIMARY_SESSION.title}
            onSelect={(taskId) => {
              setAgent(taskId)
              setLast(taskId ? 'branch selected' : 'main selected')
            }}
          />
          <SidebarToggle
            side="left"
            open={railOpen}
            label="session list"
            onToggle={() => {
              setRailOpen((value) => !value)
              setLast('toggled the session list')
            }}
          />
          <SidebarToggle
            side="right"
            open={crewOpen}
            label="crew pane"
            onToggle={() => {
              setCrewOpen((value) => !value)
              setLast('toggled the crew pane')
            }}
          />
        </div>
      </div>
      <p className="sb-note">
        Last local action: <span className="sb-readout">{last}</span>. Focus with
        Tab to see the production focus ring; the disabled specimen is visibly
        inert. The split main sends and its chevron opens a local menu; the
        dropdown opens the real 300px agent menu, and the active rail
        toggle stays transparent until hover or press. No row navigates or
        sends.
      </p>
    </div>
  )
}

function InputsStory() {
  const [cwd, setCwd] = useState(REPO)
  const [value, setValue] = useState('Remove the legacy re-export')
  const [search, setSearch] = useState('')
  const [mode, setMode] = useState('acceptEdits')
  const [wide, setWide] = useState(false)
  return (
    <div className="sb-input-story">
      <label className="settings-field sb-field-wide">
        <span className="settings-label">Default working directory</span>
        <input
          className="settings-input"
          value={cwd}
          spellCheck={false}
          onChange={(event) => setCwd(event.currentTarget.value)}
        />
        <span className="settings-note">editable locally · {cwd.length} chars</span>
      </label>
      <div className="session-filter sb-field-wide">
        <input
          type="search"
          value={search}
          placeholder="filter title, project, cwd…"
          aria-label="Filter sessions"
          onChange={(event) => setSearch(event.currentTarget.value)}
        />
        {search ? (
          <button type="button" className="text-button" onClick={() => setSearch('')}>
            clear
          </button>
        ) : null}
      </div>
      <label className="settings-field">
        <span className="settings-label">Permission mode</span>
        <select
          className="settings-select"
          value={mode}
          onChange={(event) => setMode(event.currentTarget.value)}
        >
          <option value="acceptEdits">acceptEdits — edits approved</option>
          <option value="default">default — promptable tools denied</option>
          <option value="bypassPermissions">bypassPermissions — no checks</option>
        </select>
      </label>
      <label className="settings-field settings-toggle-field">
        <span className="settings-toggle">
          <input
            type="checkbox"
            className="settings-checkbox"
            checked={wide}
            onChange={(event) => setWide(event.currentTarget.checked)}
          />
          <span className="settings-label settings-toggle-label">Wide minimap</span>
        </span>
        <span className="settings-note">toggle works locally</span>
      </label>
      <label className="settings-field sb-field-wide">
        <span className="settings-label">Composer input</span>
        <textarea
          className="composer-input"
          rows={3}
          value={value}
          spellCheck={false}
          aria-label="Composer example"
          onChange={(event) => setValue(event.currentTarget.value)}
        />
        <span className="settings-note">
          {SEND_SHORTCUT} sends · enter newline (default) — {value.length} chars
        </span>
      </label>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'buttons',
    order: 30,
    level: 'foundations',
    title: 'Buttons',
    blurb:
      'The production .btn family, primary/danger variants, the small queue action, the text-button disclosure, the 10g split with its current send copy, and the agent dropdown and 24×24 rail toggles.',
    source: 'app/src/components/buttons.css',
    layout: 'pad',
    previewHeight: 270,
    canvasHeight: 460,
    notes: [
      'Buttons are 25px tall with a small radius; the mono label is part of the app’s texture.',
      'The primary button and the 10g split main share the filled accent surface; danger stays outlined.',
      'The split title uses the current send copy: Ctrl/Cmd+Enter sends, Enter adds a line.',
      'The 10g split keeps the primary fill on the main and chevron; its 10d menu is a 300px panel on the popover surface (#0b1016, 1px #2b3745 border, 3px radius).',
      'The dropdown is the real title-adjacent HeaderAgentSelect: its trigger is transparent at rest (hover/open tint only) and its menu is the 300px 10d panel on the popover surface — #0b1016, 1px #2b3745 border, 3px radius.',
      'The rail toggles are the real SidebarToggle at a fixed 24×24; aria-pressed=true keeps a transparent background and switches the icon and bar to accent. Hover and press add only the normal accent tint.',
    ],
    behavior: [
      'Clicking a specimen records the last local action.',
      'The split chevron opens the real 10d menu; its stop rows record an action and close the menu.',
      'The dropdown opens the portalled agent menu; its trigger only tints while hovered or open.',
      'The rail toggles swap pressed state locally; the active toggle stays transparent until hover or press.',
      'Focus rings come from :focus-visible.',
    ],
    accessibility: [
      'All specimens are native buttons.',
      'The disabled button is genuinely disabled and skipped by keyboard focus.',
      'The split is a labelled group with a labelled menu trigger; both rail toggles expose aria-pressed and a derived Show/Hide name.',
    ],
    usedIn: [
      { label: 'Composer', href: '#/composites/composer' },
      { label: 'Queue panel', href: '#/controls/queue-panel' },
      { label: 'SplitButton', href: '#/controls/split-button' },
      { label: 'HeaderAgentSelect', href: '#/controls/header-agent-select' },
      { label: 'SidebarToggle', href: '#/controls/sidebar-toggle' },
    ],
    render: () => <ButtonsStory />,
  },
  {
    id: 'inputs',
    order: 50,
    level: 'foundations',
    title: 'Inputs',
    blurb:
      'Settings, session filter, select, checkbox and the composer textarea in their real form styles. Every field edits locally.',
    source: 'app/src/components/settings.css',
    layout: 'pad',
    previewHeight: 250,
    canvasHeight: 520,
    notes: [
      'The filter row is the real .session-filter shell around a search input.',
      'The textarea keeps the composer’s mono 12px scale and focus border.',
      'The checkbox is native; only its shell is restyled.',
      'The composer hint now reflects the default send shortcut: Ctrl/Cmd+Enter sends, Enter adds a line.',
    ],
    behavior: ['Typing, selecting and toggling all update local story state.'],
    accessibility: [
      'Every field has a visible label or an aria-label.',
      'Focus uses the accent border and a :focus-visible outline.',
    ],
    usedIn: [
      { label: 'SettingsModal', href: '#/views/settings-modal' },
      { label: 'SessionSidebar', href: '#/views/session-sidebar' },
    ],
    render: () => <InputsStory />,
  },
]
