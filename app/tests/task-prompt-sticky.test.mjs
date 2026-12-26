// The task prompt toggle joins the task card's sticky header stack only while it
// is open. The "running" mock scenario, advanced to its completed view, keeps the
// branch transcript expanded and is long enough to scroll the card to the top.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { startUiHarness } from './helpers/ui-harness.mjs'
import { openMock } from './helpers/gallery.mjs'
import { settle } from './helpers/page-probes.mjs'

let harness
before(async () => {
  harness = await startUiHarness({ diagnostic() {} }, 'mock gallery')
  // Vite transforms the app on the first load; pay that once here, not in a test's 15 s.
  await (await harness.browser.newPage()).goto(`${harness.baseUrl}?mock=1`, { timeout: 120_000, waitUntil: 'networkidle' })
})
after(() => harness?.close())

const WIDTHS = [1440, 800, 480]

/** Runs in the page: boxes relative to the scroller and the sticky classes. */
function readStateInPage() {
  const card = document.querySelector('.task-card')
  const scroller = card.closest('.transcript-scroll')
  const scrollerTop = scroller.getBoundingClientRect().top
  const pos = (element) => {
    if (!element) return null
    const box = element.getBoundingClientRect()
    return { top: box.top - scrollerTop, bottom: box.bottom - scrollerTop, height: box.height }
  }
  const head = (element) => ({
    ...pos(element),
    expanded: element.getAttribute('aria-expanded'),
    stickyOpen: element.getAttribute('data-sticky-open'),
    blockHead: element.getAttribute('data-block-head'),
    sticky: element.classList.contains('is-sticky'),
    stuck: element.classList.contains('is-stuck'),
    styleTop: element.style.top,
  })
  const groupHead = card.querySelector('.tool-group-head')
  return {
    scrollTop: scroller.scrollTop,
    maxScroll: scroller.scrollHeight - scroller.clientHeight,
    head: head(card.querySelector('.task-head')),
    prompt: { ...head(card.querySelector('.task-prompt-toggle')), body: pos(card.querySelector('.task-prompt-body')) },
    branch: { ...head(card.querySelectorAll('.task-toggle')[1]), body: pos(card.querySelector('.task-body')) },
    group: groupHead ? head(groupHead) : null,
  }
}

/** The page state once it is the same on three frames in a row. */
const readState = (page) => settle(page, readStateInPage)

/**
 * Scroll the transcript so the card top is `offset` px above the scroller top.
 * With no offset (the prompt open, nothing stuck yet): so far that the tool
 * group's top is 5px under the bottom of the head, prompt and branch stack,
 * which is where its own head sticks; the prompt wraps to more lines when narrow.
 */
async function scrollToCard(page, offset) {
  await page.evaluate((offset) => {
    const card = document.querySelector('.task-card')
    const scroller = card.closest('.transcript-scroll')
    const cardBox = card.getBoundingClientRect()
    const cardTop = cardBox.top - scroller.getBoundingClientRect().top + scroller.scrollTop
    const height = (selector) => card.querySelector(selector).getBoundingClientRect().height
    const stack = height('.task-head') + height('.task-prompt-toggle') + height('.task-toggle:not(.task-prompt-toggle)')
    const by = offset ?? card.querySelector('.tool-group').getBoundingClientRect().top - cardBox.top - stack + 5
    scroller.scrollTop = Math.min(scroller.scrollHeight - scroller.clientHeight, cardTop + by)
  }, offset)
}

/**
 * The gallery opens the scenario's first branch and then pins the transcript to
 * its end on every frame until its height has stayed the same for 10 frames
 * (`mock/open-on-entry.ts`). A scroll made before that ends is undone.
 */
const settledAtEnd = (page) =>
  settle(
    page,
    () => {
      const scroller = document.querySelector('.task-card').closest('.transcript-scroll')
      return [scroller.scrollTop, scroller.scrollHeight]
    },
    undefined,
    { count: 15 },
  )

async function openScenario(t, width) {
  const page = await openMock(t, harness.browser, harness.baseUrl, 'running', { width })
  await page.locator('button[data-action="advance"]').click()
  await page.waitForFunction(
    () =>
      document.querySelector('.task-head')?.classList.contains('is-sticky') &&
      document.querySelectorAll('.task-toggle')[1]?.getAttribute('aria-expanded') === 'true' &&
      document.querySelectorAll('.task-toggle')[1]?.classList.contains('is-sticky'),
  )
  await settledAtEnd(page)
  // Expand the branch's tool group so its own sticky head is in the stack.
  const groupHead = page.locator('.tool-group-head').first()
  if ((await groupHead.count()) > 0 && (await groupHead.getAttribute('aria-expanded')) === 'false') {
    await groupHead.click()
    await page.waitForFunction(() => document.querySelector('.tool-group')?.getAttribute('data-block-open') === 'true')
    await readState(page)
    await page.evaluate(() => {
      document.querySelector('.task-card').closest('.transcript-scroll').scrollTop = 0
    })
  }
  await readState(page)
  return page
}

const STACK = ['.task-prompt-toggle', '.task-toggle:not(.task-prompt-toggle)', '.tool-group-head']

async function openPrompt(page) {
  await page.locator('.task-prompt-toggle').click()
  await page.waitForFunction(() => document.querySelector('.task-prompt-toggle')?.classList.contains('is-sticky') === true)
}

/** Scroll the card past the top (see `scrollToCard`) and wait for `selectors` to stick. */
async function scrollStuck(page, selectors, offset) {
  await scrollToCard(page, offset)
  await page.waitForFunction(
    (list) => list.every((selector) => document.querySelector(selector)?.classList.contains('is-stuck') === true),
    selectors,
  )
  return readState(page)
}

const near = (actual, expected, limit, label) =>
  assert.ok(Math.abs(actual - expected) <= limit, `${label}: ${actual} vs ${expected}`)

/** The task head's height at rest: prompt closed, nothing scrolled, nothing stuck. */
async function restHeadHeight(t, page) {
  const rest = await readState(page)
  assert.equal(rest.head.stuck, false, 'the head is at rest')
  t.diagnostic(`head height at rest ${rest.head.height}`)
  return Math.round(rest.head.height)
}

/** A stuck head keeps the height it has at rest. */
function keepsRestHeight(t, stuck, rest) {
  t.diagnostic(`head height when stuck ${stuck.head.height}`)
  near(stuck.head.height, rest, 1, `stuck head height ${stuck.head.height} vs rest ${rest}`)
}

for (const width of WIDTHS) {
  test(`at ${width}px a closed task prompt is not sticky and the branch toggle sits under the task head`, async (t) => {
    const closed = await readState(await openScenario(t, width))
    assert.equal(closed.prompt.blockHead, 'task-toggle')
    assert.equal(closed.prompt.stickyOpen, 'false')
    assert.equal(closed.prompt.expanded, 'false')
    assert.ok(closed.prompt.height > 0)
    assert.equal(closed.prompt.sticky, false)
    assert.equal(closed.prompt.styleTop, '')
    assert.equal(closed.prompt.body, null)
    assert.equal(closed.branch.blockHead, 'task-toggle')
    assert.equal(closed.branch.stickyOpen, 'true')
    assert.equal(closed.branch.expanded, 'true')
    assert.equal(closed.branch.sticky, true)
    near(Number.parseFloat(closed.branch.styleTop), Math.round(closed.head.height), 0.5, 'closed branch top')
  })

  test(`at ${width}px opening the task prompt puts it under the task head and the branch under the prompt`, async (t) => {
    const page = await openScenario(t, width)
    const headHeight = Math.round((await readState(page)).head.height)
    await openPrompt(page)
    const open = await readState(page)
    assert.equal(open.prompt.stickyOpen, 'true')
    assert.equal(open.prompt.expanded, 'true')
    assert.equal(open.prompt.sticky, true)
    assert.equal(open.prompt.stuck, false)
    near(Number.parseFloat(open.prompt.styleTop), headHeight, 0.5, 'open prompt top')
    near(Number.parseFloat(open.branch.styleTop), headHeight + Math.round(open.prompt.height), 0.5, 'open branch top')
    assert.ok(open.prompt.body && open.prompt.body.height > 0)
  })

  test(`at ${width}px scrolled past the card, head, open prompt, branch and tool group stack without gaps over the prompt body`, async (t) => {
    const page = await openScenario(t, width)
    const headHeight = await restHeadHeight(t, page)
    await openPrompt(page)
    const promptHeight = Math.round((await readState(page)).prompt.height)
    const stuck = await scrollStuck(page, STACK)
    keepsRestHeight(t, stuck, headHeight)
    assert.equal(stuck.head.stuck, true)
    near(stuck.head.top, 0, 1, 'stuck head top')
    assert.equal(stuck.prompt.stuck, true)
    near(stuck.prompt.top, headHeight, 1, 'stuck prompt top')
    assert.equal(stuck.branch.stuck, true)
    near(stuck.branch.top, headHeight + promptHeight, 1, 'stuck branch top')
    assert.ok(stuck.prompt.body && stuck.prompt.body.top < stuck.prompt.top, 'prompt body scrolled under its sticky header')
    near(stuck.branch.top - (stuck.head.top + stuck.head.height), promptHeight, 1, 'no gap between head, prompt and branch')
    assert.ok(stuck.group, 'branch fixture has a tool group')
    assert.equal(stuck.group.sticky, true)
    assert.equal(stuck.group.stuck, true)
    near(stuck.group.top, headHeight + promptHeight + Math.round(stuck.branch.height), 1, 'tool group top')
    near(stuck.group.top, stuck.branch.bottom, 1, 'tool group stacks directly below the branch toggle')
  })

  test(`at ${width}px closing the prompt while stuck returns the branch and tool group under the head and removes only the prompt body`, async (t) => {
    const page = await openScenario(t, width)
    const headHeight = await restHeadHeight(t, page)
    await openPrompt(page)
    const stuck = await scrollStuck(page, STACK)
    keepsRestHeight(t, stuck, headHeight)
    await page.locator('.task-prompt-toggle').click()
    await page.waitForFunction(() => {
      const prompt = document.querySelector('.task-prompt-toggle')
      const branch = document.querySelectorAll('.task-toggle')[1]
      const head = document.querySelector('.task-head').getBoundingClientRect().height
      return (
        prompt?.getAttribute('data-sticky-open') === 'false' &&
        !prompt.classList.contains('is-sticky') &&
        Math.round(Number.parseFloat(branch.style.top)) === Math.round(head)
      )
    })
    const closed = await scrollStuck(page, STACK.slice(1), 140)
    assert.equal(closed.prompt.stickyOpen, 'false')
    assert.equal(closed.prompt.expanded, 'false')
    assert.equal(closed.prompt.sticky, false)
    assert.equal(closed.prompt.styleTop, '')
    assert.equal(closed.prompt.body, null)
    assert.equal(closed.head.stuck, true)
    near(Number.parseFloat(closed.branch.styleTop), headHeight, 0.5, 'closed-again branch top')
    assert.equal(closed.branch.stuck, true)
    near(closed.branch.top, closed.head.top + closed.head.height, 1, 'closed prompt leaves no gap under the head')
    assert.ok(closed.group)
    assert.equal(closed.group.sticky, true)
    assert.equal(closed.group.stuck, true)
    near(closed.group.top, headHeight + Math.round(closed.branch.height), 1, 'closed tool group top')
    near(closed.group.top, closed.branch.bottom, 1, 'the tool group sits directly below the branch')
    // The only content removed is the prompt body; the head height did not change.
    assert.ok(closed.maxScroll < stuck.maxScroll, 'closing the prompt removes its body height')
    near(stuck.maxScroll - closed.maxScroll, stuck.prompt.body?.height ?? 0, 1.5, 'removed height')
    assert.equal(Math.round(closed.head.height), headHeight)
  })
}
