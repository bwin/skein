// The assistant half-turn header: one full-row button per half-turn that hides
// its body without unmounting it. The minimap-combined mock scenario holds three
// half-turns with tool groups; the transcript story's collapsed variant is the
// one state the scenario does not open with.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { startUiHarness } from './helpers/ui-harness.mjs'
import { openMock, openStory } from './helpers/gallery.mjs'
import { duplicateIds, settle } from './helpers/page-probes.mjs'

let harness
before(async () => {
  harness = await startUiHarness({ diagnostic() {} }, 'mock gallery')
  // Vite transforms the app on the first load; pay that once here, not in a test's 15 s.
  await (await harness.browser.newPage()).goto(`${harness.baseUrl}?mock=1`, { timeout: 120_000, waitUntil: 'networkidle' })
})
after(() => harness?.close())

const HEAD = '.assistant-turn-head'

const display = (locator) => locator.evaluate((element) => getComputedStyle(element).display)

/** The body a header controls. React ids contain colons: match the attribute. */
async function bodyOf(page, index) {
  const id = await page.locator(HEAD).nth(index).getAttribute('aria-controls')
  return page.locator(`[id="${id}"]`)
}

function waitExpanded(page, index, expanded) {
  return page.waitForFunction(
    ([at, value]) => document.querySelectorAll('.assistant-turn-head')[at]?.getAttribute('aria-expanded') === value,
    [index, String(expanded)],
  )
}

/** The minimap's counts, once they are the same on three frames in a row. */
const minimap = (page) =>
  settle(page, () => {
    const root = document.querySelector('.session-minimap:not(.is-empty)')
    if (!root) return null
    const count = (name) => Number(root.dataset[name] ?? 0)
    return { messages: count('minimapMessages'), bands: count('minimapBands'), ticks: count('minimapTicks') }
  })

/** The scenario with its bulk tool groups opened on entry and the minimap measured. */
async function openScenario(t, width = 1440, height = 900) {
  const page = await openMock(t, harness.browser, harness.baseUrl, 'minimap-combined', { width, height })
  await page.waitForFunction(() => document.querySelectorAll('.assistant-turn-head').length === 3)
  await page.waitForFunction(() => document.querySelector('.tool-group')?.getAttribute('data-block-open') === 'true')
  await page.waitForFunction(
    () => Number(document.querySelector('.session-minimap:not(.is-empty)')?.dataset.minimapMessages ?? 0) >= 6,
  )
  // The gallery pins the transcript to its end on every frame until its height has
  // stayed the same for 10 frames (mock/open-on-entry.ts); a scroll before that is undone.
  await settle(page, () => {
    const scroller = document.querySelector('.assistant-turn-head').closest('.transcript-scroll')
    return [scroller.scrollTop, scroller.scrollHeight]
  }, undefined, { count: 15 })
  return page
}

/** Scroll the first header into the middle of the transcript, as a reader would. */
const centreFirstHead = (page) =>
  page
    .locator(HEAD)
    .first()
    .evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest' }))

/** Which marked nodes the first body still holds (see `markFirstBody`). */
const probes = (page) =>
  page.evaluate(() => {
    const body = document.querySelector('.assistant-turn-body')
    const has = (name) => body?.querySelector(`[${name}]`) !== null
    return {
      body: body?.dataset.probeBody ?? null,
      text: has('data-probe-text'),
      group: has('data-probe-group'),
      tool: has('data-probe-tool'),
      result: has('data-probe-result'),
    }
  })
const ALL_MARKED = { body: 'body-1', text: true, group: true, tool: true, result: true }

/** Open the first tool result of the first half-turn and mark the live nodes. */
async function openResultAndMark(page) {
  const group = page.locator('.tool-group').first()
  const firstTool = group.locator('.tool-row').first()
  await firstTool.locator('.tool-head').click()
  await page.waitForFunction(
    () => document.querySelector('.tool-group .tool-row')?.getAttribute('data-block-open') === 'true',
  )
  assert.equal(await firstTool.locator('.tool-expanded').isVisible(), true)
  await page.evaluate(() => {
    const head = document.querySelector('.assistant-turn-head')
    const body = document.getElementById(head.getAttribute('aria-controls'))
    body.dataset.probeBody = 'body-1'
    body.querySelector('.text-entry')?.setAttribute('data-probe-text', '1')
    body.querySelector('.tool-group')?.setAttribute('data-probe-group', '1')
    body.querySelector('.tool-row')?.setAttribute('data-probe-tool', '1')
    body.querySelector('.tool-expanded')?.setAttribute('data-probe-result', '1')
  })
  return { group, groupHead: group.locator('.tool-group-head'), firstTool }
}

/** The chevron's transform once its transition has finished. */
const chevron = (page) =>
  page
    .locator(HEAD)
    .first()
    .locator('.block-chev')
    .evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished))
      return getComputedStyle(element).transform
    })

const nextUserTop = (page) =>
  page.evaluate(() => document.querySelectorAll('.text-user')[1].getBoundingClientRect().top)

async function assertNoDuplicateIdsOrTitles(page) {
  assert.deepEqual(await duplicateIds(page), [])
  assert.equal(await page.locator('[title]').count(), 0)
}

test('each assistant half-turn has one full-row button header that owns one expanded body', async (t) => {
  const page = await openScenario(t)
  const headers = page.locator(HEAD)
  assert.equal(await headers.count(), 3)
  assert.equal(await page.locator('.assistant-turn-body').count(), 3)
  for (let index = 0; index < 3; index += 1) {
    const head = headers.nth(index)
    assert.ok(await head.getAttribute('aria-controls'), 'header owns an aria-controls body id')
    const body = await bodyOf(page, index)
    assert.equal(await body.count(), 1)
    assert.equal(await head.getAttribute('aria-expanded'), 'true')
    assert.equal(await head.getAttribute('aria-label'), 'Collapse assistant turn')
    assert.equal(await head.getAttribute('data-mm-role'), 'assistant')
    assert.equal(await head.locator('.text-role').textContent(), 'assistant')
    assert.equal(await head.locator('.block-chev').count(), 1)
    assert.equal(await body.getAttribute('hidden'), null)
    assert.equal(await display(body), 'contents')
  }
  // The group header owns the label; assistant text never repeats it.
  assert.equal(await page.locator('.text-assistant .text-role-line').count(), 0)
  assert.equal(await page.locator('.text-role-line').count(), 3)
  // The full header row is the button: it spans the entry list.
  const listBox = await page.locator('.entry-list').boundingBox()
  const headBox = await headers.first().boundingBox()
  assert.ok(Math.abs(headBox.width - listBox.width) < 1, `header width ${headBox.width} vs list ${listBox.width}`)
  assert.equal(await headers.first().evaluate((element) => element.tagName), 'BUTTON')
})

test('hovering a half-turn header leaves the box of its rule unchanged', async (t) => {
  const page = await openScenario(t)
  await centreFirstHead(page)
  const rule = page.locator(HEAD).first().locator('.text-rule')
  const before = await rule.boundingBox()
  await page.locator(HEAD).first().hover()
  await page.waitForFunction(() => document.querySelector('.assistant-turn-head').matches(':hover'))
  const after = await rule.boundingBox()
  assert.ok(Math.abs(before.width - after.width) < 0.5)
  assert.ok(Math.abs(before.height - after.height) < 0.5)
})

test('clicking a header hides its body, turns its chevron and moves the next prompt up; the others stay open', async (t) => {
  const page = await openScenario(t)
  const headers = page.locator(HEAD)
  // A reader who scrolled up to the header; at the end the view would follow.
  await centreFirstHead(page)
  const userTopBefore = await nextUserTop(page)
  const headBefore = await headers.first().boundingBox()
  const chevronOpen = await chevron(page)

  await headers.first().click()
  await waitExpanded(page, 0, false)
  assert.equal(await headers.first().getAttribute('aria-label'), 'Expand assistant turn')
  assert.notEqual(await chevron(page), chevronOpen)
  const body = await bodyOf(page, 0)
  assert.equal(await body.getAttribute('hidden'), '')
  assert.equal(await display(body), 'none')
  assert.equal(
    await body
      .locator('.text-entry')
      .first()
      .evaluate((element) => getComputedStyle(element).display !== 'none' && element.getClientRects().length > 0),
    false,
  )
  assert.equal(await headers.first().isVisible(), true)
  assert.equal(await headers.first().locator('.block-chev').count(), 1)
  for (const index of [1, 2]) {
    assert.equal(await headers.nth(index).getAttribute('aria-expanded'), 'true')
    assert.equal(await display(await bodyOf(page, index)), 'contents')
  }
  const userTopAfter = await nextUserTop(page)
  assert.ok(userTopAfter < userTopBefore, `next user moved up: ${userTopAfter} < ${userTopBefore}`)
  const headAfter = await headers.first().boundingBox()
  assert.ok(Math.abs(headBefore.width - headAfter.width) < 0.5)
  assert.ok(Math.abs(headBefore.height - headAfter.height) < 0.5)
})

test('a collapsed half-turn keeps the same body, text, tool group and opened result mounted with their state', async (t) => {
  const page = await openScenario(t)
  const headers = page.locator(HEAD)
  const { group, groupHead, firstTool } = await openResultAndMark(page)
  assert.equal(await group.getAttribute('data-block-open'), 'true')
  assert.equal(await groupHead.getAttribute('aria-expanded'), 'true')

  await headers.first().click()
  await waitExpanded(page, 0, false)
  assert.deepEqual(await probes(page), ALL_MARKED)
  assert.equal(await group.getAttribute('data-block-open'), 'true')
  assert.equal(await groupHead.getAttribute('aria-expanded'), 'true')
  assert.equal(await firstTool.getAttribute('data-block-open'), 'true')
  assert.equal(await firstTool.locator('.tool-expanded').count(), 1)

  await headers.first().click()
  await waitExpanded(page, 0, true)
  const body = await bodyOf(page, 0)
  assert.equal(await body.getAttribute('hidden'), null)
  assert.equal(await display(body), 'contents')
  assert.deepEqual(await probes(page), ALL_MARKED)
  assert.equal(await group.getAttribute('data-block-open'), 'true')
  assert.equal(await firstTool.getAttribute('data-block-open'), 'true')
  assert.equal(await firstTool.locator('.tool-expanded').isVisible(), true)
  await assertNoDuplicateIdsOrTitles(page)
})

test('collapsing a half-turn drops its bands and ticks from the minimap and keeps its block; expanding restores them', async (t) => {
  const page = await openScenario(t)
  const expanded = await minimap(page)
  assert.equal(expanded.messages, 6)
  assert.ok(expanded.bands > 0)
  assert.ok(expanded.ticks > 0)
  await openResultAndMark(page)

  await page.locator(HEAD).first().click()
  await waitExpanded(page, 0, false)
  await page.waitForFunction(
    (bands) => Number(document.querySelector('.session-minimap:not(.is-empty)')?.dataset.minimapBands ?? 0) < bands,
    expanded.bands,
  )
  const collapsed = await minimap(page)
  assert.equal(collapsed.messages, expanded.messages)
  assert.ok(collapsed.bands < expanded.bands)
  assert.ok(collapsed.ticks < expanded.ticks)
  assert.equal(await page.locator('.session-minimap-message.is-assistant').count(), 3)

  await page.locator(HEAD).first().click()
  await waitExpanded(page, 0, true)
  await page.waitForFunction(
    (bands) => Number(document.querySelector('.session-minimap:not(.is-empty)')?.dataset.minimapBands ?? 0) === bands,
    expanded.bands,
  )
  assert.deepEqual(await minimap(page), expanded)
})

test('Enter collapses and Space expands a focused header, and the focus stays on it', async (t) => {
  const page = await openScenario(t)
  await page.locator(HEAD).first().focus()
  await page.keyboard.press('Enter')
  await waitExpanded(page, 0, false)
  await page.keyboard.press('Space')
  await waitExpanded(page, 0, true)
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('assistant-turn-head') ?? false), true)
})

test('Tab onto a header shows a 1px solid focus-visible ring and keeps the header height', async (t) => {
  const page = await openScenario(t)
  // Focus the last control before the header, then Tab onto it.
  await page.evaluate(() => {
    const head = document.querySelector('.assistant-turn-head')
    const candidates = Array.from(document.querySelectorAll('button, [href], input, select, textarea, [tabindex]')).filter(
      (element) => !element.hasAttribute('disabled') && element.tabIndex >= 0 && element.getClientRects().length > 0,
    )
    candidates[candidates.indexOf(head) - 1]?.focus()
  })
  const before = await page.locator(HEAD).first().boundingBox()
  await page.keyboard.press('Tab')
  const focus = await page.evaluate(() => {
    const head = document.querySelector('.assistant-turn-head')
    const style = getComputedStyle(head)
    return {
      active: document.activeElement === head,
      focusVisible: head.matches(':focus-visible'),
      width: style.outlineWidth,
      style: style.outlineStyle,
    }
  })
  assert.deepEqual(focus, { active: true, focusVisible: true, width: '1px', style: 'solid' })
  const after = await page.locator(HEAD).first().boundingBox()
  assert.ok(Math.abs(before.height - after.height) < 0.5)
})

test('collapsing the second half-turn leaves the first and third open', async (t) => {
  const page = await openScenario(t)
  const headers = page.locator(HEAD)
  await headers.nth(1).click()
  await waitExpanded(page, 1, false)
  assert.equal(await headers.nth(0).getAttribute('aria-expanded'), 'true')
  assert.equal(await headers.nth(2).getAttribute('aria-expanded'), 'true')
  assert.equal(await display(await bodyOf(page, 0)), 'contents')
  assert.equal(await display(await bodyOf(page, 1)), 'none')
  await headers.nth(1).click()
  await waitExpanded(page, 1, true)
})

/** The colour of the first header's label once its :hover state is `hovered` and settled. */
async function labelColour(page, hovered) {
  await page.waitForFunction((want) => document.querySelector('.assistant-turn-head').matches(':hover') === want, hovered)
  return page
    .locator(HEAD)
    .first()
    .locator('.text-role')
    .evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished))
      return getComputedStyle(element).color
    })
}

test('the 10px header is hit 3px below its box: the hover colour shows there and a click there toggles it', async (t) => {
  const page = await openScenario(t)
  const head = page.locator(HEAD).first()
  // Centre the header so the extended area is well inside the scroller.
  await centreFirstHead(page)
  await page.mouse.move(5, 5)
  const rest = await labelColour(page, false)
  const box = await head.boundingBox()
  assert.ok(Math.abs(box.height - 10) < 0.5)
  const hitX = box.x + box.width / 2
  const hitY = box.y + box.height + 3

  await page.mouse.move(hitX, box.y + box.height / 2)
  const hover = await labelColour(page, true)
  assert.notEqual(hover, rest)
  await page.mouse.move(5, 5)
  assert.equal(await labelColour(page, false), rest)
  await page.mouse.move(hitX, hitY)
  assert.equal(await labelColour(page, true), hover)

  await page.mouse.click(hitX, hitY)
  await waitExpanded(page, 0, false)
  const collapsed = await head.boundingBox()
  for (const side of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(box[side] - collapsed[side]) < 0.5, side)
  await page.mouse.click(hitX, hitY)
  await waitExpanded(page, 0, true)
  assert.equal(await display(await bodyOf(page, 0)), 'contents')
  await assertNoDuplicateIdsOrTitles(page)
})

const visibleFooter = (body) => body.locator('.turn-footer').evaluate((element) => element.getClientRects().length > 0)

test('the transcript story\'s collapsed variant hides its first half-turn with its footer mounted, and the header shows the same body again', async (t) => {
  const page = await openStory(t, harness.browser, harness.baseUrl, 'views/transcript', { variant: 'collapsed' })
  await waitExpanded(page, 0, false)
  assert.equal(await page.locator(HEAD).count(), 3)
  assert.equal(await page.locator('.assistant-turn-body').count(), 3)
  assert.equal(await page.locator(HEAD).nth(1).getAttribute('aria-expanded'), 'true')
  const body = await bodyOf(page, 0)
  assert.equal(await display(body), 'none')
  // The footer stays mounted inside the hidden body and contributes no box.
  assert.equal(await body.locator('.turn-footer').count(), 1)
  assert.equal(await visibleFooter(body), false)
  assert.deepEqual(await duplicateIds(page), [])

  await page.locator(HEAD).first().click()
  await waitExpanded(page, 0, true)
  assert.equal(await display(body), 'contents')
  assert.equal(await visibleFooter(body), true)
  assert.equal(await page.locator(HEAD).count(), 3)
  assert.equal(await page.locator('.assistant-turn-body').count(), 3)
})

test('the transcript story\'s full variant opens with every half-turn expanded and its footer shown', async (t) => {
  const page = await openStory(t, harness.browser, harness.baseUrl, 'views/transcript', { variant: 'full' })
  await page.waitForFunction(() => document.querySelectorAll('.assistant-turn-head').length === 3)
  for (let index = 0; index < 3; index += 1) {
    assert.equal(await page.locator(HEAD).nth(index).getAttribute('aria-expanded'), 'true')
  }
  assert.equal(await visibleFooter(page.locator('.assistant-turn-body').first()), true)
})

for (const [width, height] of [
  [800, 900],
  [480, 820],
]) {
  test(`at ${width}px each half-turn has one full-row header that hides its body, with no horizontal overflow`, async (t) => {
    const page = await openScenario(t, width, height)
    assert.equal(await page.locator(HEAD).count(), 3)
    const list = await page.locator('.entry-list').boundingBox()
    const head = await page.locator(HEAD).first().boundingBox()
    assert.ok(Math.abs(head.width - list.width) < 1)
    await page.locator(HEAD).first().click()
    await waitExpanded(page, 0, false)
    assert.equal(await display(await bodyOf(page, 0)), 'none')
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      0,
    )
    await assertNoDuplicateIdsOrTitles(page)
  })
}
