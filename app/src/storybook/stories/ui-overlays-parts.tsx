import { createPortal } from 'react-dom'
import { useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Modal } from '../../components/ui/Modal'
import type { ModalProps } from '../../components/ui/Modal'
import { usePopover } from '../../ui/usePopover'
import { usePopoverHover } from '../../ui/usePopoverHover'
import { useRovingList } from '../../ui/useRovingList'

const SURFACE: CSSProperties = {
  boxSizing: 'border-box',
  overflowY: 'auto',
  padding: 8,
  border: '1px solid var(--pop-border)',
  borderRadius: 'var(--pop-radius)',
  background: 'var(--pop-bg)',
  boxShadow: 'var(--pop-shadow)',
}

const ROW: CSSProperties = { display: 'block', width: '100%', marginBottom: 4 }

/** End-aligned under its trigger without a gap, like the split button's menu. */
export function DemoMenu({
  name,
  onPick,
  onRemove,
}: {
  name: string
  onPick: (item: string) => void
  /** Adds a row that unmounts this menu while it is open. */
  onRemove?: () => void
}) {
  const popover = usePopover({ side: 'below', align: 'end', width: 220 })
  const { close, popoverProps } = popover
  const list = useRovingList({
    listRef: popover.popoverRef,
    itemSelector: '[role="menuitem"]:not(:disabled)',
    onTab: () => close('tab'),
  })
  const focus = () => list.item('first')
  const pick = (item: string) => {
    close('select')
    onPick(item)
  }
  return (
    <>
      <button
        {...popover.triggerProps}
        type="button"
        className="btn"
        data-demo={name}
        aria-haspopup="menu"
        onClick={() => popover.toggle('press', { focus })}
      >
        {name}
      </button>
      {popover.open
        ? createPortal(
            <div
              {...popoverProps}
              role="menu"
              aria-label={name}
              data-demo-panel={name}
              data-side={popover.side ?? undefined}
              style={{ ...popoverProps.style, ...SURFACE, zIndex: 'var(--z-menu)' }}
              onKeyDown={list.onKeyDown}
            >
              {['one', 'two', 'three'].map((item) => (
                <button
                  key={item}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className="btn"
                  style={ROW}
                  disabled={item === 'two'}
                  onClick={() => pick(item)}
                >
                  {item}
                  {item === 'two' ? ' (disabled)' : ''}
                </button>
              ))}
              {onRemove ? (
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className="btn"
                  style={ROW}
                  onClick={onRemove}
                >
                  remove this menu
                </button>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

/** Centred above its trigger, opened by hover or focus, like the context popover. */
export function DemoDetails({ name }: { name: string }) {
  const popover = usePopover({ side: 'above', align: 'center', gap: 8 })
  const { popoverProps } = popover
  const hover = usePopoverHover(popover)
  return (
    <>
      <button
        {...popover.triggerProps}
        {...hover.triggerHoverProps}
        type="button"
        className="btn"
        data-demo={name}
        aria-haspopup="dialog"
        onClick={() => popover.openPopover('press')}
      >
        {name}
      </button>
      {popover.open
        ? createPortal(
            <div
              {...popoverProps}
              {...hover.panelHoverProps}
              role="dialog"
              aria-label={name}
              data-demo-panel={name}
              data-opened-by={popover.openedBy ?? undefined}
              data-side={popover.side ?? undefined}
              style={{
                ...popoverProps.style,
                ...SURFACE,
                width: 200,
                zIndex: 'var(--z-popover)',
              }}
            >
              <p className="sb-note">Opened by {popover.openedBy}.</p>
              <button type="button" className="btn">
                action
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

/** A button that mounts a modal; `children` go inside it. */
export function DemoModal({
  name,
  layer,
  dismissOnScrim,
  children,
  onDismiss,
}: Pick<ModalProps, 'layer' | 'dismissOnScrim'> & {
  name: string
  children?: ReactNode
  onDismiss?: (reason: string) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className="btn"
        data-demo={name}
        onClick={() => setOpen(true)}
      >
        {name}
      </button>
      {open ? (
        <Modal
          layer={layer}
          dismissOnScrim={dismissOnScrim}
          label={name}
          onDismiss={(reason) => {
            setOpen(false)
            onDismiss?.(reason)
          }}
        >
          <div
            data-demo-panel={name}
            style={{ display: 'grid', gap: 10, padding: 16, width: 260 }}
          >
            <span className="sb-cell-label">{name}</span>
            <input className="settings-input" aria-label={`${name} field`} />
            {children}
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              close
            </button>
          </div>
        </Modal>
      ) : null}
    </>
  )
}
