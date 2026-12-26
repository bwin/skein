// Open a mock gallery scenario or a storybook story, watched like every page
// (see page-watch.mjs) and also failing on any API or outside request: mocks
// and stories are inert. `base` is the served app: `harness.baseUrl` from
// startUiHarness or `fixture.url` from the fixture server.
//
//   const page = await openMock(t, browser, base, 'minimap-combined', { view: 'mixed' })
//   const page = await openStory(t, browser, base, 'controls/ui-follow-end', { variant: 'wide' })
//
// Both return as soon as the scenario or story is mounted. A test that needs a
// later state (a group opened on entry, a measured minimap) waits for it itself,
// by a condition and not by a timer.
import { openPage } from './page-watch.mjs'

/** The gallery at `?mock=1&scenario=…[&view=…]`; options as for `openPage`. */
export async function openMock(t, browser, base, scenario, { view, ...options } = {}) {
  const url = new URL('/', base)
  url.search = new URLSearchParams({ mock: '1', scenario, ...(view ? { view } : {}) }).toString()
  const page = await openPage(t, browser, url.href, { offline: true, ...options })
  await page.locator(`.mock-gallery[data-scenario="${scenario}"]`).waitFor()
  if (view) await page.locator(`[data-view="${view}"][aria-selected="true"]`).waitFor()
  return page
}

/**
 * One story alone, at `?storybook=1&embed=<level>/<id>[&v=<variant>]`;
 * options as for `openPage`. Fails when the storybook does not know the story.
 */
export async function openStory(t, browser, base, embed, { variant, ...options } = {}) {
  const url = new URL('/', base)
  url.search = new URLSearchParams({ storybook: '1', embed, ...(variant ? { v: variant } : {}) }).toString()
  const page = await openPage(t, browser, url.href, { offline: true, ...options })
  const found = await page.locator('.sb-embed .sb-live, .sb-embed-missing').first()
  await found.waitFor()
  if (await page.locator('.sb-embed-missing').count()) throw new Error(`no story "${embed}"`)
  return page
}
