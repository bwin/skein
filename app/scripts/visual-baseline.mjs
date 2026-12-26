// Visual baseline: capture every storybook story variant, mock scenario/view,
// the draft and each fixture session (main and subagent panes) at three
// widths, and compare two captures pixel by pixel.
//
//   npm run baseline:capture -- <name>     writes .visual-baseline/<name>/
//   npm run baseline:diff -- <a> <b>       exits 1 when anything differs
//   Each shot is loaded until two consecutive loads are pixel-identical (max 5).
//   Shots that needed more than two loads are listed as retried, and shots
//   that never agreed as unstable, in issues.json and the output.
//   BASELINE_ONLY=<regex> limits a capture to matching targets (debugging).
//
// Layout: <name>/<width>/<target>.png, <name>/targets.json, <name>/issues.json.
// Viewports: 1440x900, 800x1000, 480x900 at 1x. App routes (draft, session,
// mock) are captured as the viewport, since the shell fills it and scrolls
// inside; storybook embeds are captured full-page, since they flow with their
// content. Everything is served by the fixture server (stub CLI, no model).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { startFixtureServer } from './serve-fixture.mjs'
import { countDiff, diffCaptures } from './visual-baseline/diff.mjs'
import { clean, openPage, settle, WIDTHS } from './visual-baseline/freeze.mjs'
import { enumerateTargets, prepare } from './visual-baseline/targets.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.visual-baseline')
const MAX_LOADS = 5
const CONCURRENCY = Number(process.env.BASELINE_CONCURRENCY) || 4
// Software raster, no LCD text or hinting, fixed colour profile: removes GPU and
// tiling differences between runs in blurred glows.
// No partial raster: with it, the anti-aliased corners of rounded borders on
// composited scrollers came out ±1 per channel depending on load timing (a
// per-load state that later screenshots and repaints kept; layout and layers
// were identical). Measured: this flag alone makes every load identical.
// Likely mechanism: a tile invalidated during load is re-rastered only in its
// dirty rect over the previous pixels; now every tile is rastered whole.
const CHROMIUM_ARGS = [
  '--disable-gpu',
  '--disable-lcd-text',
  '--font-render-hinting=none',
  '--force-color-profile=srgb',
  '--disable-gpu-rasterization',
  '--disable-partial-raster',
]

async function loadShot(browser, fixture, target, viewport) {
  const { context, page, issues } = await openPage(browser, viewport, fixture.url.replace(/\/$/, ''), {
    watchApi: !target.fixture,
  })
  try {
    await page.goto(new URL(target.route, fixture.url).href)
    await settle(page)
    await prepare(page, target)
    await settle(page)
    await clean(page, fixture.tempDir)
    const buffer = await page.screenshot({
      fullPage: Boolean(target.fullPage),
      animations: 'disabled',
      caret: 'hide',
    })
    return { buffer, issues }
  } finally {
    await context.close()
  }
}

// Loads the target until two consecutive loads agree pixel for pixel (threshold 0),
// at most MAX_LOADS times. Returns the kept shot, the loads it took and, when no
// pair agreed, the pixel counts of each consecutive pair (null = size mismatch).
async function captureStable(browser, fixture, target, viewport) {
  const issues = []
  const pairs = []
  let previous = await loadShot(browser, fixture, target, viewport)
  issues.push(...previous.issues)
  for (let load = 2; load <= MAX_LOADS; load += 1) {
    const next = await loadShot(browser, fixture, target, viewport)
    issues.push(...next.issues)
    const count = countDiff(previous.buffer, next.buffer)
    previous = next
    if (count === 0) return { buffer: next.buffer, issues, loads: load, pairs: null }
    pairs.push(count)
  }
  return { buffer: previous.buffer, issues, loads: MAX_LOADS, pairs }
}

async function captureOne(browser, fixture, target, viewport, outDir) {
  const { buffer, issues, loads, pairs } = await captureStable(browser, fixture, target, viewport)
  const dir = path.join(outDir, String(viewport.width))
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, `${target.name}.png`), buffer)
  return { issues, loads, pairs }
}

async function runPool(jobs, worker) {
  const queue = [...jobs]
  const results = []
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) results.push(await worker(job))
    }),
  )
  return results
}

async function capture(name) {
  const outDir = path.join(ROOT, name)
  fs.rmSync(outDir, { recursive: true, force: true })
  fs.mkdirSync(outDir, { recursive: true })
  const started = Date.now()
  let fixture
  let browser
  try {
    fixture = await startFixtureServer()
    browser = await chromium.launch({ args: CHROMIUM_ARGS })
    const base = fixture.url.replace(/\/$/, '')
    let targets = await enumerateTargets(browser, base, fixture.sessions)
    // Debug aid: BASELINE_ONLY=<regex> captures only matching target names.
    if (process.env.BASELINE_ONLY) targets = targets.filter((t) => new RegExp(process.env.BASELINE_ONLY).test(t.name))
    fs.writeFileSync(path.join(outDir, 'targets.json'), JSON.stringify(targets, null, 2) + '\n')
    const jobs = targets.flatMap((target) => WIDTHS.map((viewport) => ({ target, viewport })))
    const issues = {}
    const failures = []
    const unstable = {}
    // Shots whose first two loads differed: a deterministic page needs exactly two.
    const retried = {}
    await runPool(jobs, async ({ target, viewport }) => {
      const key = `${viewport.width}/${target.name}`
      try {
        const { issues: found, loads, pairs } = await captureOne(browser, fixture, target, viewport, outDir)
        if (found.length) issues[key] = [...new Set(found)]
        if (pairs) unstable[key] = pairs
        else if (loads > 2) retried[key] = loads
      } catch (error) {
        failures.push(`${key}: ${error.message.split('\n')[0]}`)
      }
    })
    const report = { issues, failures, retried, unstable }
    fs.writeFileSync(path.join(outDir, 'issues.json'), JSON.stringify(report, null, 2) + '\n')
    const kinds = {}
    for (const t of targets) kinds[t.kind] = (kinds[t.kind] ?? 0) + 1
    console.log(`targets: ${targets.length} (${JSON.stringify(kinds)}) x ${WIDTHS.length} widths = ${jobs.length} shots`)
    console.log(`pages with console errors or api/external requests: ${Object.keys(issues).length}`)
    console.log(`retried (first two loads differed): ${Object.keys(retried).length}`)
    for (const [key, loads] of Object.entries(retried)) console.log(`  ${key}: agreed after ${loads} loads`)
    console.log(`unstable (no two consecutive loads agreed in ${MAX_LOADS}): ${Object.keys(unstable).length}`)
    for (const [key, pairs] of Object.entries(unstable)) console.log(`  ${key}: pair px ${pairs.join(', ')}`)
    for (const failure of failures) console.log(`FAILED ${failure}`)
    console.log(`written: ${outDir} in ${((Date.now() - started) / 1000).toFixed(0)}s`)
    process.exitCode = failures.length ? 1 : 0
  } finally {
    if (browser) await browser.close().catch(() => {})
    if (fixture) await fixture.stop().catch(() => {})
  }
}

const [command, ...args] = process.argv.slice(2)
try {
  if (command === 'capture' && args.length === 1) await capture(args[0])
  else if (command === 'diff' && args.length === 2) {
    process.exitCode = diffCaptures(ROOT, args[0], args[1]) ? 0 : 1
  } else {
    console.error('Usage: visual-baseline.mjs capture <name> | diff <a> <b>')
    process.exitCode = 2
  }
} catch (error) {
  console.error(error)
  process.exitCode = 1
}
