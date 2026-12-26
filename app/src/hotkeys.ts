import { useLayoutEffect, useRef } from 'react'

/**
 * The one registry for window-level key handlers.
 *
 * Every handler belongs to a layer. A key is offered to the layers from top to
 * bottom, and within a layer to the handler registered last. The first handler
 * that takes it ends the event for everybody, including element handlers.
 *
 * `view` to `composer` run before the focused element sees the key; `picker`
 * and `global` run after it, when nothing else wanted it.
 */
export const HOTKEY_LAYERS = [
  /** Shell chords that work over everything (reload, toggle a rail). No Escape. */
  'view',
  /** An open menu or popover. It is always the topmost overlay. */
  'popover',
  /** Settings, MCP consent. */
  'modal',
  'palette',
  'composer',
  /** The hold-modifier pickers. */
  'picker',
  /** Shell shortcuts that yield to everything (`/`, open Settings). No Escape. */
  'global',
] as const

export type HotkeyLayer = (typeof HOTKEY_LAYERS)[number]

/**
 * Who gets Escape (decision 8: modal, palette, composer, picker). A popover
 * comes first: opening a modal closes any popover, so an open popover is either
 * inside the modal or there is no modal. One press is taken by exactly one layer.
 */
export const ESCAPE_ORDER = [
  'popover',
  'modal',
  'palette',
  'composer',
  'picker',
] as const satisfies readonly HotkeyLayer[]

const LATE_LAYERS: readonly HotkeyLayer[] = ['picker', 'global']
const EARLY_LAYERS = HOTKEY_LAYERS.filter((layer) => !LATE_LAYERS.includes(layer))

export interface HotkeyHandlers {
  /** Every key but Escape. Return true to take the key. */
  onKeyDown?: (event: KeyboardEvent) => boolean | void
  /** Escape. Running it takes the key, unless it returns false. */
  onEscape?: (event: KeyboardEvent) => boolean | void
  /** Every key-up reaches every handler, so a held modifier is never missed. */
  onKeyUp?: (event: KeyboardEvent) => void
  /** The window lost focus; key-ups may be missing from here on. */
  onBlur?: () => void
  /** A layer above started blocking, e.g. a modal opened: drop a running hold. */
  onBlocked?: () => void
}

export interface HotkeyBinding extends HotkeyHandlers {
  layer: HotkeyLayer
  /** While registered, no layer below gets key-downs or Escape. For modals. */
  blocking?: boolean
}

/** Sees every key-down first and cannot take it. For dismissing hints. */
export interface KeyObserver {
  onKeyDown?: (event: KeyboardEvent) => void
  onBlur?: () => void
}

const rank = (layer: HotkeyLayer) => HOTKEY_LAYERS.indexOf(layer)

/** The dispatch rules without any DOM listener. The app uses one, below. */
export function createHotkeyRegistry() {
  const bindings: HotkeyBinding[] = []
  const observers = new Set<KeyObserver>()
  // Holding Escape repeats the key. The repeats belong to the same press.
  let escapeTaken = false

  const isBlocked = (layer: HotkeyLayer) =>
    bindings.some((entry) => entry.blocking && rank(entry.layer) < rank(layer))

  /** Highest layer first; inside a layer the latest first. */
  const inOrder = (layers: readonly HotkeyLayer[]) =>
    layers.flatMap((layer) =>
      bindings.filter((entry) => entry.layer === layer).reverse(),
    )

  const take = (event: KeyboardEvent) => {
    event.preventDefault()
    event.stopImmediatePropagation()
  }

  const offer = (event: KeyboardEvent, layers: readonly HotkeyLayer[]) => {
    const escape = event.key === 'Escape'
    for (const entry of inOrder(layers)) {
      // An earlier handler may have closed this one or opened a modal.
      if (!bindings.includes(entry) || isBlocked(entry.layer)) continue
      const taken = escape
        ? entry.onEscape !== undefined && entry.onEscape(event) !== false
        : entry.onKeyDown?.(event) === true
      if (!taken) continue
      if (escape) escapeTaken = true
      take(event)
      return
    }
  }

  const escapeLayers = (layers: readonly HotkeyLayer[]) =>
    ESCAPE_ORDER.filter((layer) => layers.includes(layer))

  const onEscapeKey = (
    event: KeyboardEvent,
    layers: readonly HotkeyLayer[],
    first: boolean,
  ) => {
    // Escape ends a composition; that is not a request to close anything.
    if (event.isComposing || event.keyCode === 229) return
    if (event.repeat) {
      if (escapeTaken) take(event)
      return
    }
    if (first) escapeTaken = false
    if (event.defaultPrevented) {
      escapeTaken = true
      return
    }
    offer(event, escapeLayers(layers))
  }

  return {
    register(binding: HotkeyBinding): () => void {
      if (binding.onEscape && !escapeLayers([binding.layer]).length) {
        throw new Error(`The hotkey layer "${binding.layer}" gets no Escape`)
      }
      bindings.push(binding)
      if (binding.blocking) {
        for (const entry of [...bindings]) {
          if (rank(entry.layer) > rank(binding.layer)) entry.onBlocked?.()
        }
      }
      return () => {
        const index = bindings.indexOf(binding)
        if (index >= 0) bindings.splice(index, 1)
      }
    },
    observe(observer: KeyObserver): () => void {
      observers.add(observer)
      return () => {
        observers.delete(observer)
      }
    },
    isEmpty: () => bindings.length === 0 && observers.size === 0,
    /** Before the focused element. */
    early(event: KeyboardEvent) {
      for (const observer of [...observers]) observer.onKeyDown?.(event)
      if (event.key === 'Escape') onEscapeKey(event, EARLY_LAYERS, true)
      else offer(event, EARLY_LAYERS)
    },
    /** After the focused element. */
    late(event: KeyboardEvent) {
      if (event.key === 'Escape') onEscapeKey(event, LATE_LAYERS, false)
      else offer(event, LATE_LAYERS)
    },
    keyUp(event: KeyboardEvent) {
      for (const entry of inOrder(HOTKEY_LAYERS)) entry.onKeyUp?.(event)
    },
    blur() {
      for (const observer of [...observers]) observer.onBlur?.()
      for (const entry of inOrder(HOTKEY_LAYERS)) entry.onBlur?.()
    },
  }
}

const registry = createHotkeyRegistry()
let listening = false

// The early pass listens on the document in the capture phase; the late pass
// listens on the window after the focused element.
function listen() {
  if (listening) return
  listening = true
  document.addEventListener('keydown', registry.early, true)
  window.addEventListener('keydown', registry.late)
  document.addEventListener('keyup', registry.keyUp, true)
  window.addEventListener('blur', registry.blur)
}

function unlistenIfEmpty() {
  if (!listening || !registry.isEmpty()) return
  listening = false
  document.removeEventListener('keydown', registry.early, true)
  window.removeEventListener('keydown', registry.late)
  document.removeEventListener('keyup', registry.keyUp, true)
  window.removeEventListener('blur', registry.blur)
}

/** Register outside React, or in an effect that owns more than the keys. */
export function registerHotkeys(binding: HotkeyBinding): () => void {
  const remove = registry.register(binding)
  listen()
  return () => {
    remove()
    unlistenIfEmpty()
  }
}

export function observeKeys(observer: KeyObserver): () => void {
  const remove = registry.observe(observer)
  listen()
  return () => {
    remove()
    unlistenIfEmpty()
  }
}

/** The latest handlers always run; they do not have to be memoised. */
export function useHotkeys(
  layer: HotkeyLayer,
  handlers: HotkeyHandlers,
  { enabled = true, blocking = false } = {},
): void {
  const latest = useRef(handlers)
  useLayoutEffect(() => {
    latest.current = handlers
  })
  const takesEscape = handlers.onEscape !== undefined
  useLayoutEffect(() => {
    if (!enabled) return
    return registerHotkeys({
      layer,
      blocking,
      onKeyDown: (event) => latest.current.onKeyDown?.(event),
      onEscape: takesEscape
        ? (event) => latest.current.onEscape?.(event)
        : undefined,
      onKeyUp: (event) => latest.current.onKeyUp?.(event),
      onBlur: () => latest.current.onBlur?.(),
      onBlocked: () => latest.current.onBlocked?.(),
    })
  }, [layer, enabled, blocking, takesEscape])
}
