/* global document, NodeFilter, requestAnimationFrame, window */
// Deterministic page set-up for the visual baseline: frozen motion, clock,
// randomness, fonts, and the fixture temp folder path.
export const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 800, height: 1000 },
  { width: 480, height: 900 },
]

const FIXED_TIME = new Date('2026-01-15T12:00:00.000Z')
export const TEMP_PLACEHOLDER = '/fixture-tmp'

const FREEZE_CSS = `*, *::before, *::after {
  animation: none !important; transition: none !important;
  caret-color: transparent !important; scroll-behavior: auto !important;
}`

// Runs before any page script: seeded Math.random, frozen animations.
function initScript(css) {
  let seed = 123456789
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const style = document.createElement('style')
  style.textContent = css
  const attach = () => document.documentElement.appendChild(style)
  if (document.documentElement) attach()
  else document.addEventListener('readystatechange', attach, { once: true })
}

/** A fresh context and page. `issues` collects console errors and API calls. */
export async function openPage(browser, { width, height }, baseUrl, { watchApi = true } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    colorScheme: 'dark',
    locale: 'en-US',
    timezoneId: 'UTC',
  })
  await context.clock.setFixedTime(FIXED_TIME)
  await context.addInitScript(initScript, FREEZE_CSS)
  const page = await context.newPage()
  const issues = []
  page.on('console', (m) => m.type() === 'error' && issues.push(`console: ${m.text()}`))
  page.on('pageerror', (e) => issues.push(`pageerror: ${e.message}`))
  page.on('request', (r) => {
    const url = r.url()
    if (!url.startsWith(baseUrl)) issues.push(`external request: ${url}`)
    else if (watchApi && new URL(url).pathname.startsWith('/api/')) issues.push(`api request: ${url}`)
  })
  return { context, page, issues }
}

/** Replace the fixture temp folder in text and attributes, in both slash styles. */
export function normaliseTempDir(page, tempDir) {
  const variants = [tempDir, tempDir.replaceAll('\\', '/'), tempDir.replaceAll('\\', '\\\\')]
  return page.evaluate(
    ([needles, placeholder]) => {
      const swap = (s) => needles.reduce((acc, n) => acc.split(n).join(placeholder), s)
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const next = swap(n.nodeValue)
        if (next !== n.nodeValue) n.nodeValue = next
      }
      for (const el of document.querySelectorAll('*')) {
        for (const attr of ['aria-label', 'placeholder', 'value']) {
          const v = el.getAttribute(attr)
          if (v && swap(v) !== v) el.setAttribute(attr, swap(v))
        }
      }
    },
    [variants, TEMP_PLACEHOLDER],
  )
}

/** Wait for fonts, then for the DOM to stop changing for several polls. */
export async function settle(page, { maxMs = 12000 } = {}) {
  await page.evaluate(() => document.fonts.ready)
  const start = Date.now()
  let last = ''
  let still = 0
  while (still < 6 && Date.now() - start < maxMs) {
    await page.waitForTimeout(150)
    // HTML, text and every scroll offset: scroll-driven readouts settle late.
    const sig = await page.evaluate(() => {
      let scroll = 0
      for (const el of document.querySelectorAll('*')) scroll += el.scrollTop + el.scrollLeft
      return `${document.body.innerHTML.length}:${document.body.innerText.length}:${document.body.scrollHeight}:${scroll}`
    })
    still = sig === last ? still + 1 : 0
    last = sig
  }
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  )
  await page.evaluate(() => document.fonts.ready)
}

// SVG images animate on their own clock, out of reach of the page's CSS and
// clock: re-load each one with its animations stripped.
async function freezeSvgImages(page) {
  await page.evaluate(async () => {
    const still = '<style>*{animation:none!important;transition:none!important}</style></svg>'
    const images = [...document.images].filter((i) => /svg/i.test(i.src.slice(0, 40)) || /\.svg(\?|$)/.test(i.src))
    await Promise.all(
      images.map(async (img) => {
        const text = await (await fetch(img.src)).text()
        const flat = text.replace(/<animate\w*\b[^>]*\/>|<animate\w*\b[\s\S]*?<\/animate\w*>/g, '')
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(flat.replace(/<\/svg>\s*$/, still))}`
        await img.decode().catch(() => {})
      }),
    )
  })
}

/** Neutralise hover, focus and stray scroll before a screenshot. */
export async function clean(page, tempDir) {
  await freezeSvgImages(page)
  // Under load, scroll-derived state (sticky/stuck flags and their readouts)
  // can be computed in a different order. A scroll event at an unchanged
  // position makes every listener re-measure the settled layout.
  await page.evaluate(async () => {
    const raf = () => new Promise((r) => requestAnimationFrame(r))
    for (let round = 0; round < 3; round += 1) {
      for (const el of document.querySelectorAll('*')) {
        if (el.scrollHeight > el.clientHeight) el.dispatchEvent(new Event('scroll'))
      }
      window.dispatchEvent(new Event('scroll'))
      await raf()
      await raf()
    }
  })
  await page.mouse.move(0, 0)
  // Script-driven (Web Animations API) motion is not covered by the CSS freeze.
  await page.evaluate(() => document.getAnimations().forEach((a) => a.cancel()))
  await normaliseTempDir(page, tempDir)
  await page.waitForTimeout(100)
}
