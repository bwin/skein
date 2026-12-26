// W1.3: the pairs of the ui-blocks stories at 1440, 800 and 480. A pair with two
// sides is compared with pixelmatch at threshold 0 in every state it offers
// (closed, open, hover, keyboard focus): four production components (Handback,
// ThinkingBlock, DraftEmpty, CrewRail) against story copies on the primitives,
// and three production icons (send, stop, close) against copies of the markup
// they replaced. A pair with the primitive side only is checked to render and
// to change state. Also the behaviour of useAnchoredDisclosure through the
// anchored story.
import test, { after, before } from 'node:test'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'
import { openStory } from './helpers/gallery.mjs'
import { frames } from './helpers/page-probes.mjs'
import { startUiHarness } from './helpers/ui-harness.mjs'

const WIDTHS = [1440, 800, 480]
const STORIES = [
  'ui-chevron',
  'ui-disclosure-head',
  'ui-icons',
  'ui-empty-state',
  'ui-fields',
]
// Pairs with no open state: one phase only. A disabled control is hovered and
// focused too; nothing should change.
const STATIC = /^(empty-|icon-(attach|pause|resume|grip|pencil|send|mic|stop|close)$|.*-disabled$)/
const FOCUSABLE = 'button, input'
// Pairs whose production sites all use the primitive: they have no "today" side
// to compare with, because the markup it would show is retired. Any other pair
// without one is a mistake. `checkPrimitiveOnly` checks what the pixel
// comparison proved besides the pixels: the primitive renders and changes state.
const PRIMITIVE_ONLY = [
  'chevron-block',
  'chevron-thinking',
  'chevron-agent',
  'chevron-queue',
  'chevron-split',
  'head-assistant-turn',
  'head-task-toggle',
  'icon-attach',
  'icon-pause',
  'icon-resume',
  'icon-grip',
  'icon-pencil',
  'icon-mic',
  'icon-rail-left-closed',
  'icon-rail-left-open',
  'icon-rail-right-open',
  'icon-rail-right-closed-disabled',
  'field-range',
  'field-segmented',
]

/** Capture until two captures in a row match, so a fade or load spike cannot leak in. */
async function shot(locator) {
  let last = await locator.screenshot({ animations: 'disabled' })
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await frames(locator.page())
    const next = await locator.screenshot({ animations: 'disabled' })
    if (next.equals(last)) return next
    last = next
  }
  return last
}

function differing(a, b) {
  if (a.equals(b)) return 0
  const left = PNG.sync.read(a)
  const right = PNG.sync.read(b)
  if (left.width !== right.width || left.height !== right.height) {
    return Number.POSITIVE_INFINITY
  }
  return pixelmatch(left.data, right.data, null, left.width, left.height, {
    threshold: 0,
  })
}

async function settle(page) {
  await page.mouse.move(0, 0)
  await page.evaluate(() => document.activeElement?.blur?.())
  // Let any tooltip from the previous capture finish closing.
  await page.waitForFunction(() => !document.querySelector('[role="tooltip"]'))
  await frames(page)
}

/**
 * Show one side of a pair only, so both sides are captured at the same place
 * on the page: the rasteriser can differ by one colour level between tiles.
 */
async function showOnly(pair, side) {
  await pair.evaluate((root, keep) => {
    for (const figure of root.querySelectorAll('[data-side]')) {
      figure.style.display = !keep || figure.dataset.side === keep ? '' : 'none'
    }
  }, side)
}

/** Capture both sides of one pair in one state. */
async function captureState(page, pair, state, order = ['today', 'primitive']) {
  const out = {}
  try {
    for (const side of order) {
      await settle(page)
      await showOnly(pair, side)
      const specimen = pair.locator(`[data-side="${side}"] [data-specimen]`)
      const control = specimen.locator(FOCUSABLE).first()
      const hasControl = (await control.count()) > 0
      if (state === 'hover' && hasControl) {
        await control.scrollIntoViewIfNeeded()
        await control.hover()
        // The hover paint lands within two frames; the tooltip is hidden (see below).
        await frames(page)
      } else if (state === 'focus' && hasControl) {
        await control.scrollIntoViewIfNeeded()
        await page.keyboard.press('Shift')
        await control.focus()
        await frames(page)
      } else if (state !== 'rest' && !hasControl) {
        return null
      }
      out[side] = await shot(specimen)
    }
  } finally {
    await showOnly(pair, null)
  }
  return out
}

async function openPair(page, pair) {
  const toggle = pair.locator('[data-pair-toggle]')
  if ((await toggle.count()) > 0) {
    await toggle.click()
    return true
  }
  for (const side of ['today', 'primitive']) {
    await settle(page)
    await pair.locator(`[data-side="${side}"] [data-specimen] button`).first().click()
  }
  return true
}

/** The look of a chevron that its open state changes: its own, its bars and its svg. */
function chevronLook(chevron) {
  return chevron.evaluate(async (el) => {
    await Promise.all(el.getAnimations({ subtree: true }).map((animation) => animation.finished))
    const own = (node, pseudo) => getComputedStyle(node, pseudo).transform
    return [own(el), own(el, '::before'), own(el, '::after'), el.querySelector('svg') ? own(el.querySelector('svg')) : ''].join('|')
  })
}

/** One side only: the primitive renders, and its state changes what it shows. */
async function checkPrimitiveOnly(page, pair, name, width) {
  const where = `${name} @${width}`
  const specimen = pair.locator('[data-side="primitive"] [data-specimen]')
  assert.equal(await specimen.count(), 1, `${where}: one specimen`)
  if (name.startsWith('icon-')) {
    const box = await specimen.locator('svg').boundingBox()
    assert.equal(await specimen.locator('svg').count(), 1, `${where}: one svg`)
    assert.ok(box && box.width > 0 && box.height > 0, `${where}: the icon has a box`)
    return
  }
  if (name === 'field-range') {
    const range = specimen.locator('input[type="range"]')
    const readout = specimen.locator('output')
    assert.equal(await readout.textContent(), '48 rem', `${where}: readout before`)
    await range.fill('65')
    assert.equal(await readout.textContent(), '65 rem', `${where}: readout follows the range`)
    assert.equal(await range.getAttribute('aria-valuetext'), '65 rem', `${where}: aria-valuetext follows`)
    return
  }
  if (name === 'field-segmented') {
    const buttons = specimen.locator('button')
    assert.equal(await buttons.count(), 2, `${where}: two segments`)
    assert.equal(await buttons.nth(0).getAttribute('aria-pressed'), 'true')
    await buttons.nth(1).click()
    assert.equal(await buttons.nth(0).getAttribute('aria-pressed'), 'false', `${where}: first released`)
    assert.equal(await buttons.nth(1).getAttribute('aria-pressed'), 'true', `${where}: second pressed`)
    return
  }
  const chevron = specimen.locator('.ui-chevron')
  assert.equal(await chevron.count(), 1, `${where}: one chevron`)
  const expanded = () => specimen.locator('[aria-expanded]').first().getAttribute('aria-expanded')
  const before = { look: await chevronLook(chevron), open: await chevron.getAttribute('data-open') }
  const headBefore = name.startsWith('head-') ? await expanded() : null
  await openPair(page, pair)
  const after = { look: await chevronLook(chevron), open: await chevron.getAttribute('data-open') }
  assert.notEqual(after.open, before.open, `${where}: data-open flips`)
  assert.notEqual(after.look, before.look, `${where}: opening changes how the chevron is drawn`)
  if (headBefore !== null) {
    assert.notEqual(await expanded(), headBefore, `${where}: aria-expanded follows`)
    assert.equal(await expanded(), after.open, `${where}: aria-expanded and data-open agree`)
  }
  if (name === 'chevron-agent' || name === 'chevron-split') {
    assert.equal(before.look.split('|')[0], 'none', `${where}: closed`)
    assert.equal(after.look.split('|')[0], 'matrix(-1, 0, 0, -1, 0, 0)', `${where}: open turns 180deg`)
  }
}

let harness
before(async () => {
  harness = await startUiHarness({ diagnostic() {} }, 'storybook ui-blocks')
})
after(() => harness?.close())

/**
 * Every pair of the ui-blocks stories at each width, on one watched page per
 * width: `visit(page, pair, name, width)` for those whose "today" side is
 * present (`twoSided`) or absent.
 */
async function eachPair(t, twoSided, visit) {
  for (const width of WIDTHS) {
    const page = await openStory(t, harness.browser, harness.baseUrl, `foundations/${STORIES[0]}`, { width })
    for (const story of STORIES) {
      await page.goto(new URL(`/?storybook=1&embed=foundations/${story}`, harness.baseUrl).href)
      await page.waitForSelector(`[data-story="${story}"]`).catch(async (error) => {
        const shown = await page.evaluate(() => document.querySelector('#root')?.innerHTML.slice(0, 400))
        throw new Error(`${story} @${width}: ${error.message}\n${shown}`)
      })
      // The shared Tooltip wraps both sides alike and is not under test; its
      // shadow can reach a focus ring by one colour level.
      await page.addStyleTag({ content: '.tooltip { visibility: hidden !important; }' })
      const names = await page
        .locator('[data-pair]')
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-pair')))
      assert.ok(names.length > 0, `${story} has pairs`)
      for (const name of names) {
        if (process.env.UI_BLOCKS_ONLY && !new RegExp(process.env.UI_BLOCKS_ONLY).test(name)) continue
        const pair = page.locator(`[data-pair="${name}"]`)
        const hasToday = (await pair.locator('[data-side="today"]').count()) > 0
        assert.equal(
          hasToday,
          !PRIMITIVE_ONLY.includes(name),
          `${name}: the "today" side is present exactly when the pair is not listed in PRIMITIVE_ONLY`,
        )
        if (hasToday === twoSided) await visit(page, pair, name, width)
      }
    }
  }
}

/** Both sides of a pair in every phase and state: 0 differing pixels. */
async function comparePair(t, page, pair, name, width) {
  const phases = STATIC.test(name) ? ['closed'] : ['closed', 'open']
  let compared = 0
  let retries = 0
  for (const phase of phases) {
    if (phase === 'open') await openPair(page, pair)
    for (const state of (process.env.UI_BLOCKS_STATES ?? 'rest,hover,focus').split(',')) {
      // The rasteriser can differ by one colour level on a focus-ring
      // corner for whichever side is captured first. A real CSS
      // difference shows in both capture orders, so a state that
      // differs is captured again with the order swapped.
      let shots = await captureState(page, pair, state)
      if (!shots) continue
      let diff = differing(shots.today, shots.primitive)
      if (diff !== 0) {
        retries += 1
        shots = await captureState(page, pair, state, ['primitive', 'today'])
        diff = differing(shots.today, shots.primitive)
      }
      compared += 1
      if (diff !== 0 && process.env.UI_BLOCKS_DIFF_DIR) {
        const stem = `${process.env.UI_BLOCKS_DIFF_DIR}/${name}-${width}-${phase}-${state}`
        writeFileSync(`${stem}-today.png`, shots.today)
        writeFileSync(`${stem}-primitive.png`, shots.primitive)
      }
      assert.equal(diff, 0, `${name} @${width} ${phase}/${state}: ${diff} differing pixels`)
    }
  }
  t.diagnostic(`${name} @${width}: ${compared} states, 0 differing pixels${retries ? ` (${retries} needed the swapped capture order)` : ''}`)
}

test('two-sided pairs are pixel-identical: production blocks against their story copies, icons against their retired markup', async (t) => {
  await eachPair(t, true, (page, pair, name, width) => comparePair(t, page, pair, name, width))
})

test('one-sided pairs: the primitive renders, and its state changes what it shows', async (t) => {
  await eachPair(t, false, checkPrimitiveOnly)
})

test('useAnchoredDisclosure', async (t) => {
  const page = await openStory(t, harness.browser, harness.baseUrl, 'foundations/ui-anchored-disclosure')
  await page.waitForSelector('[data-story="ui-anchored-disclosure"]')
  const block = (name) => page.locator(`[data-scroller] [data-name="${name}"]`)
  const head = (name) => block(name).locator('[data-block-head]')
  const body = (name) => block(name).locator('[data-probe]')

  // Mounted on first open, not before.
  assert.equal(await body('one').count(), 0, 'closed block has no body')
  await head('one').click()
  assert.equal(await body('one').count(), 1, 'body mounts on first open')
  assert.equal(await head('one').getAttribute('aria-expanded'), 'true')
  const bodyId = await head('one').getAttribute('aria-controls')
  assert.equal(await page.locator(`[id="${bodyId}"]`).count(), 1)

  // State inside the body survives a close, and the node is the same one.
  await body('one').locator('[data-probe-click]').click()
  await body('one').locator('[data-probe-click]').click()
  const mountId = await body('one').getAttribute('data-mount-id')
  await head('one').click()
  assert.equal(await body('one').count(), 1, 'body stays mounted when closed')
  assert.equal(await page.locator(`[id="${bodyId}"]`).isHidden(), true)
  await head('one').click()
  assert.match(await body('one').locator('[data-probe-click]').textContent(), /clicks 2/)
  assert.equal(await body('one').getAttribute('data-mount-id'), mountId)

  // The scroll anchor holds: collapse a block scrolled into.
  await head('three').click()
  await head('two').click()
  const scroller = page.locator('[data-scroller]')
  await scroller.evaluate((el, selector) => {
    const target = el.querySelector(selector)
    el.scrollTop = target.offsetTop + 250
  }, '[data-name="two"]')
  const before = await block('two').evaluate((el) => el.getBoundingClientRect().top)
  const scrollerTop = await scroller.evaluate((el) => el.getBoundingClientRect().top + el.clientTop)
  assert.ok(before < scrollerTop - 100, 'scrolled well into the block')
  await head('two').evaluate((el) => el.click())
  const after = await block('two').evaluate((el) => el.getBoundingClientRect().top)
  assert.ok(
    Math.abs(after - scrollerTop) <= 1,
    `collapsed block top ${after} sits at the scrollport top ${scrollerTop}`,
  )
  // A block still in view is left alone.
  await scroller.evaluate((el) => { el.scrollTop = 0 })
  await head('one').click()
  assert.equal(await scroller.evaluate((el) => el.scrollTop), 0)

  // Controlled: the owner opens it from outside, and the head still toggles it.
  const controlled = page.locator('[data-name="controlled"]')
  assert.equal(await controlled.locator('[data-probe]').count(), 0)
  await page.locator('[data-controlled-toggle]').click()
  assert.equal(await controlled.locator('[data-probe]').count(), 1)
  assert.equal(await controlled.locator('[data-block-head]').getAttribute('aria-expanded'), 'true')
  await controlled.locator('[data-block-head]').click()
  assert.equal(await controlled.locator('[data-block-head]').getAttribute('aria-expanded'), 'false')
  await page.locator('[data-controlled-toggle]').click()
  assert.equal(await controlled.locator('[data-block-head]').getAttribute('aria-expanded'), 'true')
})
