import test from 'node:test'
import assert from 'node:assert/strict'
import { hotkeys, setup } from '../tests/ui-picker-keyboard.mjs'

const { ESCAPE_ORDER, HOTKEY_LAYERS } = hotkeys

/**
 * A real hotkey registry with no picker on it, and the shared keyboard: each
 * `board.down` is one real press, the early pass, then the late one unless stopped.
 */
const fresh = () => setup({ order: [] })
const escape = (board, extra) => board.down('Escape', 'Escape', extra)

function withEveryLayer(registry, log) {
  const remove = {}
  // Registered in an order that is neither the layer order nor its reverse.
  for (const layer of ['composer', 'popover', 'picker', 'modal', 'palette']) {
    remove[layer] = registry.register({ layer, onEscape: () => void log.push(layer) })
  }
  return remove
}

test('Escape order is popover, modal, palette, composer, picker', () => {
  assert.deepEqual([...ESCAPE_ORDER], ['popover', 'modal', 'palette', 'composer', 'picker'])
  const { registry, board } = fresh()
  const log = []
  const remove = withEveryLayer(registry, log)
  for (const layer of ESCAPE_ORDER) {
    const event = escape(board)
    assert.equal(event.defaultPrevented, true)
    assert.equal(event.stopped, true)
    remove[layer]()
  }
  assert.deepEqual(log, [...ESCAPE_ORDER], 'one layer per press')
  assert.equal(escape(board).defaultPrevented, false)
  assert.equal(registry.isEmpty(), true)
})

test('a layer that returns false passes Escape on', () => {
  const { registry, board } = fresh()
  const log = []
  registry.register({ layer: 'composer', onEscape: () => false })
  registry.register({ layer: 'picker', onEscape: () => void log.push('picker') })
  escape(board)
  assert.deepEqual(log, ['picker'])
})

test('holding Escape counts as one press', () => {
  const { registry, board } = fresh()
  const log = []
  const remove = withEveryLayer(registry, log)
  escape(board)
  remove.popover()
  const repeated = escape(board, { repeat: true })
  assert.deepEqual(log, ['popover'])
  assert.equal(repeated.stopped, true, 'element handlers do not get the repeat either')
})

test('Escape that somebody else took, or that ends a composition, is left alone', () => {
  const { registry, board } = fresh()
  const log = []
  withEveryLayer(registry, log)
  escape(board, { defaultPrevented: true })
  escape(board, { isComposing: true })
  escape(board, { keyCode: 229 })
  assert.deepEqual(log, [])
})

test('an element that takes Escape between the passes keeps it from the picker', () => {
  const { registry } = fresh()
  const log = []
  registry.register({ layer: 'picker', onEscape: () => void log.push('picker') })
  // The two passes by hand, with the element's handler between them.
  const event = { key: 'Escape', defaultPrevented: false, preventDefault: () => (event.defaultPrevented = true) }
  registry.early(event)
  event.preventDefault()
  registry.late(event)
  assert.deepEqual(log, [])
})

test('keys go from the top layer down and stop at the first that takes them', () => {
  const { registry, board } = fresh()
  const log = []
  for (const layer of [...HOTKEY_LAYERS].reverse()) {
    registry.register({
      layer,
      onKeyDown: () => {
        log.push(layer)
        return layer === 'picker'
      },
    })
  }
  const event = board.down('KeyK', 'k')
  assert.deepEqual(log, ['view', 'popover', 'modal', 'palette', 'composer', 'picker'])
  assert.equal(event.defaultPrevented, true)
})

test('inside a layer the handler registered last goes first', () => {
  const { registry, board } = fresh()
  const log = []
  registry.register({ layer: 'modal', onEscape: () => void log.push('settings') })
  registry.register({ layer: 'modal', onEscape: () => void log.push('consent') })
  escape(board)
  assert.deepEqual(log, ['consent'])
})

test('a blocking layer cuts off the layers below, not the ones above', () => {
  const { registry, board } = fresh()
  const log = []
  for (const layer of HOTKEY_LAYERS) {
    registry.register({ layer, onKeyDown: () => void log.push(layer) })
  }
  const unblock = registry.register({ layer: 'modal', blocking: true })
  board.down('KeyK', 'k')
  assert.deepEqual(log, ['view', 'popover', 'modal'])
  log.length = 0
  unblock()
  board.down('KeyK', 'k')
  assert.deepEqual(log, [...HOTKEY_LAYERS])
})

test('a blocking layer without an Escape handler still shields the layers below', () => {
  const { registry, board } = fresh()
  const log = []
  withEveryLayer(registry, log).popover()
  registry.register({ layer: 'popover', blocking: true })
  const event = escape(board)
  assert.deepEqual(log, [])
  assert.equal(event.defaultPrevented, false)
})

test('a running hold below hears that it got blocked; the layers above do not', () => {
  const { registry } = fresh()
  const log = []
  for (const layer of HOTKEY_LAYERS) {
    registry.register({ layer, onBlocked: () => void log.push(layer) })
  }
  registry.register({ layer: 'palette', blocking: true })
  assert.deepEqual(log, ['composer', 'picker', 'global'])
})

test('key-up and blur reach every handler, also while blocked', () => {
  const { registry, board } = fresh()
  const log = []
  registry.register({ layer: 'modal', blocking: true, onKeyUp: () => void log.push('modal up') })
  registry.register({
    layer: 'picker',
    onKeyUp: () => void log.push('picker up'),
    onBlur: () => void log.push('picker blur'),
  })
  board.up('ControlLeft')
  registry.blur()
  assert.deepEqual(log, ['modal up', 'picker up', 'picker blur'])
})

test('observers see every key-down first and cannot take it', () => {
  const { registry, board } = fresh()
  const log = []
  registry.register({ layer: 'modal', onEscape: () => void log.push('modal') })
  const stop = registry.observe({ onKeyDown: () => log.push('observer') })
  escape(board)
  stop()
  escape(board)
  assert.deepEqual(log, ['observer', 'modal', 'modal'])
})

test('a handler removed by an earlier one no longer runs', () => {
  const { registry, board } = fresh()
  const log = []
  const remove = registry.register({ layer: 'composer', onKeyDown: () => void log.push('composer') })
  registry.register({ layer: 'popover', onKeyDown: () => remove() })
  board.down('KeyK', 'k')
  assert.deepEqual(log, [])
})

test('view and global cannot ask for Escape', () => {
  const { registry } = fresh()
  for (const layer of ['view', 'global']) {
    assert.throws(() => registry.register({ layer, onEscape: () => {} }), /gets no Escape/)
  }
})
