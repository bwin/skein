// The shell of the real app, for shell*.test.mjs and session-settings.test.mjs:
// the agent menu of the header and the folder of a new draft.

export const TRIGGER = '.header-agent-trigger'

/** Choose an entry of the agent menu by a click; position 0 is the main session. */
export async function pick(page, position) {
  await page.locator(TRIGGER).click()
  await page.locator('.header-agent-option').nth(position).click()
  await page.waitForSelector('.header-agent-pop', { state: 'detached' })
}

/**
 * Once the draft is visible, point it at the fixture folder `orchard`: a folder
 * that exists and has no MCP servers to ask about. Scene setup, once the session
 * list is read.
 */
export async function useOrchard(page) {
  await page.locator('.draft-cwd-bar').waitFor()
  await page.waitForFunction(async () => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    const { sessions, updateDraft } = useSessionsStore.getState()
    const cwd = sessions.find((session) => session.cwd.endsWith('orchard'))?.cwd
    if (cwd) updateDraft({ cwd })
    return Boolean(cwd)
  })
}
