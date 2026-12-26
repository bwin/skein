import { useEffect, useState } from 'react'
import { installStickyBlockHeaders } from '../../sticky-block-headers'
import { useStickToBottom } from '../../ui/useStickToBottom'
import { CLOSED, FollowRows, type Rows } from './ui-picker-follow-rows'

interface Content {
  key: string
  lines: number
  /** Height of one block that changes without adding or removing a child. */
  block: number
  rows: Rows
}

const FIRST: Content = { key: 'a', lines: 40, block: 60, rows: CLOSED }

/** One scroller of the real hook, with the changes a transcript goes through. */
export function FollowStory() {
  const [content, setContent] = useState(FIRST)
  const [hidden, setHidden] = useState(false)
  const [mounted, setMounted] = useState(true)
  const follow = useStickToBottom(content.key)
  const { scrollerRef } = follow
  // As in the transcript: the head of an open block stays in reach.
  useEffect(() => {
    if (mounted && scrollerRef.current) return installStickyBlockHeaders(scrollerRef.current)
  }, [mounted, scrollerRef])
  const change = (patch: Partial<Content>) =>
    setContent((value) => ({ ...value, ...patch }))
  const { rows } = content
  const rowAction = (name: string, patch: Partial<Rows>): [string, () => void] => [
    name,
    () => change({ rows: { ...rows, ...patch } }),
  ]

  const actions: [string, () => void][] = [
    ['add lines', () => change({ lines: content.lines + 10 })],
    ['remove lines', () => change({ lines: Math.max(1, content.lines - 10) })],
    ['grow block', () => change({ block: content.block + 300 })],
    ['shrink block', () => change({ block: 60 })],
    [
      'switch content',
      () => setContent({ ...FIRST, key: content.key === 'a' ? 'b' : 'a', lines: 60 }),
    ],
    rowAction('add message', { messages: rows.messages + 1 }),
    rowAction('load message image', { messageImage: true }),
    rowAction('finish tool', { toolDone: true }),
    rowAction('load previews', { previews: true }),
    rowAction('add reply', { replies: rows.replies + 1 }),
    rowAction(rows.tall ? 'short bodies' : 'tall bodies', { tall: !rows.tall }),
    [hidden ? 'show' : 'hide', () => setHidden(!hidden)],
    [mounted ? 'unmount' : 'mount', () => setMounted(!mounted)],
  ]

  return (
    <div className="sb-panel">
      <div className="sb-inline-tools">
        {actions.map(([name, run]) => (
          <button key={name} type="button" className="btn" data-demo={name} onClick={run}>
            {name}
          </button>
        ))}
      </div>
      <div hidden={hidden} style={{ border: '1px solid var(--line)' }}>
        {mounted ? (
          <div
            ref={follow.ref}
            className="transcript-scroll"
            style={{ height: 360 }}
            data-demo="scroller"
            tabIndex={0}
            role="region"
            aria-label={`content ${content.key}`}
          >
            <div data-demo="lines">
              {Array.from({ length: content.lines }, (_, index) => (
                <div key={index} className="sb-note" style={{ padding: '2px 10px' }}>
                  {content.key} · line {index + 1}
                </div>
              ))}
              <FollowRows rows={rows} />
            </div>
            <div
              data-demo="block"
              className="sb-note"
              style={{
                boxSizing: 'border-box',
                height: content.block,
                padding: 10,
                background: 'var(--panel)',
              }}
            >
              the last block, {content.block}px
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
