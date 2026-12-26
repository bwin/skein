/* global document */
// Target list for the visual baseline and how to reach each target's state.
import { openPage, settle, WIDTHS } from './freeze.mjs'

export const safe = (text) => String(text).replace(/[^A-Za-z0-9._-]+/g, '_')

const click = (page, selector) =>
  page.evaluate((s) => document.querySelector(s)?.click(), selector)

async function loadStories(page) {
  return page.evaluate(async () => {
    const { STORIES } = await import('/src/storybook/stories/index.ts')
    return STORIES.map((s) => ({
      level: s.level,
      id: s.id,
      variants: (s.variants ?? []).map((v) => v.id),
      platformAware: Boolean(s.platformAware),
    }))
  })
}

function storyTargets(stories) {
  const out = []
  for (const s of stories) {
    for (const v of s.variants.length ? s.variants : [null]) {
      for (const platform of s.platformAware ? ['web', 'app'] : ['web']) {
        const params = new URLSearchParams({ storybook: '1', embed: `${s.level}/${s.id}` })
        if (v) params.set('v', v)
        if (platform === 'app') params.set('p', 'app')
        const name = ['story', s.level, s.id, v, platform === 'app' ? 'app' : null]
        out.push({
          name: safe(name.filter(Boolean).join('__')),
          kind: 'story',
          fullPage: true,
          route: `/?${params}`,
        })
      }
    }
  }
  return out
}

async function mockTargets(page, base) {
  await page.goto(`${base}/?mock=1`)
  await settle(page)
  const ids = await page.evaluate(() =>
    [...document.querySelectorAll('button[data-scenario]')].map((b) => b.dataset.scenario),
  )
  const out = []
  for (const scenario of ids) {
    await click(page, `button[data-scenario="${scenario}"]`)
    await page.waitForTimeout(150)
    const views = await page.evaluate(() =>
      [...document.querySelectorAll('[data-view]')].map((b) => b.dataset.view),
    )
    for (const view of views.length ? views : [null]) {
      out.push({
        name: safe(['mock', scenario, view].filter(Boolean).join('__')),
        kind: view ? 'mock-view' : 'mock-scenario',
        route: '/?mock=1',
        scenario,
        view,
      })
    }
  }
  return out
}

function sessionTargets(sessions) {
  const out = []
  for (const s of sessions) {
    const name = safe(`session__${s.label}`)
    out.push({ name, kind: 'session-main', route: `/?session=${s.id}`, sessionId: s.id, fixture: true })
    if (s.label === 'subagents') {
      for (const index of [0, 1]) {
        out.push({
          name: `${name}__subagent${index + 1}`,
          kind: 'session-subagent',
          route: `/?session=${s.id}`,
          sessionId: s.id,
          subagentIndex: index,
          fixture: true,
        })
      }
    }
  }
  return out
}

/** The ordered target list, enumerated from the running app. */
export async function enumerateTargets(browser, base, sessions) {
  const { context, page } = await openPage(browser, WIDTHS[0], base)
  try {
    await page.goto(`${base}/`)
    await settle(page)
    const stories = await loadStories(page)
    const draft = { name: 'draft', kind: 'draft', route: '/', fixture: true }
    const targets = [...storyTargets(stories), ...(await mockTargets(page, base)), draft, ...sessionTargets(sessions)]
    const names = new Set()
    for (const t of targets) {
      if (names.has(t.name)) throw new Error(`duplicate target name ${t.name}`)
      names.add(t.name)
    }
    return targets
  } finally {
    await context.close()
  }
}

/** Drive an opened page into the target's state. */
export async function prepare(page, target) {
  if (target.kind === 'mock-scenario' || target.kind === 'mock-view') {
    await click(page, `button[data-scenario="${target.scenario}"]`)
    await page.waitForTimeout(150)
    if (target.view) await click(page, `[data-view="${target.view}"]`)
  }
  if (target.kind === 'session-subagent') await openSubagent(page, target.subagentIndex)
}

// Wide layouts show the crew rail; narrow ones only the header selector.
async function openSubagent(page, index) {
  await page.waitForSelector('.crew-card:not(.crew-main), .header-agent-trigger', {
    state: 'attached',
    timeout: 15000,
  })
  const opened = await page.evaluate((i) => {
    const card = document.querySelectorAll('.crew-card:not(.crew-main)')[i]
    if (!card || card.offsetParent === null) return false
    card.click()
    return true
  }, index)
  if (!opened) {
    await click(page, '.header-agent-trigger')
    await page.waitForSelector('.header-agent-option', { timeout: 5000 })
    await page.evaluate((i) => document.querySelectorAll('.header-agent-option')[i + 1].click(), index)
  }
  await page.waitForTimeout(300)
}
