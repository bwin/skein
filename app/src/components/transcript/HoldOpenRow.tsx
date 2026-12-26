import { Component, type ReactNode, type RefObject } from 'react'
import { holdRow, openRowAtReader, type HeldRow } from '../../collapse-anchor'

interface HoldOpenRowProps {
  frameRef: RefObject<HTMLElement>
  /** When this changes, the opened row the reader is at keeps its place. */
  grouped: boolean
  children: ReactNode
}

/**
 * Keeps an opened row where it is on the screen while a group head appears above
 * it. A class, because only `getSnapshotBeforeUpdate` sees the DOM as it was
 * before the commit.
 */
export class HoldOpenRow extends Component<HoldOpenRowProps> {
  getSnapshotBeforeUpdate(previous: HoldOpenRowProps): HeldRow | null {
    if (previous.grouped === this.props.grouped) return null
    return openRowAtReader(this.props.frameRef.current)
  }

  componentDidUpdate(
    _props: HoldOpenRowProps,
    _state: unknown,
    held: HeldRow | null,
  ): void {
    if (held) holdRow(held)
  }

  render(): ReactNode {
    return this.props.children
  }
}
