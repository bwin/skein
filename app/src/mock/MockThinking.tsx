import { useEffect, useRef, useState } from 'react'
import { Transcript } from '../components/Transcript'
import {
  THINKING_EMPTY_SOURCE_BLOCKS,
  THINKING_MODEL_BY_VARIANT,
} from '../fixture-kit/specimens/thinking'

/** Local rAF helper so no timeout or long-lived watcher survives a view. */
function afterFrames(count: number, callback: () => void): () => void {
  let cancelled = false
  const frames: number[] = []
  const step = (remaining: number) => {
    if (cancelled) return
    if (remaining <= 0) {
      callback()
      return
    }
    frames.push(requestAnimationFrame(() => step(remaining - 1)))
  }
  step(count)
  return () => {
    cancelled = true
    for (const frame of frames) cancelAnimationFrame(frame)
  }
}

/**
 * Local-only thinking states over the real Transcript/ThinkingBlock. The
 * variant comes from the scenario view; every expand, collapse and scroll is a
 * local DOM/React action. Nothing is fetched, stored or posted.
 */
export function MockThinkingPlayground({ variant }: { variant: string }) {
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
    if (!scroller) return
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
    } else {
      later(2, updateReadout)
    }
    return () => {
      for (const dispose of disposers) dispose()
    }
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
    <div className="mock-playground" data-playground="thinking">
      <div className="mock-playground-bar">
        <div
          className="mock-playground-group"
          role="group"
          aria-label="Thinking state actions"
        >
          <span className="mock-playground-label">state</span>
          <button
            type="button"
            className="btn mock-playground-add"
            onClick={() => openHeaders(true)}
          >
            expand
          </button>
          <button
            type="button"
            className="btn mock-playground-add"
            onClick={() => openHeaders(false)}
          >
            collapse
          </button>
          <button
            type="button"
            className="btn mock-playground-add"
            disabled={!stackStage}
            onClick={scrollToStack}
          >
            stack
          </button>
          <button
            type="button"
            className="btn mock-playground-add"
            disabled={!stackStage}
            onClick={scrollToEnd}
          >
            end
          </button>
          <button
            type="button"
            className="btn mock-playground-add"
            onClick={() => setResetKey((key) => key + 1)}
          >
            reset
          </button>
        </div>
        <span className="mock-playground-count">{variant}</span>
        <span className="mock-playground-last" aria-live="polite">
          {readout}
        </span>
      </div>

      <main
        className={`transcript-scroll mock-thinking-scroll${
          stackStage ? ' is-stack-stage' : ''
        }`}
        ref={scrollRef}
        onScroll={onScroll}
        aria-label="Thinking states"
      >
        <Transcript
          key={`${variant}:${resetKey}`}
          model={model}
          onFocus={() => {}}
        />
      </main>

      <p className="mock-playground-note">
        {variant === 'empty'
          ? 'The real buildModel skipped three empty or redacted thinking blocks. No header, marker row or reserved slot is left behind; only the visible answer renders.'
          : 'The real Transcript, ToolGroup and ThinkingBlock render these local fixtures. Each group mounts one row per entry (ToolRow or ThinkingBlock) and one body: collapsed shows only pinned failed/denied rows, or the head band when nothing is pinned; expanded shows every row in order, including muted-rose thinking rows, and an expanded result survives the round trip. An expanded thought grows to its full content height and the transcript/page scrolls; there is no inner scrollbar, hint or focusable body region. Grouped, mixed, sticky and release auto-open on entry so the group head → thinking header stack can be inspected; use stack/end to move it, or collapse and expand to test the single body. The thinking header and body add no title attributes, streaming state, requests or storage.'}
      </p>
    </div>
  )
}
