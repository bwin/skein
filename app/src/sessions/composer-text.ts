// What the composer keeps between visits: its unsent text per session, and the
// folder the last session was created in.
import { create } from 'zustand'
import { draftKey, readItem, removeItem, STORAGE_KEYS, writeItem } from '../storage'

/**
 * The scope of a draft, which has no session id yet. It is part of a stored key
 * (`skein.draft.v1.__new__`), so it must not change.
 */
export const DRAFT_SCOPE = '__new__'

/** Composer text restored per scope: the session id, or `DRAFT_SCOPE`. */
export function readComposerDraft(scope: string): string {
  if (!scope) return ''
  return readItem(draftKey(scope)) ?? ''
}

/** Passing an empty string removes the key instead of storing whitespace. */
export function writeComposerDraft(scope: string, text: string) {
  if (!scope) return
  // A failed write is fine: the in-memory draft still works.
  if (text.length === 0) removeItem(draftKey(scope))
  else writeItem(draftKey(scope), text)
}

/** The unsent text of one scope on this page. */
interface PromptText {
  /**
   * Names this prompt. It goes along when a draft becomes a session, and the
   * next prompt of the same scope has another one, so the answer to a send that
   * took long still finds the text it belongs to, or nothing.
   */
  id: number
  text: string
  /** What storage has for it. */
  saved: string
}

export const useComposerTexts = create<{ texts: Record<string, PromptText> }>(
  () => ({ texts: {} }),
)

const SAVE_DELAY = 300

let lastId = 0
const timers = new Map<string, ReturnType<typeof setTimeout>>()

/** The prompt of a scope as this page has it; undefined until it was opened. */
export const textOf = (scope: string): PromptText | undefined =>
  useComposerTexts.getState().texts[scope]

function putText(scope: string, entry: PromptText | null): void {
  const texts = { ...useComposerTexts.getState().texts }
  if (entry) texts[scope] = entry
  else delete texts[scope]
  useComposerTexts.setState({ texts })
}

/** Store the text now, if it has changed. */
function saveText(scope: string): void {
  clearTimeout(timers.get(scope))
  timers.delete(scope)
  const entry = textOf(scope)
  if (!entry || entry.text === entry.saved) return
  writeComposerDraft(scope, entry.text)
  putText(scope, { ...entry, saved: readComposerDraft(scope) })
}

/** The page is going away: store what was typed in the last moments. */
export function saveTexts(): void {
  for (const scope of [...timers.keys()]) saveText(scope)
}

/**
 * The prompt of a scope, read from storage when its composer opens. One that
 * this page already has stays, unless another tab has changed the stored text.
 */
export function openText(scope: string): PromptText {
  const stored = readComposerDraft(scope)
  const known = textOf(scope)
  if (known && (timers.has(scope) || known.saved === stored)) return known
  lastId += 1
  const entry = { id: lastId, text: stored, saved: stored }
  putText(scope, entry)
  return entry
}

/** Change the text. It is stored at once, or shortly after the last change. */
export function setText(scope: string, text: string, atOnce = false): void {
  putText(scope, { ...(textOf(scope) ?? openText(scope)), text })
  clearTimeout(timers.get(scope))
  timers.set(scope, setTimeout(() => saveText(scope), SAVE_DELAY))
  if (atOnce) saveText(scope)
}

/** A draft became a session: its prompt goes on there, and `from` is empty. */
export function moveText(from: string, to: string): void {
  const entry = textOf(from) ?? openText(from)
  dropText(from)
  putText(to, { ...entry, saved: readComposerDraft(to) })
  saveText(to)
}

/** Nothing is left of the prompt, here or in storage. */
export function dropText(scope: string): void {
  clearTimeout(timers.get(scope))
  timers.delete(scope)
  putText(scope, null)
  writeComposerDraft(scope, '')
}

/** The scope this prompt is in now; null when it was discarded. */
export function scopeOfText(id: number): string | null {
  const { texts } = useComposerTexts.getState()
  return Object.keys(texts).find((scope) => texts[scope].id === id) ?? null
}

export function initialCwd(): string {
  return readItem(STORAGE_KEYS.lastCwd) ?? ''
}

export function rememberCwd(cwd: string) {
  writeItem(STORAGE_KEYS.lastCwd, cwd)
}
