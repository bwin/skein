// useStickToBottom in a real scroller. The decision rule is unit-tested in
// src/ui/follow-end.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { startUiHarness } from './helpers/ui-harness.mjs'
import { openFollow } from './ui-picker-scroller.mjs'

test('stick to bottom', async (t) => {
  const harness = await startUiHarness(t, 'storybook')
  t.after(() => harness.close())

  await t.test('starts at the end and follows content that grows or shrinks', async (t) => {
    const { act, distance, top } = await openFollow(t, harness)
    assert.ok((await top()) > 0)
    for (const name of ['', 'add lines', 'grow block', 'shrink block', 'remove lines', 'remove lines']) {
      if (name) await act(name)
      assert.ok((await distance()) <= 1, `${name || 'start'}: ${await distance()}px from the end`)
    }
  })

  await t.test('stops when the reader scrolls up, resumes within 80px', async (t) => {
    const { act, distance, top, wheel, scrollTo } = await openFollow(t, harness)
    await wheel(-300)
    const read = await top()
    for (const name of ['add lines', 'grow block', 'add lines']) {
      await act(name)
      assert.equal(await top(), read, `${name} leaves the reader alone`)
    }
    await scrollTo(120)
    await act('add lines')
    assert.ok((await distance()) > 100, 'not close enough')
    await scrollTo(79)
    await act('grow block')
    assert.ok((await distance()) <= 1, 'follows again')
    await scrollTo(80)
    await act('grow block')
    assert.ok((await distance()) > 300, '80px is outside')
  })

  await t.test('content that shrinks under a reader puts them at the end, and follows', async (t) => {
    const { act, distance, scrollTo } = await openFollow(t, harness)
    await act('grow block')
    await scrollTo(200)
    await act('shrink block')
    assert.ok((await distance()) <= 1)
    await act('add lines')
    assert.ok((await distance()) <= 1)
  })

  await t.test('other content starts at its end, also for a reader who had scrolled up', async (t) => {
    const { act, distance, scrollTo } = await openFollow(t, harness)
    await scrollTo(400)
    await act('switch content')
    assert.ok((await distance()) <= 1)
    await act('add lines')
    assert.ok((await distance()) <= 1)
  })

  await t.test('a hidden pane keeps its place, or catches up if it was at the end', async (t) => {
    const { act, distance, top, scrollTo } = await openFollow(t, harness)
    await act('hide')
    await act('add lines')
    await act('show')
    assert.ok((await distance()) <= 1, 'caught up')
    await scrollTo(400)
    const read = await top()
    await act('hide')
    await act('add lines')
    await act('show')
    assert.equal(await top(), read)
    await act('add lines')
    assert.equal(await top(), read, 'still not following')
  })

  await t.test('the scroller itself changes height', async (t) => {
    const { trigger, settle, distance } = await openFollow(t, harness)
    for (const height of [120, 400, 200]) {
      await trigger('scroller').evaluate((element, value) => {
        element.style.height = `${value}px`
      }, height)
      await settle()
      assert.ok((await distance()) <= 1, `at ${height}px`)
    }
  })

  await t.test('fast growth never drops the follow', async (t) => {
    const { trigger, distance, settle } = await openFollow(t, harness)
    // Grow by more than the threshold once per frame, in a task after the frame:
    // between the follow's scroll and the scroll event of the next frame, so
    // that scroll events see content that was not followed yet.
    const missed = await trigger('scroller').evaluate(async (element) => {
      let events = 0
      const seen = () => {
        if (element.scrollHeight - element.scrollTop - element.clientHeight >= 80) events += 1
      }
      const task = () =>
        new Promise((done) => {
          const channel = new MessageChannel()
          channel.port1.onmessage = () => done()
          channel.port2.postMessage(null)
        })
      element.addEventListener('scroll', seen, { capture: true })
      const block = element.lastElementChild
      for (let step = 1; step <= 30; step += 1) {
        await new Promise(requestAnimationFrame)
        await task()
        block.style.height = `${60 + step * 150}px`
      }
      element.removeEventListener('scroll', seen, { capture: true })
      return events
    })
    t.diagnostic(`${missed} scroll events saw 80px or more of new content`)
    assert.ok(missed > 0, 'the case occurred')
    await settle()
    assert.ok((await distance()) <= 1)
  })

  await t.test('its own measuring moves nothing', async (t) => {
    const { trigger, act, scrollTo } = await openFollow(t, harness)
    await scrollTo(300)
    const watch = () =>
      trigger('scroller').evaluate(async (element) => {
        let events = 0
        const count = () => (events += 1)
        const start = element.scrollTop
        element.addEventListener('scroll', count)
        for (let frame = 0; frame < 20; frame += 1) await new Promise(requestAnimationFrame)
        element.removeEventListener('scroll', count)
        return { events, moved: element.scrollTop - start }
      })
    assert.deepEqual(await watch(), { events: 0, moved: 0 }, 'a reader in the middle')
    await scrollTo(0)
    await act('add lines')
    assert.deepEqual(await watch(), { events: 0, moved: 0 }, 'following')
  })

  await t.test('mounts again at the end and leaves no listener behind', async (t) => {
    const { act, distance, listeners, trigger, scrollTo } = await openFollow(t, harness)
    const start = await listeners()
    await scrollTo(400)
    await act('unmount')
    assert.equal(await trigger('scroller').count(), 0)
    const unmounted = await listeners()
    await act('mount')
    assert.ok((await distance()) <= 1)
    assert.deepEqual(await listeners(), start)
    await act('unmount')
    assert.deepEqual(await listeners(), unmounted)
  })
})
