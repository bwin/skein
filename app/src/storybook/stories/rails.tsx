import { useState, useEffect, useLayoutEffect, type CSSProperties } from 'react'
import { useSessionsStore } from '../../sessions'
import { AppTitlebar } from '../../components/AppTitlebar'
import { CrewRail } from '../../components/CrewRail'
import { PaneResizer } from '../../components/PaneResizer'
import { SessionSidebar } from '../../components/SessionSidebar'
import { SB_TASK, SB_MODEL } from '../../fixture-kit/specimens/audit-models'
import { SB_PRIMARY_SESSION, SB_SESSIONS } from '../../fixture-kit/specimens/store-records'
import { SB_RAW_EVENTS, SB_RUNNING_EVENT_COUNT, SB_SESSION_ID } from '../../fixture-kit/specimens/audit-session'
import { eventBuilders, toolUse } from '../../fixture-kit/events'
import { REPO } from '../../fixture-kit/workspace'
import { buildModel } from '../../model'
import type { CoverageRow, Ordered, Story, StoryContext } from './types'

const { assistant, taskStarted, taskCompleted } = eventBuilders('sbx-crew')

/** One more agent of the main session. */
function agent(id: string, description: string, isBackgrounded = false) {
  const toolUseId = `toolu_sbx_crew_${id}`
  const prompt = `${description}.`
  return [
    assistant([toolUse(toolUseId, 'Agent', { prompt })]),
    taskStarted({ toolUseId, taskId: `task_sbx_crew_${id}`, description, prompt, isBackgrounded, subagentType: 'general-purpose' }),
  ]
}

/** Agents that are not finished: two running, one launched, one queued. */
const AT_WORK = buildModel([
  ...SB_RAW_EVENTS.slice(0, SB_RUNNING_EVENT_COUNT),
  ...agent('second', 'Check the release notes'),
  ...agent('launched', 'Watch the nightly build', true),
  ...agent('queued', 'List the open questions'),
  { ...taskCompleted('task_sbx_crew_queued', 0), patch: { status: 'queued' } },
])

function CrewStory({ variant }: StoryContext) {
  const start =
    variant === 'subagent' || variant === 'running' ? SB_TASK?.taskId ?? null : null
  const [selected, setSelected] = useState<string | null>(start)
  useEffect(() => setSelected(start), [start, variant])
  return (
    <div className="sb-crew-story">
      <CrewRail
        model={variant === 'running' ? AT_WORK : SB_MODEL}
        session={SB_PRIMARY_SESSION}
        status="active"
        costUsd={0.234}
        messages={14}
        turns={3}
        agents={variant === 'running' ? 4 : 1}
        selectedTaskId={selected}
        onSelectTask={setSelected}
        hotkeys={
          variant === 'hotkeys'
            ? { active: true, prefix: '2', exactIndex: 2 }
            : undefined
        }
      />
      <div className="sb-inline-tools">
        <span className="sb-cell-label">selected</span>
        <span className="sb-readout">{selected ?? 'main session'}</span>
      </div>
    </div>
  )
}

function SidebarStory({ variant, preview }: StoryContext) {
  const [open, setOpen] = useState(true)
  const [width, setWidth] = useState(300)
  const [hotkeys, setHotkeys] = useState({
    active: false,
    prefix: '',
    exactIndex: null as number | null,
  })
  useLayoutEffect(() => {
    if (preview) return
    const previous = useSessionsStore.getState()
    const previousSelectedId = previous.selectedId
    const previousDraft = previous.draft
    useSessionsStore.setState({
      selectedId: variant === 'draft' ? null : SB_SESSION_ID,
      draft:
        variant === 'draft'
          ? {
              key: 'sb-draft',
              cwd: REPO,
              permissionMode: 'default',
              model: '',
              effort: 'medium',
            }
          : null,
      error: null,
    })
    return () => {
      useSessionsStore.setState({
        selectedId: previousSelectedId,
        draft: previousDraft,
      })
    }
  }, [preview, variant])
  useEffect(() => {
    setOpen(true)
    if (preview) return
    const previousFilter = useSessionsStore.getState().filter
    useSessionsStore.setState({
      filter: variant === 'filtered' ? 'release' : '',
    })
    setHotkeys(
      variant === 'hotkeys'
        ? { active: true, prefix: '2', exactIndex: 2 }
        : { active: false, prefix: '', exactIndex: null },
    )
    return () => {
      useSessionsStore.setState({ filter: previousFilter })
    }
  }, [preview, variant])
  return (
    <div
      className="sb-sidebar-story"
      style={{ '--rail-w': `${width}px` } as CSSProperties}
    >
      {open ? (
        <SessionSidebar
          onNavigate={() => {
            if (window.innerWidth <= 1100) setOpen(false)
          }}
          onClose={() => setOpen(false)}
          hotkeys={hotkeys}
          resizer={
            <PaneResizer
              edge="right"
              value={width}
              min={220}
              max={480}
              label="Resize session list"
              onChange={setWidth}
              onReset={() => setWidth(300)}
            />
          }
        />
      ) : (
        <div className="sb-closed-rail">
          <span className="settings-kicker">session list closed</span>
          <p className="sb-note">
            The real rail is unmounted by the app shell when it is closed.
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => setOpen(true)}
          >
            open session list
          </button>
        </div>
      )}
    </div>
  )
}

function AppTitlebarStory({ variant }: StoryContext) {
  const [railOpen, setRailOpen] = useState(variant !== 'rail-closed')
  const [last, setLast] = useState('none yet')
  useEffect(() => {
    setRailOpen(variant !== 'rail-closed')
    setLast('none yet')
  }, [variant])
  const rail =
    variant === 'session'
      ? undefined
      : {
          visible: railOpen,
          label: 'session list',
          onToggle: () => {
            setRailOpen((value) => !value)
            setLast('toggled the session list')
          },
        }
  return (
    <div className="sb-titlebar-story">
      <AppTitlebar
        sessionCount={SB_SESSIONS.length}
        connection={variant === 'rail-closed' ? 'connecting' : 'open'}
        connectionLabel={
          variant === 'rail-closed' ? 'connecting…' : 'local · connected'
        }
        onOpenSettings={() => setLast('opened settings')}
        rail={rail}
      />
      <div className="sb-titlebar-body">
        <span className="sb-cell-label">
          {variant === 'session'
            ? 'session loaded'
            : variant === 'draft'
              ? 'draft / home'
              : 'rail closed'}
        </span>
        <span className="sb-note">
          {variant === 'session'
            ? 'The loaded session shell keeps its rail toggle in the session header, so the titlebar omits the rail slot.'
            : 'Draft, home and opening states keep the rail toggle in the titlebar, so the session list is never unreachable.'}
        </span>
        <span className="sb-readout">
          {rail ? (railOpen ? 'rail open' : 'rail closed') : 'no rail slot'}
        </span>
        <span className="sb-note">
          Last local action: <span className="sb-readout">{last}</span>
        </span>
      </div>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'crew-rail',
    order: 340,
    level: 'composites',
    title: 'CrewRail',
    blurb:
      'The agent crew column: main session, ordered subagent cards, live progress and selection.',
    source: 'app/src/components/CrewRail.tsx',
    variants: [
      { id: 'main', label: 'main selected' },
      { id: 'subagent', label: 'subagent selected' },
      { id: 'running', label: 'at work', hint: 'running, launched and queued · one selected' },
      { id: 'hotkeys', label: 'hotkey hold' },
    ],
    layout: 'rail',
    previewHeight: 330,
    canvasHeight: 680,
    notes: [
      'Order is one stable tree: spawn order, then description.',
      'Active cards show live progress and usage; finished cards show the report preview.',
      'The left edge of a card at work has the tone of its status word, as on the task card: running blue, launched violet, queued grey. The “active” count is blue. The selected card has a lighter fill and a blue-grey outline.',
      'The rail is a single column, not a table.',
    ],
    behavior: ['Click main or an agent card to change the selected target.'],
    accessibility: [
      'Each card is a native button with aria-pressed.',
      'Dots are paired with a status word.',
    ],
    usedIn: [{ label: 'SessionView', href: '#/views/session-view' }],
    render: (context) => <CrewStory {...context} />,
  },
  {
    id: 'app-titlebar',
    order: 370,
    level: 'views',
    title: 'AppTitlebar',
    blurb:
      'The app-level titlebar: brand, session count, settings and connection, with an optional left rail toggle for draft, home and opening states.',
    source: 'app/src/components/AppTitlebar.tsx',
    variants: [
      { id: 'session', label: 'session · no rail' },
      { id: 'draft', label: 'draft · rail open' },
      { id: 'rail-closed', label: 'rail closed' },
    ],
    layout: 'pad',
    previewHeight: 170,
    canvasHeight: 260,
    notes: [
      'The component is presentational: no store and no network. Every value arrives as a prop.',
      'A loaded session omits the rail prop because its SessionView header owns the left rail toggle.',
      'Draft, home and opening states pass a rail with visible/onToggle, so the session list is never unreachable.',
      'The settings button is a local callback; the connection pill only reflects its connection and label props.',
      'Connection uses the production open/connecting/unsupported labels; no socket is opened in the storybook.',
    ],
    behavior: [
      'Click settings to record a local action.',
      'Click the rail toggle in draft/rail-closed to flip the local visible state and the aria-pressed readout.',
      'The session variant shows the titlebar without a rail slot.',
    ],
    accessibility: [
      'The titlebar is a header with a labelled connection pill; its full label is the shared tooltip.',
      'The settings action is a native button; the rail toggle is the shared 24×24 SidebarToggle with aria-pressed.',
      'Session count is text, not colour alone.',
    ],
    usedIn: [{ label: 'App shell' }],
    render: (context) => <AppTitlebarStory {...context} />,
  },
  {
    id: 'session-sidebar',
    order: 420,
    level: 'views',
    title: 'SessionSidebar',
    blurb:
      'The session list with filter, draft row, per-session dots, cost and agent count. Selection is local.',
    source: 'app/src/components/SessionSidebar.tsx',
    variants: [
      { id: 'default', label: 'default' },
      { id: 'hotkeys', label: 'hotkey hold' },
      { id: 'filtered', label: 'filtered' },
      { id: 'draft', label: 'draft row' },
    ],
    layout: 'rail',
    previewHeight: 340,
    canvasHeight: 720,
    notes: [
      'Order is current project first, then most recently updated.',
      'The filter matches title, project, cwd, slug and id.',
      'The hotkey strip appears while the session picker is held.',
      'A draft is the same row as a session: the row keeps its element when the first prompt turns it into one.',
      'The rail hides with the shared sidebar toggle, the one the session header uses.',
    ],
    behavior: [
      'Click a session to select it locally.',
      'Filter to narrow the list; clear returns the full list.',
      'The rail resize handle works locally.',
    ],
    accessibility: [
      'The list is labelled “Sessions”; each row is a native button.',
      'The dot and the title carry a shared tooltip, attached to the row button.',
      'The filter is a labelled search input.',
    ],
    usedIn: [{ label: 'App shell' }],
    render: (context) => <SidebarStory {...context} />,
  },
]

export const coverage: Ordered<CoverageRow>[] = [
  {
    file: 'AppTitlebar.tsx',
    order: 20,
    status: 'story',
    story: 'app-titlebar',
    note: 'Session without a rail, draft/home with rail open, rail closed; settings and rail are local.',
  },
  {
    file: 'CrewRail.tsx',
    order: 120,
    status: 'story',
    story: 'crew-rail',
    note: 'Main and subagent selection with live progress and reports; running, launched and queued agents, one of them selected.',
  },
  {
    file: 'PaneResizer.tsx',
    order: 270,
    status: 'story',
    story: 'pane-resizer',
    note: 'Right and left edges; drag, keyboard and reset.',
  },
  {
    file: 'SessionLoader.tsx',
    order: 290,
    status: 'story',
    story: 'session-loader',
    note: 'Animated 32px spool, label/note and the paused reduced-motion state.',
  },
  {
    file: 'SessionRow.tsx',
    order: 2300,
    status: 'parent',
    note: 'Parent: SessionSidebar. The one row of the session list; the draft variant of the sidebar story shows it before a session exists.',
  },
  {
    file: 'SessionSidebar.tsx',
    order: 310,
    status: 'story',
    story: 'session-sidebar',
    note: 'Default, hotkey hold and filtered variants; selection is local.',
  },
  {
    file: 'SidebarToggle.tsx',
    order: 340,
    status: 'story',
    story: 'sidebar-toggle',
    note: 'Left/right × open/closed at a fixed 24×24, measured in the story; active is accent on a transparent box, and the no-handler specimen is disabled.',
  },
]
