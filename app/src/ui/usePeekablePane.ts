import { useState } from 'react'

/** A stored open/closed preference: what `useStoredFlag` returns. */
export type StoredFlag = readonly [open: boolean, setOpen: (next: boolean) => void]

export interface PeekablePaneOptions {
  /** While true, a closed pane is shown for the moment: `hold.active` of its picker. */
  peek: boolean
  /**
   * Start closed whatever the preference says, until the user opens the pane.
   * Read on mount only. The preference is not written.
   */
  startClosed?: boolean
}

export interface PeekablePane {
  /** Open by choice: a normal column. */
  open: boolean
  /** Shown only for the peek: an overlay. Never true together with `open`. */
  peeking: boolean
  /** `open || peeking`: whether to mount the pane. */
  visible: boolean
  /** Choose and store. Also ends a running peek, so closing really closes. */
  setOpen: (next: boolean) => void
  /** Open becomes closed; closed or peeking becomes open (a peek is pinned). */
  toggle: () => void
}

/**
 * A side pane with a stored preference and a transient peek. The peek is derived
 * from `peek` and never reaches the setter, so it cannot be stored or outlive
 * the hold that asked for it.
 */
export function usePeekablePane(
  [stored, setStored]: StoredFlag,
  { peek, startClosed = false }: PeekablePaneOptions,
): PeekablePane {
  const [keptClosed, setKeptClosed] = useState(startClosed)
  // The user closed the pane during this peek. The next peek starts afresh.
  const [dismissed, setDismissed] = useState(false)
  if (dismissed && !peek) setDismissed(false)

  const open = stored && !keptClosed
  const peeking = peek && !open && !dismissed

  const setOpen = (next: boolean) => {
    setKeptClosed(false)
    setDismissed(peek)
    setStored(next)
  }

  return {
    open,
    peeking,
    visible: open || peeking,
    setOpen,
    toggle: () => setOpen(!open),
  }
}
