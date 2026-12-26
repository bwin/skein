// A folded tool group shows its pinned (failed or denied) rows and hides the
// others, all in one row tree: the rows are the same elements in both states and
// keep their own open state. The mixed view of the thinking playground scenario.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { startUiHarness } from './helpers/ui-harness.mjs'
import { openMock } from './helpers/gallery.mjs'

let harness
before(async () => {
  harness = await startUiHarness({ diagnostic() {} }, 'mock gallery')
  // Vite transforms the app on the first load; pay that once here, not in a test's 15 s.
  await (await harness.browser.newPage()).goto(`${harness.baseUrl}?mock=1`, { timeout: 120_000, waitUntil: 'networkidle' })
})
after(() => harness?.close())

const display = (locator) => locator.evaluate((element) => getComputedStyle(element).display)

function waitForGroupOpen(page, open) {
  return page.waitForFunction(
    (expected) => document.querySelector('.tool-group')?.getAttribute('data-block-open') === expected,
    open,
  )
}

/** The three rows still carry the marks `markRows` put on them, each exactly once. */
const sameRows = (page) =>
  page.evaluate(() =>
    ['read', 'grep', 'write'].map((mark) => {
      const marked = document.querySelectorAll(`.tool-group [data-probe-row="${mark}"]`)
      return marked.length === 1 && marked[0].matches('.tool-row')
    }),
  )

async function openFolded(t, width) {
  const page = await openMock(t, harness.browser, harness.baseUrl, 'thinking-playground', { width })
  const mixedTab = page.locator('[data-view="mixed"]')
  assert.equal(await mixedTab.getAttribute('id'), 'mock-tab-thinking-playground-mixed')
  await mixedTab.click()
  await page.waitForFunction(() => document.querySelectorAll('.tool-group').length === 2)
  const group = page.locator('.tool-group').first()
  // The mixed fixture stages its sticky-stack demo by opening every header after
  // mount. Wait for that pass, then fold the group through the real disclosure
  // so the test starts from the product default.
  await page.waitForFunction(() => {
    const readout = document.querySelector('.mock-playground-last')
    return readout !== null && readout.textContent !== 'idle'
  })
  if ((await group.getAttribute('data-block-open')) === 'true') {
    await group.locator('.tool-group-head').click()
    await waitForGroupOpen(page, 'false')
  }
  // Mark each row element: a mark is gone if its row mounts again.
  await page.evaluate(() => {
    const rows = document.querySelector('.tool-group').querySelectorAll('.tool-row')
    ;['read', 'grep', 'write'].forEach((mark, index) => rows[index].setAttribute('data-probe-row', mark))
  })
  return { page, group }
}

for (const width of [1440, 800, 480]) {
  test(`at ${width}px a tool group keeps the same three row elements and the failed row's open state across group toggles`, async (t) => {
    const { page, group } = await openFolded(t, width)
    const groupHead = group.locator('.tool-group-head')
    const failedRow = group.locator('.tool-row.has-error')
    const pinnedRows = group.locator('.tool-row[data-pinned="true"]')
    const readRow = group.locator('.tool-row').nth(0)
    const pinnedHead = group.locator('.tool-group-pinned-head')
    const failedOpen = async () => {
      assert.equal(await failedRow.getAttribute('data-block-open'), 'true')
      assert.equal(await failedRow.locator('.tool-expanded').isVisible(), true)
    }
    const folded = async () => {
      assert.equal(await group.getAttribute('data-block-open'), 'false')
      assert.equal(await groupHead.getAttribute('aria-expanded'), 'false')
      assert.equal(await pinnedRows.nth(0).isVisible(), true)
      assert.equal(await pinnedRows.nth(1).isVisible(), true)
      assert.equal(await display(readRow), 'none')
      assert.equal(await pinnedHead.count(), 1)
      assert.equal(await pinnedHead.isVisible(), true)
    }

    // Folded: one row tree only (Read, failed Grep, denied Write); the old pinned
    // duplicate produced five rows and a .tool-group-pinned wrapper.
    await folded()
    assert.equal(await groupHead.getAttribute('data-block-head'), 'tool-group')
    assert.deepEqual(await group.locator('.tool-row .tool-name').allTextContents(), ['Read', 'Grep', 'Write'])
    assert.equal(await group.locator('.tool-row').count(), 3)
    assert.equal(await pinnedRows.count(), 2)
    assert.equal(await group.locator('.tool-group-pinned').count(), 0)
    assert.equal(await readRow.locator('.tool-name').textContent(), 'Read')
    assert.equal(await readRow.getAttribute('data-pinned'), null)

    // Open the failed Grep row while the group stays folded.
    assert.equal(await failedRow.count(), 1)
    assert.equal(await failedRow.locator('.tool-name').textContent(), 'Grep')
    await failedRow.locator('.tool-head').click()
    await page.waitForFunction(
      () => document.querySelector('.tool-group .tool-row.has-error')?.getAttribute('data-block-open') === 'true',
    )
    await failedOpen()

    // Open the group: the same row elements, the Grep row still open, all shown.
    await groupHead.click()
    await waitForGroupOpen(page, 'true')
    assert.equal(await groupHead.getAttribute('aria-expanded'), 'true')
    await failedOpen()
    assert.deepEqual(await sameRows(page), [true, true, true])
    assert.equal(await group.locator('.tool-row').count(), 3)
    assert.equal(await group.locator('.tool-group-pinned').count(), 0)
    for (const index of [0, 1, 2]) assert.equal(await group.locator('.tool-row').nth(index).isVisible(), true)
    assert.equal(await pinnedHead.count(), 0)

    // Fold again: the open Grep row survives, the pinned rows stay, Read hides.
    await groupHead.click()
    await waitForGroupOpen(page, 'false')
    await failedOpen()
    await folded()
    assert.deepEqual(await sameRows(page), [true, true, true])

    // One more full cycle: the rows and their state are stable, not a one-off render.
    await groupHead.click()
    await waitForGroupOpen(page, 'true')
    assert.equal(await group.locator('.tool-row').count(), 3)
    await failedOpen()
    await groupHead.click()
    await waitForGroupOpen(page, 'false')
    await failedOpen()
    assert.equal(await display(readRow), 'none')
    assert.deepEqual(await sameRows(page), [true, true, true])
  })
}
