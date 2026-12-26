import { useRef, useState, useEffect } from 'react'
import { Transcript } from '../../components/Transcript'
import {
  THINKING_MODEL_BY_VARIANT,
  THINKING_EMPTY_SOURCE_BLOCKS,
  THINKING_SHORT_TEXT,
} from '../../fixture-kit/specimens/thinking'
import type { Ordered, Story, StoryContext } from './types'
import { afterFrames } from './shared'

function ThinkingStory({ variant }: StoryContext) {
  const scrollRef = useRef<HTMLElement | null>(null)
  const scrollFrameRef = useRef(0)
  const [readout, setReadout] = useState('idle')
  const [resetKey, setResetKey] = useState(0)
  const model =
    THINKING_MODEL_BY_VARIANT[variant] ?? THINKING_MODEL_BY_VARIANT.collapsed
  const stackStage =
    variant === 'grouped' ||
    variant === 'mixed' ||
    variant === 'sticky' ||
    variant === 'release'

  const updateReadout = () => {
    const scroller = scrollRef.current
    if (!scroller) return
    if (variant === 'empty') {
      setReadout(
        `0 thinking rows · ${THINKING_EMPTY_SOURCE_BLOCKS} empty/redacted blocks skipped`,
      )
      return
    }
    const base = scroller.getBoundingClientRect().top
    const groupHead = scroller.querySelector<HTMLElement>('.tool-group-head')
    const thoughtHead = scroller.querySelector<HTMLElement>('.thinking-head')
    const describe = (label: string, head: HTMLElement | null) => {
      if (!head) return `${label} —`
      const top = Math.round(head.getBoundingClientRect().top - base)
      const flags = [
        head.classList.contains('is-sticky') ? 'sticky' : '',
        head.classList.contains('is-stuck') ? 'stuck' : '',
      ]
        .filter(Boolean)
        .join(' ')
      return `${label} ${top}px${flags ? ` ${flags}` : ''}`
    }
    setReadout(
      `${describe('group', groupHead)} · ${describe(
        'thought',
        thoughtHead,
      )} · scroll ${Math.round(scroller.scrollTop)}`,
    )
  }

  const openHeaders = (open: boolean) => {
    const scroller = scrollRef.current
    if (!scroller) return
    const groupHeads = [
      ...scroller.querySelectorAll<HTMLButtonElement>('.tool-group-head'),
    ]
    const thoughtHeads = [
      ...scroller.querySelectorAll<HTMLButtonElement>('.thinking-head'),
    ]
    if (open) {
      for (const head of groupHeads) {
        if (head.getAttribute('aria-expanded') === 'false') head.click()
      }
      afterFrames(2, () => {
        for (const head of thoughtHeads) {
          if (head.getAttribute('aria-expanded') === 'false') head.click()
        }
        afterFrames(2, updateReadout)
      })
      return
    }
    for (const head of thoughtHeads) {
      if (head.getAttribute('aria-expanded') === 'true') head.click()
    }
    for (const head of groupHeads) {
      if (head.getAttribute('aria-expanded') === 'true') head.click()
    }
    afterFrames(2, updateReadout)
  }

  const scrollToStack = () => {
    const scroller = scrollRef.current
    if (!scroller) return
    const group = scroller.querySelector<HTMLElement>('.tool-group')
    if (!group) return
    const top =
      group.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top +
      scroller.scrollTop
    scroller.scrollTop = top + 110
    afterFrames(2, updateReadout)
  }

  const scrollToEnd = () => {
    const scroller = scrollRef.current
    if (!scroller) return
    scroller.scrollTop = scroller.scrollHeight
    afterFrames(2, updateReadout)
  }

  useEffect(() => {
    const scroller = scrollRef.current
    if (!scroller) {
      return
    }
    scroller.scrollTop = 0
    setReadout('idle')
    const disposers: Array<() => void> = []
    const later = (frames: number, callback: () => void) => {
      disposers.push(afterFrames(frames, callback))
    }
    if (variant === 'expanded') {
      later(3, () => openHeaders(true))
    } else if (
      variant === 'grouped' ||
      variant === 'mixed' ||
      variant === 'sticky' ||
      variant === 'release'
    ) {
      later(3, () => {
        openHeaders(true)
        later(3, () => {
          if (variant === 'release') scrollToEnd()
          else scrollToStack()
        })
      })
    } else if (variant === 'empty') {
      later(2, updateReadout)
    } else {
      later(2, updateReadout)
    }
    return () => {
      for (const dispose of disposers) dispose()
    }
    // The fixture variant and reset key intentionally restart the local state.
  }, [variant, resetKey])

  useEffect(
    () => () => {
      if (scrollFrameRef.current) cancelAnimationFrame(scrollFrameRef.current)
    },
    [],
  )

  const onScroll = () => {
    if (scrollFrameRef.current) return
    scrollFrameRef.current = requestAnimationFrame(() => {
      scrollFrameRef.current = 0
      updateReadout()
    })
  }

  return (
    <div className="sb-thinking-story">
      <div className="sb-thinking-bar">
        <span className="sb-cell-label">thinking · {variant}</span>
        <button type="button" className="btn btn-small" onClick={() => openHeaders(true)}>
          expand
        </button>
        <button type="button" className="btn btn-small" onClick={() => openHeaders(false)}>
          collapse
        </button>
        <button
          type="button"
          className="btn btn-small"
          disabled={!stackStage}
          onClick={scrollToStack}
        >
          scroll stack
        </button>
        <button
          type="button"
          className="btn btn-small"
          disabled={!stackStage}
          onClick={scrollToEnd}
        >
          scroll end
        </button>
        <button
          type="button"
          className="btn btn-small"
          onClick={() => setResetKey((key) => key + 1)}
        >
          reset
        </button>
        <span className="sb-readout" aria-live="polite">
          {readout}
        </span>
      </div>
      <main
        className={`transcript-scroll sb-thinking-scroll${
          stackStage ? ' is-stack-stage' : ''
        }`}
        ref={scrollRef}
        onScroll={onScroll}
      >
        <Transcript key={`${variant}:${resetKey}`} model={model} onFocus={() => {}} />
      </main>
      <p className="sb-note">
        {variant === 'empty'
          ? 'The real buildModel skipped three empty/redacted thinking blocks; only the visible answer remains. No header, marker row or reserved slot is left behind.'
          : variant === 'expanded' || variant === 'collapsed'
            ? `The long thought expands to its full content height and the transcript/page scrolls; the thought body has no inner scrollbar, no hint and no focusable scroll region. The short thought (${THINKING_SHORT_TEXT}) keeps the same exact content height with no hint.`
            : 'The group head owns the first sticky offset; the thinking header stacks directly below it while the transcript scrolls. The thought body itself stays full height and does not scroll. Scrolling to the end releases the stack when the group leaves the container. Failed/denied calls remain pinned in the collapsed head.'}
      </p>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'thinking-block',
    order: 320,
    level: 'composites',
    title: 'ThinkingBlock',
    blurb:
      'Assistant thoughts: standalone collapsed, expanded long and short bodies at full content height, grouped and mixed tool-group states, sticky stack order and empty/redacted filtering. No inner scroll or hint.',
    source: 'app/src/components/ThinkingBlock.tsx',
    variants: [
      { id: 'collapsed', label: 'collapsed' },
      { id: 'expanded', label: 'expanded · long/short' },      { id: 'grouped', label: 'grouped' },
      { id: 'mixed', label: 'mixed pills' },
      { id: 'sticky', label: 'sticky stack' },
      { id: 'release', label: 'release at end' },
      { id: 'empty', label: 'empty/redacted' },
    ],
    layout: 'pad',
    previewHeight: 330,
    canvasHeight: 640,
    notes: [
      'The header is a 24px disclosure. An expanded body grows to the full height of its text; the transcript or page scrolls, never the thought. There is no max-height, inner scrollbar, hint, clipped-state measurement or focusable body scroll region.',
      'A tool group starts collapsed. The group head owns the first sticky offset; when the group and thought are open, the thinking header stacks directly below it and releases when the group leaves the scrollport. The grouped/sticky variants keep a transcript scrollport for that test; standalone variants use natural height.',
      'The mixed group head counts only real tool calls and shows the thought count separately as a pill: “2 thoughts” for the first group and “1 thought” for the second, with failed and denied pills.',
      'The group mounts one row per entry (ToolRow or ThinkingBlock) and one body. Collapsed shows only pinned failed/denied rows under a pinned header; expanded shows every row in its original order. An expanded tool result stays open when the group is collapsed and re-opened; there is no second pinned container.',
      'The minimap draws each thought in an open group as a muted-rose `thinking` band in DOM order, with no status edge; a collapsed group contributes no thinking bands. The session-minimap thinking variant shows that map state.',
      'Grouped, mixed, sticky and release open the group and thoughts on entry so the sticky stack can be inspected; reset repeats the local state.',
      'The empty/redacted fixture goes through the real buildModel path: three empty or redacted thinking blocks produce no header, marker row or reserved slot. Only the visible answer remains.',
      'There is no streaming state: the thought body is complete text, with no spinner, caret or pulse. The header and body add no native title tooltips.',
      'The readout measures the first group/thought header relative to the scroller and shows sticky/stuck flags; expand, collapse, scroll stack, scroll end and reset are local.',
    ],
    behavior: [
      'Expand or collapse the thought headers; the long body grows in place and the page/transcript scrolls, with no inner scrollbar or hint.',
      'Use scroll stack in a grouped variant to pin the group head then the thinking header; scroll end releases the stack as the group leaves the container.',
      'Expand group 1 in mixed to inspect its pinned failures and the original order; collapse and re-open it to confirm an expanded tool result survives the round trip. The second group keeps its singular thought pill.',
      'The empty variant has no thinking row to expand; its readout names the skipped source blocks.',
    ],
    accessibility: [
      'Each thinking header is a native button with aria-expanded and aria-controls; the body is a labelled group but is not a focusable scroll region.',
      'The body has no hint to connect, because the long body is full height and never clips.',
      'No thinking state uses a native title attribute; the empty/redacted path renders no marker controls.',
      'The single tool-group body is labelled “Pinned failures” only while collapsed with pinned rows; the toggle keeps aria-expanded.',
    ],
    usedIn: [
      { label: 'Transcript', href: '#/views/transcript' },
      { label: 'SessionView', href: '#/views/session-view' },
    ],
    render: (context) => <ThinkingStory {...context} />,
  },
]
