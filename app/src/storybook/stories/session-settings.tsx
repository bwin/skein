import { SessionSettingsGroup } from '../../components/ui/SessionSettingsGroup'
import { useLocalSettings } from '../../fixture-kit/local-settings'
import type { LocalSettingsInput } from '../../fixture-kit/local-settings'
import { MODEL } from '../../fixture-kit/workspace'
import type { CoverageRow, Ordered, Story, StoryContext } from './types'

const HAIKU = 'claude-haiku-4-5'

/** One input per state a session can be in, with what the cell shows. */
const STATES: { id: string; label: string; input: LocalSettingsInput }[] = [
  {
    id: 'no-process',
    label: 'no process · the last model, effort and mode, nothing chosen',
    input: { status: 'exited', value: {}, last: { model: HAIKU, effort: 'low', permissionMode: 'default' } },
  },
  {
    id: 'saved',
    label: 'saved session, no process this run · the model and effort of its last answer',
    input: { status: 'idle', value: {}, recorded: { model: HAIKU, effort: 'xhigh' } },
  },
  {
    id: 'saved-chosen',
    label: 'saved session · a choice beats the recorded effort',
    input: { status: 'idle', value: { effort: 'low' }, recorded: { model: HAIKU, effort: 'xhigh' } },
  },
  {
    id: 'running',
    label: 'running · applied values',
    input: { status: 'active', value: { model: HAIKU, effort: 'high' } },
  },
  {
    id: 'changing',
    label: 'change under way',
    input: {
      status: 'active',
      value: { model: HAIKU, effort: 'high' },
      settings: { saving: true, requested: { model: 'sonnet' } },
    },
  },
  {
    id: 'refused',
    label: 'change refused',
    input: {
      status: 'active',
      value: { model: HAIKU, effort: 'high' },
      settings: { error: 'Model "claude-next" was not found.' },
    },
  },
  {
    id: 'read-failed',
    label: 'read failed',
    input: {
      status: 'active',
      value: { model: HAIKU },
      settings: { applied: null, loaded: false, error: 'The CLI did not answer in time.' },
    },
  },
  {
    id: 'bypass-chosen',
    label: 'bypass chosen before a start',
    input: { status: 'idle', value: { effort: 'high', permissionMode: 'bypassPermissions' } },
  },
  {
    id: 'bypass-running',
    label: 'running with bypass',
    input: {
      status: 'active',
      value: { model: HAIKU, effort: 'high', permissionMode: 'bypassPermissions' },
    },
  },
  {
    id: 'foreign-mode',
    label: 'a mode Skein does not offer',
    input: { status: 'active', value: { model: HAIKU, effort: 'high', permissionMode: 'plan' } },
  },
  {
    id: 'unknown-model',
    label: 'a model with no entry of its own',
    input: { status: 'active', value: { model: MODEL, effort: 'high' } },
  },
]

function StateCell({ label, input, width }: { label: string; input: LocalSettingsInput; width?: number }) {
  const settings = useLocalSettings(input)
  return (
    <div className="sb-panel" style={{ width, maxWidth: '100%' }}>
      <span className="sb-cell-label">{label}</span>
      <SessionSettingsGroup
        density="compact"
        view={settings.view}
        onChange={settings.onChange}
        loadModels={false}
      />
    </div>
  )
}

function FieldCell() {
  const settings = useLocalSettings({ status: 'idle', value: { effort: 'medium' } })
  return (
    <div className="sb-panel">
      <SessionSettingsGroup
        density="field"
        view={settings.view}
        onChange={settings.onChange}
        loadModels={false}
        notes={{ effort: 'Each field has its label and its note.' }}
      />
    </div>
  )
}

function SettingsGroupStory({ variant }: StoryContext) {
  if (variant === 'field') return <FieldCell />
  if (variant === 'narrow') {
    return <StateCell label="200px · one control per line" width={200} input={STATES[1].input} />
  }
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {STATES.map((state) => (
        <StateCell key={state.id} label={state.label} input={state.input} />
      ))}
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'session-settings',
    order: 2410,
    level: 'controls',
    title: 'SessionSettingsGroup',
    blurb:
      'Model, effort and permission mode, always chosen together: one row in the prompt card, three labelled fields on the Settings page for new sessions.',
    source: 'app/src/components/ui/SessionSettingsGroup.tsx',
    variants: [
      { id: 'states', label: 'all states' },
      { id: 'narrow', label: 'narrow' },
      { id: 'field', label: 'settings fields' },
    ],
    layout: 'pad',
    previewHeight: 220,
    canvasHeight: 620,
    notes: [
      'Without a process a choice waits for the next start; with one it changes the process.',
      'With nothing chosen the next start uses what a process of this session last applied in this run, else the model and effort of the last answer in the transcript, else the CLI default (blank). While a model or effort is remembered, the CLI default is not available for it: the entry is disabled and the effort reset key is guarded, each with the reason in its tooltip.',
      'The applied model is a full id. It shows the list entry only when exactly one fits; otherwise the id stands in the list as its own entry.',
      'A mode Skein does not offer (plan, auto, dontAsk) is shown by its CLI name and stays until it is changed.',
      'The chips take their width from the row, so a list that arrives later moves nothing.',
    ],
    behavior: [
      'Choose a model, an effort or a mode; the cell updates locally.',
      'In a running session CLI default and bypassPermissions are disabled in their lists.',
      'While a change is on its way the controls keep their focus and take no second change.',
    ],
    accessibility: [
      'The group is named Session settings; each select is named Model or Permission mode, the bars are a radiogroup named Effort.',
      'The tooltip of a select opens on keyboard focus with the full value and the reason why an entry is disabled.',
      'A refused change is an alert; the bypass warning is a status.',
    ],
    usedIn: [
      { label: 'Composer action row', href: '#/composites/composer' },
      { label: 'SettingsModal', href: '#/views/settings-modal' },
    ],
    render: (context) => <SettingsGroupStory key={context.variant} {...context} />,
  },
]

export const coverage: Ordered<CoverageRow>[] = [
  {
    file: 'ui/SessionSettingsGroup.tsx',
    order: 2420,
    status: 'story',
    story: 'session-settings',
    note: 'No process (last applied; recorded in the transcript; recorded with a choice), running, change under way, change refused, read failed, bypass chosen, running with bypass, a mode Skein does not offer and a model without an entry, in the compact density; the field density and a 200px row as variants. All choices are local; the catalogue is seeded.',
  },
]
