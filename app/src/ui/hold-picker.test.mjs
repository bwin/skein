import test from 'node:test'
import assert from 'node:assert/strict'
import { FRENCH, IDLE, KEY, NUMLOCK_OFF, picker, setup } from '../../tests/ui-picker-keyboard.mjs'

const { pickerDigit, toPosition } = picker

test('toPosition: digits without a leading zero up to the count are that position, all else none', () => {
  // [typed prefix, number of rows, position it names]
  const rows = [
    ['', 10, null],
    ['0', 10, null],
    ['01', 10, null],
    ['00', 100, null],
    ['1', 0, null],
    ['1', 1, 1],
    ['9', 9, 9],
    ['10', 9, null],
    ['10', 10, 10],
    ['11', 10, null],
    ['20', 99, 20],
    ['99', 99, 99],
    ['100', 99, null],
    ['100', 100, 100],
    ['101', 100, null],
    ['130', 130, 130],
    ['131', 130, null],
    ['1a', 10, null],
    ['-1', 10, null],
    ['1.0', 10, null],
    [' 1', 10, null],
  ]
  for (const [prefix, count, position] of rows) {
    assert.equal(toPosition(prefix, count), position, `"${prefix}" of ${count}`)
  }
})

test('digits are physical keys; Shift and a numpad without NumLock are not', () => {
  const digit = (code, key, shiftKey = false) => pickerDigit({ code, key, shiftKey })
  for (let value = 0; value <= 9; value += 1) {
    assert.equal(digit(`Digit${value}`, String(value)), String(value))
    assert.equal(digit(`Numpad${value}`, String(value)), String(value))
  }
  for (const [code, key] of Object.entries(FRENCH)) assert.equal(digit(code, key), code.at(-1))
  for (const [code, key] of Object.entries(NUMLOCK_OFF)) assert.equal(digit(code, key), null)
  assert.equal(digit('Digit2', '™'), '2', 'Option on macOS')
  assert.equal(digit('Digit1', '!', true), null)
  assert.equal(digit('Digit1', '1', true), null, 'Shift on a French layout')
  assert.equal(digit('Numpad1', '1', true), null)
  assert.equal(digit('F1', 'F1'), null)
  assert.equal(digit('NumpadAdd', '+'), null)
})

for (const modifier of ['Control', 'Alt']) {
  const other = modifier === 'Control' ? 'Alt' : 'Control'
  const flag = { ctrlKey: modifier === 'Control', altKey: modifier === 'Alt' }

  test(`${modifier}: type a position that contains 0, release to open it`, () => {
    for (const position of ['10', '20', '7', '30']) {
      const { board, view, opened } = setup()
      board.down(KEY[modifier])
      for (const digit of position) {
        assert.equal(board.down(`Digit${digit}`).defaultPrevented, true)
      }
      assert.deepEqual(view[modifier].hold, { active: true, prefix: position })
      assert.deepEqual(opened, [])
      board.up(KEY[modifier])
      assert.deepEqual(opened, [`${modifier} ${position}`])
      assert.deepEqual(view[modifier].hold, IDLE)
      assert.deepEqual(view[other].published, [])
    }
  })

  test(`${modifier}: number row, numpad and a French layout mix`, () => {
    const { board, opened } = setup()
    board.down(KEY[modifier])
    board.down('Numpad1')
    board.down('Digit0', FRENCH.Digit0)
    board.up(KEY[modifier])
    assert.deepEqual(opened, [`${modifier} 10`])
  })

  test(`${modifier}: a digit that leads nowhere empties the number; so does any other key`, () => {
    const { board, view, opened } = setup({ count: 12 })
    const prefix = () => view[modifier].hold.prefix
    board.down(KEY[modifier])
    board.digits('0')
    assert.equal(prefix(), '')
    board.digits('13')
    assert.equal(prefix(), '')
    board.digits('1')
    assert.equal(prefix(), '1')
    assert.equal(board.down('KeyX', 'x').defaultPrevented, false, 'not our key')
    assert.equal(prefix(), '')
    board.digits('1')
    // Shift+digit is not a digit, also where Shift is what types digits.
    board.down('ShiftLeft')
    board.down('Digit2', '2')
    board.up('ShiftLeft')
    assert.equal(prefix(), '')
    board.up(KEY[modifier])
    assert.deepEqual(opened, [])
  })

  test(`${modifier}: a held digit counts once and does not reach the page`, () => {
    const { board, opened } = setup()
    board.down(KEY[modifier])
    board.down('Digit2')
    assert.equal(board.down('Digit2', '2', { repeat: true }).defaultPrevented, true)
    board.up(KEY[modifier])
    assert.deepEqual(opened, [`${modifier} 2`])
  })

  test(`${modifier}: arrows step at once, wrap, and the numpad arrows do too`, () => {
    const { board, view, opened } = setup({ count: 3 })
    board.down(KEY[modifier])
    board.digits('2')
    assert.equal(board.down('ArrowDown', 'ArrowDown').defaultPrevented, true)
    assert.equal(view[modifier].hold.prefix, '', 'stepping drops the number')
    board.down('Numpad8', NUMLOCK_OFF.Numpad8)
    board.down('Numpad8', NUMLOCK_OFF.Numpad8)
    board.down('Numpad2', NUMLOCK_OFF.Numpad2)
    assert.deepEqual(opened, ['2', '1', '3', '1'].map((n) => `${modifier} ${n}`))
    board.down('Numpad5', NUMLOCK_OFF.Numpad5)
    board.up(KEY[modifier])
    assert.equal(opened.length, 4, 'the release opens nothing more')
  })

  test(`${modifier}: arrows enter the list at its ends when nothing is selected`, () => {
    for (const [arrow, first] of [['ArrowDown', 1], ['ArrowUp', 5]]) {
      const { board, opened } = setup({ count: 5, current: -1 })
      board.down(KEY[modifier])
      board.down(arrow, arrow)
      assert.deepEqual(opened, [`${modifier} ${first}`])
    }
    const empty = setup({ count: 0, current: -1 })
    empty.board.down(KEY[modifier])
    empty.board.down('ArrowDown', 'ArrowDown')
    assert.deepEqual(empty.opened, [])
  })

  test(`${modifier}: key-up order does not matter`, () => {
    const late = setup()
    late.board.down(KEY[modifier])
    late.board.down('Digit2')
    late.board.up(KEY[modifier])
    late.board.up('Digit2')
    assert.deepEqual(late.opened, [`${modifier} 2`])

    const early = setup()
    early.board.down(KEY[modifier])
    early.board.down('Digit2')
    early.board.up('Digit2')
    assert.deepEqual(early.opened, [])
    early.board.up(KEY[modifier])
    assert.deepEqual(early.opened, [`${modifier} 2`])
    // A digit after the release belongs to the page again.
    assert.equal(early.board.down('Digit3').defaultPrevented, false)
    assert.deepEqual(early.view[modifier].hold, IDLE)
  })

  test(`${modifier}: shown with the next frame, at once when a digit comes first`, () => {
    const { board, view } = setup()
    const { published } = view[modifier]
    board.down(KEY[modifier])
    assert.deepEqual(published, [])
    board.frame()
    assert.deepEqual(published, [{ active: true, prefix: '' }])
    board.down(KEY[modifier], modifier, { repeat: true })
    board.frame()
    assert.equal(published.length, 1)
    board.up(KEY[modifier])
    board.down(KEY[modifier])
    board.digits('1')
    board.frame()
    assert.deepEqual(published.slice(1), [IDLE, { active: true, prefix: '1' }])
  })

  test(`${modifier}: Escape ends the hold until the modifier is pressed again`, () => {
    const { board, view, opened } = setup()
    board.down(KEY[modifier])
    board.digits('2')
    assert.equal(board.down('Escape', 'Escape').defaultPrevented, true)
    assert.deepEqual(view[modifier].hold, IDLE)
    board.digits('3')
    assert.deepEqual(view[modifier].hold, IDLE)
    // The other modifier on top does not start its picker either.
    board.down(KEY[other])
    board.frame()
    board.digits('4')
    board.up(KEY[other])
    board.up(KEY[modifier])
    assert.deepEqual(opened, [])
    assert.deepEqual(view[other].published, [])
    assert.equal(board.down('Escape', 'Escape').defaultPrevented, false, 'no hold, not our Escape')
    board.down(KEY[modifier])
    board.digits('5')
    board.up(KEY[modifier])
    assert.deepEqual(opened, [`${modifier} 5`])
  })

  test(`${modifier}: window blur ends the hold and forgets every key`, () => {
    const { board, view, opened } = setup()
    board.down(KEY[modifier])
    board.digits('2')
    board.blur()
    assert.deepEqual(view[modifier].hold, IDLE)
    board.up(KEY[modifier])
    assert.deepEqual(opened, [])
    board.down(KEY[modifier])
    board.digits('3')
    board.up(KEY[modifier])
    assert.deepEqual(opened, [`${modifier} 3`])
  })

  test(`${modifier}: a modal ends the hold; the keys work again after it closes`, () => {
    const { board, registry, view, opened } = setup()
    board.down(KEY[modifier])
    board.digits('2')
    const close = registry.register({ layer: 'modal', blocking: true, onEscape: () => {} })
    assert.deepEqual(view[modifier].hold, IDLE)
    board.digits('3')
    assert.deepEqual(view[modifier].hold, IDLE)
    close()
    board.digits('4')
    assert.deepEqual(view[modifier].hold, { active: true, prefix: '4' }, 'still held')
    board.up(KEY[modifier])
    assert.deepEqual(opened, [`${modifier} 4`])
  })

  test(`${modifier}: released behind a modal, nothing opens`, () => {
    const { board, registry, opened, view } = setup()
    board.down(KEY[modifier])
    board.digits('2')
    const close = registry.register({ layer: 'palette', blocking: true, onEscape: () => {} })
    board.up(KEY[modifier])
    close()
    board.frame()
    assert.deepEqual(opened, [])
    assert.deepEqual(view[modifier].hold, IDLE)
  })

  test(`${modifier}: cancel lets a digit start again, suppress does not`, () => {
    const { board, machines, view, opened } = setup()
    board.down(KEY[modifier])
    board.digits('2')
    machines[modifier].cancel()
    assert.deepEqual(view[modifier].hold, IDLE)
    board.digits('3')
    assert.equal(view[modifier].hold.prefix, '3')
    machines[modifier].suppress()
    board.digits('4')
    board.up(KEY[modifier])
    assert.deepEqual(opened, [])
  })

  test(`${modifier}: a missing key-up does not lock the next hold`, () => {
    const { board, machines, opened } = setup()
    board.down(KEY[modifier])
    machines[modifier].suppress()
    // The key-up went elsewhere: the next event has no modifier flag.
    board.down('KeyA', 'a', { ctrlKey: false, altKey: false })
    board.down('Digit2', '2', flag)
    board.up(KEY[modifier])
    assert.deepEqual(opened, [`${modifier} 2`])
  })
}

test('a bare Alt never reaches the browser menu; Ctrl is left to the browser', () => {
  const { board } = setup({ order: ['Control'] })
  assert.equal(board.down('AltLeft').defaultPrevented, true, 'also with no Alt picker mounted')
  board.up('AltLeft')
  assert.equal(board.down('ControlLeft').defaultPrevented, false)
})
