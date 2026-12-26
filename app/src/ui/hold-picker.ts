import type { HotkeyHandlers } from '../hotkeys'

/**
 * The hold-modifier number picker without React: hold a modifier, type a
 * position or step with the arrows, release to open it. The session picker
 * (Ctrl) and the crew picker (Alt) are this one machine with other data.
 */
export type HoldModifier = 'Control' | 'Alt'

/** What the rails draw. The shape of their `hotkeys` prop. */
export interface PickerHold {
  active: boolean
  /** The digits typed so far; always the start of a real position, or empty. */
  prefix: string
  /** The 1-based position the release would open, or null. */
  exactIndex: number | null
}

export interface HoldPickerOptions {
  modifier: HoldModifier
  /** How many positions there are; they are numbered from 1. */
  count: number
  /** 0-based index of the selected item, or -1. The arrows step from here. */
  current: number
  /** An arrow stepped to this 0-based index, or the release committed it. */
  onSelect: (index: number) => void
}

const FLAG = { Control: 'ctrlKey', Alt: 'altKey' } as const
const OTHER = { Control: 'Alt', Alt: 'Control' } as const
const MODIFIERS: readonly HoldModifier[] = ['Control', 'Alt']

/** The typed digits as a position, or null. A leading zero is never one. */
export function toPosition(prefix: string, count: number): number | null {
  if (!/^[1-9][0-9]*$/.test(prefix)) return null
  const value = Number(prefix)
  return value <= count ? value : null
}

/**
 * The digit of a physical number key (decision 7), whatever the layout prints
 * on it. Shift+digit is not a digit. With NumLock off the numpad reports the
 * name of a navigation key instead of one character, and stays navigation.
 */
export function pickerDigit(
  event: Pick<KeyboardEvent, 'code' | 'key' | 'shiftKey'>,
): string | null {
  if (event.shiftKey) return null
  const match = /^(Digit|Numpad)([0-9])$/.exec(event.code)
  if (!match) return null
  return match[1] === 'Numpad' && event.key.length > 1 ? null : match[2]
}

/** AltGr types characters. Windows reports it as Ctrl plus the right Alt key. */
function isAltGraph(event: KeyboardEvent): boolean {
  return (
    event.key === 'AltGraph' ||
    event.getModifierState('AltGraph') ||
    (event.code === 'AltRight' && event.ctrlKey)
  )
}

function heldAlone(event: KeyboardEvent, modifier: HoldModifier): boolean {
  return (
    event[FLAG[modifier]] &&
    !event[FLAG[OTHER[modifier]]] &&
    !event.metaKey &&
    !isAltGraph(event)
  )
}

/**
 * Who may use the modifiers that are down. One instance serves every picker, so
 * the hand-off is one rule:
 *
 * - The modifier pressed last owns the keyboard. The one it took over from is
 *   `spent`: it drives nothing, and commits nothing, until it was released and
 *   pressed again.
 * - After Escape, or while Ctrl+Space dictates, a modifier is `locked`: spent,
 *   and a modifier pressed on top of it does not start a hold either.
 * - AltGr spends both.
 *
 * Every picker reports every event, in no particular order; an event counts once.
 */
export function createHoldKeys() {
  const down = new Map<HoldModifier, 'held' | 'spent' | 'locked'>()
  let counted: KeyboardEvent | null = null

  const press = (modifier: HoldModifier, event: KeyboardEvent) => {
    const other = OTHER[modifier]
    if (down.get(other) === 'locked') {
      down.set(modifier, 'spent')
      return
    }
    if (event[FLAG[other]]) down.set(other, 'spent')
    down.set(modifier, 'held')
  }

  return {
    keyDown(event: KeyboardEvent) {
      if (event === counted) return
      counted = event
      if (isAltGraph(event)) {
        for (const modifier of MODIFIERS) {
          if (down.get(modifier) !== 'locked') down.set(modifier, 'spent')
        }
        return
      }
      // A key-up can be missing: another program may have got it. The flags tell.
      for (const modifier of MODIFIERS) {
        if (!event[FLAG[modifier]]) down.delete(modifier)
      }
      if (event.key === 'Alt') {
        // A bare Alt moves the focus to the browser's menu on Windows, which
        // would blur the page and end the hold.
        event.preventDefault()
      }
      if (event.repeat) return
      if (event.key === 'Control' || event.key === 'Alt') press(event.key, event)
    },
    keyUp(event: KeyboardEvent) {
      if (event.key === 'Control') down.delete('Control')
      if (event.key === 'Alt' || event.key === 'AltGraph') down.delete('Alt')
    },
    /** Unknown counts as free: a press may have happened behind a modal. */
    mayDrive: (modifier: HoldModifier) => {
      const state = down.get(modifier)
      return state === undefined || state === 'held'
    },
    lock: (modifier: HoldModifier) => void down.set(modifier, 'locked'),
    reset: () => down.clear(),
  }
}

export type HoldKeys = ReturnType<typeof createHoldKeys>

export interface HoldPickerHost {
  keys: HoldKeys
  /** Read on every event, so a hold always sees the latest list. */
  options: () => HoldPickerOptions
  publish: (hold: { active: boolean; prefix: string }) => void
  /** Run on the next animation frame; returns the cancel function. */
  nextFrame: (run: () => void) => () => void
}

export interface HoldPickerMachine {
  handlers: Required<HotkeyHandlers>
  /** End the hold without opening anything. A digit or arrow starts it again. */
  cancel: () => void
  /** End the hold and stay off until the modifier was released. */
  suppress: () => void
}

export function createHoldPicker(host: HoldPickerHost): HoldPickerMachine {
  const { keys } = host
  let active = false
  let prefix = ''
  let cancelFrame: (() => void) | null = null

  const publish = () => {
    cancelFrame?.()
    cancelFrame = null
    host.publish({ active, prefix })
  }

  // A hold is drawn with the next frame. AltGr and a quick change from Ctrl to
  // Alt end it before that, so the picker and its peeking rail do not flash.
  const start = () => {
    if (active) return
    active = true
    prefix = ''
    cancelFrame = host.nextFrame(publish)
  }

  const type = (next: string) => {
    active = true
    prefix = next
    publish()
  }

  const drop = () => {
    if (!active) return
    active = false
    prefix = ''
    publish()
  }

  const step = (delta: 1 | -1) => {
    const { count, current, onSelect } = host.options()
    type('')
    if (count === 0) return
    if (current < 0) onSelect(delta > 0 ? 0 : count - 1)
    else onSelect((current + delta + count) % count)
  }

  const onKeyDown = (event: KeyboardEvent): boolean => {
    const { modifier, count } = host.options()
    keys.keyDown(event)
    if (!keys.mayDrive(modifier)) {
      drop()
      return false
    }
    if (event.key === modifier) {
      // Never taken: the other picker has to hear it too.
      if (!event.repeat) start()
      return false
    }
    if (!heldAlone(event, modifier)) return false
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      step(event.key === 'ArrowDown' ? 1 : -1)
      return true
    }
    const digit = pickerDigit(event)
    if (digit !== null) {
      const next = prefix + digit
      if (!event.repeat) type(toPosition(next, count) === null ? '' : next)
      return true
    }
    if (prefix) type('')
    return false
  }

  const onKeyUp = (event: KeyboardEvent) => {
    const { modifier, count, onSelect } = host.options()
    keys.keyUp(event)
    if (event.key !== modifier || !active) return
    const position = toPosition(prefix, count)
    drop()
    if (position !== null) onSelect(position - 1)
  }

  const suppress = () => {
    keys.lock(host.options().modifier)
    drop()
  }

  return {
    handlers: {
      onKeyDown,
      onKeyUp,
      onEscape: () => {
        if (!active) return false
        suppress()
        return true
      },
      onBlur: () => {
        keys.reset()
        drop()
      },
      onBlocked: drop,
    },
    cancel: drop,
    suppress,
  }
}
