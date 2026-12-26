import { useMemo, useState } from 'react'
import { buildModel } from '../../model'
import { Transcript } from '../../components/Transcript'
import { eventBuilders, text, toolUse } from '../../fixture-kit/events'
import type { ReplayEvent } from '../../types'
import { useStickToBottom } from '../../ui/useStickToBottom'
import type { CoverageRow, Ordered, Story, StoryContext } from './types'

const { user, assistant, toolResult } = eventBuilders('sbx-forming')

const listing = (name: string) =>
  Array.from({ length: 40 }, (_, line) => `${name} · line ${line + 1}`).join('\n')

const EARLIER: ReplayEvent[] = [
  user('Check the exporter and tell me what is left over.'),
  ...Array.from({ length: 8 }, (_, index) =>
    assistant([text(`Note ${index + 1}: this part of the exporter is in use and stays as it is.`)]),
  ),
]

/** A call and its result, as two steps. */
function call(id: string, file: string, isError = false): ReplayEvent[] {
  const toolUseId = `toolu_sbx_forming_${id}`
  return [
    assistant([toolUse(toolUseId, 'Read', { file_path: `src/export/${file}` })]),
    toolResult(toolUseId, isError ? 'File does not exist.' : listing(file), { isError }),
  ]
}

const SECOND = call('second', 'legacy.ts')
const THIRD = call('third', 'manifest.ts')

/** What arrives, one event per press. The first steps are there from the start. */
const ARRIVALS: Record<string, { start: number; events: ReplayEvent[] }> = {
  call: { start: 2, events: [...call('first', 'index.ts'), ...SECOND, ...THIRD] },
  failed: { start: 2, events: [...call('missing', 'missing.ts', true), ...SECOND, ...THIRD] },
  thought: {
    start: 1,
    events: [
      assistant([{ type: 'thinking', thinking: listing('thought') }]),
      assistant([{ type: 'thinking', thinking: 'The legacy branch is next.' }]),
      ...SECOND,
      ...THIRD,
    ],
  },
}

function Forming({ variant }: { variant: string }) {
  const { start, events } = ARRIVALS[variant] ?? ARRIVALS.call
  const [arrived, setArrived] = useState(start)
  const follow = useStickToBottom(variant)
  const model = useMemo(
    () => buildModel([...EARLIER, ...events.slice(0, arrived)]),
    [events, arrived],
  )
  const done = arrived >= events.length
  return (
    <div className="sb-panel">
      <div className="sb-inline-tools">
        <button
          type="button"
          className="btn"
          data-demo="next event"
          disabled={done}
          onClick={() => setArrived(arrived + 1)}
        >
          next event
        </button>
        <span className="sb-readout">
          {arrived} of {events.length} events
        </span>
      </div>
      <div
        ref={follow.ref}
        className="transcript-scroll"
        style={{ height: 420, border: '1px solid var(--line)' }}
        data-demo="scroller"
        tabIndex={0}
        role="region"
        aria-label="Transcript"
      >
        <Transcript model={model} onFocus={() => {}} />
      </div>
      <p className="sb-note">
        Open the last row, then press “next event” until the next call is there.
        The row becomes the first row of a tool group. It is the same row: an open
        row stays open and the group starts open with it, a closed one is folded
        into the group.
      </p>
    </div>
  )
}

export const coverage: Ordered<CoverageRow>[] = [
  {
    file: 'transcript/HoldOpenRow.tsx',
    order: 2401,
    status: 'parent',
    note: 'Keeps an opened row in place while a group head appears above it. Shown in the tool-group-forming story.',
  },
  {
    file: 'transcript/count-of.ts',
    order: 2402,
    status: 'parent',
    note: 'A count with its noun, `1 line` or `12 lines`. Shown in the tool-row and handback stories.',
  },
]

export const stories: Ordered<Story>[] = [
  {
    id: 'tool-group-forming',
    order: 312,
    level: 'composites',
    title: 'Tool group, forming',
    blurb:
      'A lone tool call or thought that becomes a tool group while the reader watches, on the real Transcript and scroll-follow.',
    source: 'app/src/components/transcript/ToolGroup.tsx',
    variants: [
      { id: 'call', label: 'call' },
      { id: 'failed', label: 'failed call' },
      { id: 'thought', label: 'thought' },
    ],
    layout: 'pad',
    previewHeight: 300,
    canvasHeight: 620,
    notes: [
      'One call is a plain row. With the next call of the same run both stand in a tool group.',
      'The group starts open when a row in it was open, folded when none was.',
      'A failed call stays visible in the folded group as a pinned row; it is the same row too.',
      'A later call changes nothing: an open group stays open, a folded one stays folded.',
    ],
    behavior: [
      'Press “next event” to add the next call, then its result.',
      'At the end of the transcript the view follows. Scrolled up, what is being read stays in place.',
    ],
    accessibility: [
      'The row keeps its button, its focus and its body id when the group forms around it.',
    ],
    usedIn: [{ label: 'Transcript', href: '#/views/transcript' }],
    render: ({ variant }: StoryContext) => <Forming key={variant} variant={variant} />,
  },
]
