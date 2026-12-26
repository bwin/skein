import { loadTs } from './helpers/load-ts.mjs'

// Test helper: the hold-picker machine on a real hotkey registry, driven by a
// keyboard that tracks which modifiers are down.

export const [picker, hotkeys] = await loadTs([
  new URL('../src/ui/hold-picker.ts', import.meta.url),
  new URL('../src/hotkeys.ts', import.meta.url),
])
const { createHoldKeys, createHoldPicker } = picker

/** What `event.key` is for the physical keys used here, per layout. */
export const FRENCH = { Digit0: 'à', Digit1: '&', Digit2: 'é', Digit9: 'ç' }
export const NUMLOCK_OFF = { Numpad0: 'Insert', Numpad1: 'End', Numpad2: 'ArrowDown', Numpad5: 'Clear', Numpad8: 'ArrowUp' }

/**
 * Both pickers on one real hotkey registry, and a keyboard that tracks which
 * modifiers are down. `order` is the order in which the pickers register.
 */
export function setup({ count = 30, order = ['Control', 'Alt'], current = 0 } = {}) {
  const registry = hotkeys.createHotkeyRegistry()
  const keys = createHoldKeys()
  const frames = new Set()
  const view = {}
  const machines = {}
  const opened = []
  for (const modifier of order) {
    const state = { hold: { active: false, prefix: '' }, published: [], current, count }
    view[modifier] = state
    machines[modifier] = createHoldPicker({
      keys,
      options: () => ({
        modifier,
        count: state.count,
        current: state.current,
        onSelect: (index) => {
          state.current = index
          opened.push(`${modifier} ${index + 1}`)
        },
      }),
      publish: (hold) => {
        state.hold = hold
        state.published.push(hold)
      },
      nextFrame: (run) => {
        frames.add(run)
        return () => frames.delete(run)
      },
    })
    registry.register({ layer: 'picker', ...machines[modifier].handlers })
  }

  const held = new Set()
  const flags = () => ({
    ctrlKey: held.has('Control') || held.has('AltGraph'),
    altKey: held.has('Alt') || held.has('AltGraph'),
    shiftKey: held.has('Shift'),
    metaKey: held.has('Meta'),
  })
  const make = (code, key, extra) => {
    const event = {
      code,
      key,
      repeat: false,
      isComposing: false,
      keyCode: 0,
      defaultPrevented: false,
      stopped: false,
      preventDefault: () => (event.defaultPrevented = true),
      stopImmediatePropagation: () => (event.stopped = true),
      getModifierState: (name) => name === 'AltGraph' && held.has('AltGraph'),
      ...flags(),
      ...extra,
    }
    return event
  }
  const names = { ControlLeft: 'Control', AltLeft: 'Alt', AltRight: 'Alt', ShiftLeft: 'Shift' }
  const board = {
    down(code, key = names[code] ?? code.replace(/^(Digit|Numpad|Key)/, ''), extra = {}) {
      if (names[code] || key === 'AltGraph') held.add(key)
      const event = make(code, key, extra)
      registry.early(event)
      if (!event.stopped) registry.late(event)
      return event
    },
    up(code, key = names[code] ?? code, extra = {}) {
      held.delete(key)
      registry.keyUp(make(code, key, extra))
    },
    digits(text) {
      for (const digit of text) board.down(`Digit${digit}`)
    },
    blur() {
      held.clear()
      registry.blur()
    },
    frame() {
      for (const run of [...frames]) {
        frames.delete(run)
        run()
      }
    },
  }
  return { board, registry, machines, view, opened }
}

export const KEY = { Control: 'ControlLeft', Alt: 'AltLeft' }
export const IDLE = { active: false, prefix: '' }
