import { useEffect, useRef } from 'react'
import { SessionMinimap } from '../../components/SessionMinimap'
import { TaskPane } from '../../components/shell/TaskPane'
import { Transcript } from '../../components/Transcript'
import {
  SB_BANDS_DONE,
  SB_BANDS_DONE_TASK,
} from '../../fixture-kit/specimens/minimap-bands'
import { useSessionsStore } from '../../sessions'
import { afterFrames } from './shared'
import type { Ordered, Story, StoryContext } from './types'

type View = 'main-closed' | 'main-open' | 'pane-closed' | 'pane-open'

const VIEWS: { id: View; label: string; hint: string }[] = [
  { id: 'main-closed', label: 'hand-back in the main session, closed', hint: 'band inside the task band · head only' },
  { id: 'main-open', label: 'hand-back in the main session, open', hint: 'band follows the open report' },
  { id: 'pane-closed', label: 'hand-back in a subagent pane, closed', hint: 'own band in the pane · head only' },
  { id: 'pane-open', label: 'hand-back in a subagent pane, open', hint: 'band follows the open report' },
]

/** `main-closed`, `main-closed-wide`, … : every view in the narrow and the wide rail. */
function parseVariant(variant: string): { view: View; wide: boolean } {
  const wide = variant.endsWith('-wide')
  const id = wide ? variant.slice(0, -'-wide'.length) : variant
  return { view: (VIEWS.find((view) => view.id === id)?.id ?? 'main-closed') as View, wide }
}

/** The pane reads the rail width from the settings, as in the app. */
function useWideRail(wide: boolean) {
  useEffect(() => {
    const { settings, updateSettings } = useSessionsStore.getState()
    const before = settings.wideMinimap
    updateSettings({ ...settings, wideMinimap: wide })
    return () => {
      updateSettings({ ...useSessionsStore.getState().settings, wideMinimap: before })
    }
  }, [wide])
}

function MinimapBandsStory({ variant }: StoryContext) {
  const { view, wide } = parseVariant(variant)
  const frame = useRef<HTMLDivElement | null>(null)
  const scroller = useRef<HTMLElement | null>(null)
  const pane = view.startsWith('pane')
  useWideRail(wide)

  // The open views open the report once the transcript has laid out.
  useEffect(() => {
    if (!view.endsWith('-open')) return
    return afterFrames(4, () => {
      frame.current?.querySelector<HTMLButtonElement>('.handback-head')?.click()
    })
  }, [view])

  return (
    <div className="sb-minimap-story" ref={frame}>
      {pane && SB_BANDS_DONE_TASK ? (
        <TaskPane
          model={SB_BANDS_DONE}
          task={SB_BANDS_DONE_TASK}
          loaded={undefined}
          onSelectTask={() => {}}
        />
      ) : (
        <div className="session-transcript-pane">
          <main className="transcript-scroll sb-minimap-scroll" ref={scroller}>
            <Transcript model={SB_BANDS_DONE} onFocus={() => {}} />
          </main>
          <SessionMinimap scrollerRef={scroller} wide={wide} />
        </div>
      )}
      <p className="sb-note">
        The report a subagent hands back is a full-width band in the agent
        colour with a dark hairline round it, {pane ? 'a block of the pane’s own list' : 'on top of its task card’s violet band'}.
        A closed report is only its head, so its band is as thin as the
        head; open it and the band grows with the body. Hover the band for
        the report&apos;s label, its first lines and its line count. The
        rail keeps its size and the transcript does not move.
      </p>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'session-minimap-agents',
    order: 351,
    level: 'composites',
    title: 'SessionMinimap hand-back band',
    blurb:
      'The hand-back band on the production minimap, in the main session and in a subagent pane, open and closed, in the narrow and the wide rail.',
    source: 'app/src/components/SessionMinimap.tsx',
    variants: VIEWS.flatMap((view) => [
      { id: view.id, label: view.label, hint: view.hint },
      { id: `${view.id}-wide`, label: `${view.label} · wide rail`, hint: `${view.hint} · 132px rail` },
    ]),
    layout: 'transcript',
    previewHeight: 320,
    canvasHeight: 620,
    notes: [
      'The hand-back is a band at the report block: the data attribute `data-mm-kind="handback"` names it, and the same measurement finds it inside a task card in the main session and as a row of a subagent pane. It has a 2px floor, no status edge and a dark hairline.',
      'A closed report is only its head; the band opens and closes with the report. The hover card reads `data-mm-label`, `data-mm-excerpt` and `data-mm-lines`, so it works for a closed report too.',
      'The gap mask that keeps a 1px real track after a band edge stops at the hand-back band, so the report is never sliced.',
    ],
    behavior: [
      'Hover the hand-back band for its card: label, the start of the report, and its line count. The card is an overlay; the rail and the transcript keep their boxes.',
      'Open and close the report in the transcript; the band follows.',
      'The legend lists hand-back under type · band.',
    ],
    accessibility: [
      'The map, its legend and the hover card are aria-hidden: they are a second view of the transcript. The report keeps its own button.',
    ],
    usedIn: [{ label: 'SessionMinimap', href: '#/composites/session-minimap' }],
    render: (context) => <MinimapBandsStory {...context} />,
  },
]
