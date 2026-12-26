import test from 'node:test'
import assert from 'node:assert/strict'
import { IDLE, KEY, setup } from '../../tests/ui-picker-keyboard.mjs'

// The keyboard has one owner: the Ctrl/Alt hand-off in both directions, and AltGr.

const ORDERS = [['Control', 'Alt'], ['Alt', 'Control']]

for (const [modifier, other] of ORDERS) {
  for (const order of ORDERS) {
    test(`hand-off ${modifier} to ${other}, ${order[0]} picker registered first`, () => {
      const { board, view, opened } = setup({ order })
      board.down(KEY[modifier])
      board.digits('2')
      board.down(KEY[other])
      assert.deepEqual(view[modifier].hold, IDLE, 'the typed number is gone at once')
      board.frame()
      assert.deepEqual(view[other].hold, { active: true, prefix: '' }, 'and is not inherited')
      // Both are down: a digit belongs to neither (this is also how AltGr looks).
      assert.equal(board.down('Digit3').defaultPrevented, false)
      assert.equal(view[other].hold.prefix, '')
      board.up(KEY[modifier])
      assert.deepEqual(opened, [], 'the replaced modifier commits nothing')
      board.digits('4')
      board.up(KEY[other])
      assert.deepEqual(opened, [`${other} 4`])
    })

    test(`hand-off ${modifier} to ${other}, taker released first, ${order[0]} first`, () => {
      const { board, view, opened } = setup({ order })
      board.down(KEY[modifier])
      board.digits('2')
      board.down(KEY[other])
      board.up(KEY[other])
      // The first modifier is still down, but it lost its turn.
      board.digits('5')
      board.down('ArrowDown', 'ArrowDown')
      board.down(KEY[modifier], modifier, { repeat: true })
      board.frame()
      assert.deepEqual(view[modifier].hold, IDLE)
      board.up(KEY[modifier])
      assert.deepEqual(opened, [])
      board.down(KEY[modifier])
      board.digits('6')
      board.up(KEY[modifier])
      assert.deepEqual(opened, [`${modifier} 6`])
    })
  }
}

/**
 * The ways AltGr can arrive on Windows: a made-up left Ctrl, then the right Alt
 * key, reported as AltGraph or, without that, as Alt with Ctrl down.
 */
const ALT_GR = {
  'as AltGraph': { key: 'AltGraph', release: ['ControlLeft', 'AltRight'] },
  'as AltGraph, released first': { key: 'AltGraph', release: ['AltRight', 'ControlLeft'] },
  'as Ctrl+Alt': { key: 'Alt', release: ['ControlLeft', 'AltRight'] },
}
for (const [name, { key, release }] of Object.entries(ALT_GR)) {
  for (const order of ORDERS) {
    test(`AltGr ${name} opens and drives neither picker, ${order[0]} first`, () => {
      const { board, view, opened } = setup({ order })
      for (let round = 0; round < 2; round += 1) {
        board.down('ControlLeft')
        board.down('AltRight', key)
        board.frame()
        assert.equal(board.down('Digit2', '²').defaultPrevented, false)
        // Chromium can report the typed character without Ctrl and Alt.
        board.down('Digit3', '³', { ctrlKey: false, altKey: false })
        board.down('ControlLeft', 'Control', { repeat: true })
        board.down('AltRight', key, { repeat: true })
        board.down('Digit2', '²')
        board.frame()
        for (const code of release) {
          board.up(code, code === 'AltRight' ? key : 'Control')
          board.frame()
        }
      }
      assert.deepEqual(opened, [])
      const shown = [...view.Control.published, ...view.Alt.published].filter((hold) => hold.active)
      assert.deepEqual(shown, [], 'never shown, not for one frame')
      board.down('ControlLeft')
      board.digits('2')
      board.up('ControlLeft')
      board.down('AltLeft')
      board.digits('3')
      board.up('AltLeft')
      assert.deepEqual(opened, ['Control 2', 'Alt 3'], 'both work again')
    })
  }
}
