// The fixture server (stub CLI, temporary copies of the fixture sessions and
// uploads) and one headless Chromium for a whole test file. Call it once at the
// top of the file; its fields are filled before the first test runs:
//
//   const ui = useFixtureBrowser()
//   test('…', async (t) => {
//     const page = await openPage(t, ui.browser, ui.fixture.url)
//   })
//
// `ui.fixture` is the object `startFixtureServer()` returns, passed through
// whole (url, tempDir, stubLogPath, sessions, …).
import { after, before } from 'node:test'
import { chromium } from 'playwright'
import { startFixtureServer } from '../../scripts/serve-fixture.mjs'
import { assertChromiumInstalled } from './ui-harness.mjs'

export function useFixtureBrowser() {
  const ui = { fixture: null, browser: null }
  before(async () => {
    assertChromiumInstalled()
    ui.fixture = await startFixtureServer()
    ui.browser = await chromium.launch()
  })
  // Also when the launch failed: the server and its stub processes stop.
  after(async () => {
    try {
      await ui.browser?.close()
    } finally {
      await ui.fixture?.stop()
    }
  })
  return ui
}
