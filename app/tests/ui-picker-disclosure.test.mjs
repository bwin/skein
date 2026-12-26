// Decision 51a: a row the reader opens or closes at the end of a transcript stays
// where it is, and new content is still followed within 80px of the end.
// The tool row, the assistant turn and the compaction seam's details are the
// production components; the story sizes their bodies so each case is exact.
import test from 'node:test'
import assert from 'node:assert/strict'
import { startUiHarness } from './helpers/ui-harness.mjs'
import { openFollow } from './ui-picker-scroller.mjs'

const INPUTS = ['mouse', 'Enter', 'Space']
/** A story block on the hook; production ToolRow; production CompactionSeam details. */
const HEADS = ['hook head', 'tool head', 'seam head']

const same = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) <= 0.5, `${message}: ${expected} -> ${actual}`)
const between = (value, low, high, message) =>
  assert.ok(value >= low && value < high, `${message}: ${value}px from the end`)

/**
 * Runs in the page: a message every other frame, before the press on `head`
 * and during the 30 frames after it. Returns how far the head moved, per frame.
 */
async function pressWhileStreaming(head) {
  const add = document.querySelector('[data-demo="add message"]')
  const frame = () => new Promise(requestAnimationFrame)
  for (let count = 0; count < 6; count += 1) {
    if (count % 2 === 0) add.click()
    await frame()
  }
  const start = head.getBoundingClientRect().top
  head.click()
  const tops = new Set()
  for (let count = 0; count < 30; count += 1) {
    if (count % 2 === 0) add.click()
    await frame()
    tops.add(head.getBoundingClientRect().top)
  }
  return [...tops].map((top) => top - start)
}

test('disclosures at the end of a transcript', async (t) => {
  const harness = await startUiHarness(t, 'storybook')
  t.after(() => harness.close())

  for (const input of INPUTS) {
    await t.test(`${input}: a short row stays, opened and closed, and following goes on`, async (t) => {
      const { act, press, rowTop, distance } = await openFollow(t, harness)
      await act('finish tool')
      for (const head of HEADS) {
        const before = await rowTop(head)
        await press(head, input)
        same(await rowTop(head), before, `${head} opened`)
        between(await distance(), 20, 80, head)
        await press(head, input)
        same(await rowTop(head), before, `${head} closed`)
        await press(head, input)
        await act('add message')
        between(await distance(), 0, 2, `a message after ${head}`)
        await press(head, input)
        between(await distance(), 0, 2, `${head} closed at the end`)
        // The browser gave up some offset for that close and must not take it back.
        const closed = await rowTop(head)
        await press(head, input)
        same(await rowTop(head), closed, `${head} opened again at the end`)
        await press(head, input)
      }
    })

    await t.test(`${input}: a tall row stays, and following stops until the reader is back`, async (t) => {
      const { act, press, rowTop, distance, scrollTo } = await openFollow(t, harness)
      await act('finish tool')
      await act('tall bodies')
      for (const head of HEADS) {
        const before = await rowTop(head)
        await press(head, input)
        same(await rowTop(head), before, `${head} opened`)
        between(await distance(), 80, 400, head)
        await act('add message')
        same(await rowTop(head), before, `a message after ${head}`)
        await scrollTo(0)
        await act('add message')
        between(await distance(), 0, 2, `${head}, back at the end`)
        await press(head, input)
        await scrollTo(0)
      }
    })
  }

  await t.test('closing the tall row again brings the end back, and following', async (t) => {
    const { act, press, rowTop, distance } = await openFollow(t, harness)
    await act('tall bodies')
    const before = await rowTop('hook head')
    await press('hook head')
    await press('hook head')
    same(await rowTop('hook head'), before, 'opened and closed')
    await act('add message')
    between(await distance(), 0, 2, 'a message')
  })

  await t.test('late content inside the opened row does not move it', async (t) => {
    for (const head of HEADS) {
      const { act, press, rowTop, distance, page } = await openFollow(t, harness)
      await act('finish tool')
      const before = await rowTop(head)
      await press(head)
      const opened = await distance()
      await act('load previews')
      same(await rowTop(head), before, `${head}, preview loaded`)
      assert.ok((await distance()) > opened + 20, 'the preview took height')
      const near = (await distance()) < 80
      await act('add message')
      if (near) between(await distance(), 0, 2, `a message after ${head}`)
      else same(await rowTop(head), before, `a message after ${head}`)
      await page.close()
    }
  })

  await t.test('a running tool: opening shows its running line, its result does not move it', async (t) => {
    const { act, press, rowTop, distance } = await openFollow(t, harness)
    await press('tool head')
    between(await distance(), 20, 80, 'the "result running" line')
    await act('add message')
    between(await distance(), 0, 2, 'the very next message is followed')
    const before = await rowTop('tool head')
    await act('finish tool')
    same(await rowTop('tool head'), before, 'the result arrived')
    // The story's 30px result body takes the place of the 25px running line: the
    // end moves 5px out (measured at 1440, 800 and 480), above the 0-2px of the end.
    between(await distance(), 4, 80, 'the result')
    await act('add message')
    between(await distance(), 0, 2, 'and the message after it')
  })

  await t.test('late content that puts the end out of reach stops the following', async (t) => {
    const { act, press, rowTop, distance } = await openFollow(t, harness)
    await act('tall bodies')
    await press('tool head')
    const before = await rowTop('tool head')
    await act('finish tool')
    between(await distance(), 80, 400, 'a long result')
    await act('add message')
    same(await rowTop('tool head'), before, 'a message after it')
  })

  await t.test('height lost before late content arrives is not taken back', async (t) => {
    // Each of these made the browser scroll back by the height of the closed turn.
    for (const [head, arrival, first] of [
      ['tool head', 'finish tool', []],
      ['hook head', 'load previews', ['load message image']],
    ]) {
      const { act, press, rowTop, page } = await openFollow(t, harness)
      await press(head)
      for (const name of first) await act(name)
      await press('turn head')
      const before = await rowTop(head)
      await act(arrival)
      same(await rowTop(head), before, `${head}, then ${arrival}`)
      await page.close()
    }
  })

  await t.test('content elsewhere is followed while a row is open', async (t) => {
    const { act, actTogether, press, distance, trigger, settle } = await openFollow(t, harness)
    await press('hook head')
    await act('load message image')
    between(await distance(), 0, 2, 'a late image in another message')
    await actTogether('load previews', 'add message')
    between(await distance(), 0, 2, 'a preview and a message in one frame')
    await press('tool head')
    between(await distance(), 20, 80, 'another row')
    await trigger('scroller').evaluate((element) => {
      element.style.height = '350px'
    })
    await settle()
    if ((await distance()) > 2) assert.fail('a resized pane')
  })

  await t.test('a turn the reader opened again: replies inside it are followed', async (t) => {
    for (const input of INPUTS) {
      const { act, press, rowTop, distance, page } = await openFollow(t, harness)
      await press('turn head', input)
      const before = await rowTop('turn head')
      await press('turn head', input)
      same(await rowTop('turn head'), before, 'opened again')
      between(await distance(), 20, 80, 'one reply')
      await act('add reply')
      between(await distance(), 0, 2, 'a reply')
      await act('add reply')
      between(await distance(), 0, 2, 'another reply')
      await page.close()
    }
  })

  await t.test('opening while messages stream in', async (t) => {
    const { press, actTogether, rowTop, distance, act, trigger } = await openFollow(t, harness)
    const before = await rowTop('hook head')
    await actTogether('hook head', 'add message')
    assert.ok((await rowTop('hook head')) < before, 'a short row: the message is followed')
    between(await distance(), 0, 2, 'the message')
    await press('hook head')
    await act('tall bodies')

    const moved = await trigger('seam head').evaluate(pressWhileStreaming)
    t.diagnostic(`moved by ${moved.join(', ')}`)
    assert.deepEqual(moved, [0], 'a tall row never moves')
    assert.ok((await distance()) > 200)
  })

  await t.test('closing a row the reader had scrolled into: its anchor wins', async (t) => {
    for (const input of INPUTS) {
      const { act, press, distance, trigger, scrollTo, page } = await openFollow(t, harness)
      const blockTop = () =>
        trigger('hook head').evaluate((head) => head.parentElement.getBoundingClientRect().top)
      const belowRow = () =>
        trigger('scroller').evaluate((element) => {
          const row = element.querySelector('[data-demo="hook head"]').parentElement
          const end = element.scrollHeight - element.scrollTop + element.getBoundingClientRect().top
          return end - row.getBoundingClientRect().top - element.clientHeight
        })
      // Enough below the closed row that its anchor leaves the end a little away.
      while ((await belowRow()) < 20) await act('add message')
      await act('tall bodies')
      await press('hook head', input)
      await scrollTo(0)
      const scrollport = await trigger('scroller').evaluate(
        (element) => element.getBoundingClientRect().top + element.clientTop,
      )
      assert.ok((await blockTop()) < scrollport, 'the block starts above the view')
      // The open head is sticky, so the mouse reaches it too.
      await press('hook head', input)
      same(await blockTop(), scrollport, 'anchored')
      between(await distance(), 1, 80, 'the anchor')
      await act('add message')
      between(await distance(), 0, 2, 'a message')
      await page.close()
    }
  })

  await t.test('the browser keeps the place of a reader further up, not of one at the end', async (t) => {
    const { rowTop, settle, trigger, scrollTo } = await openFollow(t, harness)
    const anchoring = () => trigger('scroller').evaluate((element) => element.style.overflowAnchor)
    assert.equal(await anchoring(), 'none')
    await scrollTo(100)
    assert.equal(await anchoring(), '')
    const before = await rowTop('hook head')
    await trigger('lines').evaluate((element) => {
      element.firstElementChild.style.height = '200px'
    })
    await settle()
    same(await rowTop('hook head'), before, 'the first line grew above the view')
  })

  await t.test('a reader further up is left alone', async (t) => {
    const { act, press, rowTop, scrollTo } = await openFollow(t, harness)
    await scrollTo(100)
    const before = await rowTop('hook head')
    await press('hook head')
    await act('add message')
    await act('load previews')
    same(await rowTop('hook head'), before, 'opened')
  })
})
