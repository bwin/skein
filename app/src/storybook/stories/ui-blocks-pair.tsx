import { useState, type ReactNode } from 'react'

/**
 * Helpers for the ui-blocks stories: every case is a pair, today's markup next
 * to the primitive, in two identical specimen boxes. The pixel test crops
 * `[data-specimen]` of each side and compares the bytes.
 */
const PAIR_CSS = `
.ubs-pair { margin: 0 0 18px; }
.ubs-pair-title { height: 16px; margin: 0; line-height: 16px; }
.ubs-pair-tools { height: 30px; margin: 0; overflow: hidden; }
.ubs-row { display: flex; flex-direction: column; }
.ubs-side { margin: 0; overflow: visible; }
.ubs-side figcaption { height: 20px; margin: 0; overflow: hidden; line-height: 20px; white-space: nowrap; }
.ubs-spec { box-sizing: border-box; padding: 8px; }
.ubs-spec.is-bare { padding: 0; }
.ubs-icon svg { width: 16px; height: 16px; }
.ubs-scroll { height: 180px; overflow-y: auto; border: 1px solid var(--line); }
`

export function PairStyles() {
  return <style>{PAIR_CSS}</style>
}

/** One state shared by both sides of a pair, set from a button outside them. */
export function usePairOpen(initial = false) {
  const [open, setOpen] = useState(initial)
  const toggle = (
    <button
      type="button"
      className="btn"
      data-pair-toggle
      aria-pressed={open}
      onClick={() => setOpen((value) => !value)}
    >
      {open ? 'close both' : 'open both'}
    </button>
  )
  return { open, toggle }
}

interface PairProps {
  name: string
  /** What today's side is: a production component, or a copied specimen. */
  todayLabel?: string
  /** Omitted once the production site uses the primitive: only that side shows. */
  today?: ReactNode
  children: ReactNode
  width?: number | string
  /** No padding in the specimen box. */
  bare?: boolean
  tools?: ReactNode
  note?: ReactNode
  /** Whole pixels reserved under the caption, so every box starts on a pixel. */
  space?: number
}

export function Pair({
  name,
  todayLabel,
  today,
  children,
  width = 300,
  bare = false,
  tools,
  note,
  space = 70,
}: PairProps) {
  const box = `ubs-spec${bare ? ' is-bare' : ''}`
  return (
    <section className="ubs-pair" data-pair={name}>
      <div className="sb-cell-label ubs-pair-title">{name}</div>
      {tools ? <div className="ubs-pair-tools">{tools}</div> : null}
      <div className="ubs-row">
        {today !== undefined ? (
        <figure className="ubs-side" data-side="today" style={{ height: 20 + space }}>
          <figcaption className="sb-note">today · {todayLabel}</figcaption>
          <div className={box} data-specimen style={{ width }}>
            {today}
          </div>
        </figure>
        ) : null}
        <figure className="ubs-side" data-side="primitive" style={{ height: 20 + space }}>
          <figcaption className="sb-note">primitive</figcaption>
          <div className={box} data-specimen style={{ width }}>
            {children}
          </div>
        </figure>
      </div>
      {note ? <p className="sb-note">{note}</p> : null}
    </section>
  )
}

export const COMPARISON = 'comparison specimen (copied markup)'
