import { Fragment, useRef } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { usePopover } from '../ui/usePopover'
import { useRovingList } from '../ui/useRovingList'
import { Tooltip } from './Tooltip'
import { Chevron } from './ui/Chevron'

/** Panel width in px: the family-10 panel. */
const MENU_WIDTH = 300
const ITEM_SELECTOR = '[role="menuitem"]:not(:disabled)'

export interface SplitButtonItem {
  label: string
  description?: string
  /** Shortcut or count shown on the trailing edge of the row. */
  hint?: string
  danger?: boolean
  disabled?: boolean
  icon?: ReactNode
  onSelect: () => void
}

export interface SplitButtonProps {
  /** Accessible name for the main action. */
  label: string
  /** Supplementary tooltip for the main action. */
  hint?: string
  icon?: ReactNode
  /** Optional visible main label; omit for an icon-only main. */
  children?: ReactNode
  items: SplitButtonItem[]
  /** Disables only the main action; the menu stays reachable. */
  mainDisabled?: boolean
  className?: string
  menuLabel?: string
  onClick: () => void
}

/**
 * Family-10 split button: one primary fill across the main action and the
 * chevron, with an attached menu overlay. The menu is portalled and fixed so
 * no ancestor overflow can clip it; it flips above the trigger when the
 * viewport has no room below and clamps to an 8px margin on both axes.
 */
export function SplitButton({
  label,
  hint,
  icon,
  children,
  items,
  mainDisabled = false,
  className = '',
  menuLabel,
  onClick,
}: SplitButtonProps) {
  const mainRef = useRef<HTMLButtonElement | null>(null)
  const popover = usePopover({
    side: 'below',
    align: 'end',
    width: MENU_WIDTH,
    // The main action is part of the control: pressing it is not an outside press.
    boundaryRef: mainRef,
    initialFocus: (root) =>
      root.querySelector<HTMLElement>(ITEM_SELECTOR) ?? root,
  })
  const { open, close, popoverProps } = popover
  const list = useRovingList({
    listRef: popover.popoverRef,
    itemSelector: ITEM_SELECTOR,
    onTab: () => close('tab'),
  })

  const toggleMenu = () => {
    if (items.length === 0) return
    popover.toggle('press')
  }

  const onChevronKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (items.length === 0) return
    if (
      event.key !== 'Enter' &&
      event.key !== ' ' &&
      event.key !== 'ArrowDown'
    ) {
      return
    }
    event.preventDefault()
    // Already open: the key only moves focus into the menu.
    popover.openPopover('key')
  }

  const selectItem = (item: SplitButtonItem) => {
    if (item.disabled) return
    close('select')
    item.onSelect()
  }

  const iconOnly = children === undefined || children === null
  const wrapperClass = [
    'split-button',
    mainDisabled ? 'is-main-disabled' : '',
    open ? 'is-open' : '',
    popover.side ? `is-menu-${popover.side === 'above' ? 'above' : 'below'}` : '',
    iconOnly ? 'split-button--icon-only' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={wrapperClass} role="group" aria-label={label}>
      <Tooltip content={hint ?? label}>
        <button
          ref={mainRef}
          type="button"
          className="split-button-main"
          aria-label={label}
          aria-disabled={mainDisabled || undefined}
          onClick={() => {
            if (mainDisabled) return
            if (open) close('select', { keepFocus: true })
            onClick()
          }}
        >
          {icon ? (
            <span className="split-button-icon" aria-hidden="true">
              {icon}
            </span>
          ) : null}
          {children !== undefined && children !== null ? (
            <span className="split-button-label">{children}</span>
          ) : null}
        </button>
      </Tooltip>

      {items.length > 0 ? (
        <Tooltip content={menuLabel ?? `${label} options`}>
          <button
            {...popover.triggerProps}
            type="button"
            className="split-button-chev"
            aria-haspopup="menu"
            aria-label={menuLabel ?? `${label} options`}
            onClick={toggleMenu}
            onKeyDown={onChevronKeyDown}
          >
            <Chevron variant="split" open={open} />
          </button>
        </Tooltip>
      ) : null}

      {open
        ? createPortal(
            <div
              {...popoverProps}
              role="menu"
              aria-label={menuLabel ?? `${label} options`}
              className={`split-button-menu ${
                popover.side === 'above' ? 'is-above' : 'is-below'
              }`}
              onKeyDown={list.onKeyDown}
            >
              {items.map((item, index) => {
                const previous = index > 0 ? items[index - 1] : null
                const showSeparator =
                  item.danger === true && previous !== null && previous.danger !== true
                const itemButton = (
                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    className={`split-button-item${
                      item.danger ? ' is-danger' : ''
                    }`}
                    disabled={item.disabled}
                    onClick={() => selectItem(item)}
                  >
                    <span className="split-button-item-icon" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span className="split-button-item-body">
                      <span className="split-button-item-label">{item.label}</span>
                      {item.description ? (
                        <span className="split-button-item-desc">
                          {item.description}
                        </span>
                      ) : null}
                    </span>
                    {item.hint ? (
                      <kbd className="split-button-item-hint">{item.hint}</kbd>
                    ) : null}
                  </button>
                )
                return (
                  <Fragment key={`${index}-${item.label}`}>
                    {showSeparator ? (
                      <div
                        className="split-button-sep"
                        role="separator"
                        aria-hidden="true"
                      />
                    ) : null}
                    {item.disabled ? (
                      itemButton
                    ) : (
                      <Tooltip content={item.description ?? item.label}>
                        {itemButton}
                      </Tooltip>
                    )}
                  </Fragment>
                )
              })}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

export default SplitButton
