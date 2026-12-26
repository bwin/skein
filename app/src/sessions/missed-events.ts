// What the event stream did not deliver. The server does not repeat frames, so
// after a break the session is read again and what is new in the answer is
// added. Rows are keyed by their place in the list: nothing that is there moves.
import { numberValue, toRecord } from '../model/values'
import { userEventKey } from '../transcript-attachments'
import type { UserEvent } from '../types'
import { isQueuedEvent } from './queue-rows'
import type { LiveEvent } from './types'

/** A session as the server has it now. */
export interface SessionHistory {
  /** Read from disk, in the order of their timestamps. */
  imported: LiveEvent[]
  /** Only in the memory of the process that runs, in the order they came. */
  live: LiveEvent[]
  /** When that process started; `t` of a live event counts from here. */
  startedAt: number | null
}

const uuidOf = ({ event }: LiveEvent) =>
  typeof event.uuid === 'string' ? event.uuid : ''

/** An event's identity; one without a uuid is only equal to itself. */
const idOf = (entry: LiveEvent): unknown => uuidOf(entry) || entry

const field = ({ event }: LiveEvent, name: string): unknown =>
  (event as Record<string, unknown>)[name]

/** The main thread, or the subagent an event belongs to. */
const threadOf = (entry: LiveEvent) => String(field(entry, 'parent_tool_use_id') ?? '')

const promptKey = ({ event }: LiveEvent) =>
  event.type === 'user' ? userEventKey(event as UserEvent) : ''

/**
 * The prompts this page shows as the server's `local-` copy, by their text. On
 * disk the same prompt has another uuid.
 */
function localPrompts(current: LiveEvent[], answered: Set<unknown>) {
  const prompts = new Map<string, LiveEvent[]>()
  for (const entry of current) {
    const { event } = entry
    if (event.type !== 'user' || event.skein_local !== true) continue
    if (isQueuedEvent(event) || answered.has(idOf(entry))) continue
    const key = promptKey(entry)
    if (key) prompts.set(key, [...(prompts.get(key) ?? []), entry])
  }
  return prompts
}

/** The loader's own records: it makes them up, the stream never sends them. */
const isMadeUp = (entry: LiveEvent) => uuidOf(entry).startsWith('imported-')

/** A made-up task record that says what the transcript does not know yet. */
function isTaskNews(entry: LiveEvent, current: LiveEvent[]): boolean {
  const subtype = field(entry, 'subtype')
  if (subtype !== 'task_started' && subtype !== 'task_notification') return false
  const sameTask = (other: LiveEvent) =>
    field(other, 'task_id') === field(entry, 'task_id') ||
    field(other, 'tool_use_id') === field(entry, 'tool_use_id')
  const saysTheSame = (other: LiveEvent) =>
    field(other, 'subtype') === subtype ||
    (subtype === 'task_notification' &&
      field(other, 'subtype') === 'task_updated' &&
      typeof toRecord(field(other, 'patch'))?.status === 'string')
  return !current.some(
    (other) => other.event.type === 'system' && saysTheSame(other) && sameTask(other),
  )
}

/** Two lists in their own order, put into one by the time of the events. */
function byTime(imported: LiveEvent[], live: LiveEvent[], startedAt: number | null) {
  if (startedAt === null) return [...imported, ...live]
  const output: LiveEvent[] = []
  let next = 0
  for (const entry of imported) {
    const at = Date.parse(String(field(entry, 'timestamp')))
    while (next < live.length && startedAt + live[next].t < at) {
      output.push(live[next])
      next += 1
    }
    output.push(entry)
  }
  return [...output, ...live.slice(next)]
}

/**
 * `current` with what happened during the break, behind what was there when the
 * stream came back (`held`) and before what it has delivered since. The same
 * array when nothing was missed.
 */
export function addMissedEvents(
  current: LiveEvent[],
  held: LiveEvent[],
  { imported, live, startedAt }: SessionHistory,
): LiveEvent[] {
  const here = new Set(current.map(idOf))
  const before = new Set(held.map(idOf))
  const prompts = localPrompts(current, new Set([...imported, ...live].map(idOf)))

  /** The id this page has an event under; undefined when it has not got it. */
  const knownAs = (entry: LiveEvent): unknown => {
    if (here.has(idOf(entry))) return idOf(entry)
    const own = prompts.get(promptKey(entry))?.shift()
    return own && idOf(own)
  }
  /** Events after the last one that was there before the break. */
  const missedIn = (entries: LiveEvent[], perThread: boolean): LiveEvent[] => {
    const ids = entries.map(knownAs)
    const last = new Map<string, number>()
    let lastOfAll = -1
    ids.forEach((id, index) => {
      if (id === undefined || !before.has(id)) return
      last.set(threadOf(entries[index]), index)
      lastOfAll = index
    })
    return entries.filter((entry, index) => {
      if (ids[index] !== undefined) return false
      if (isMadeUp(entry)) return live.length === 0 && isTaskNews(entry, current)
      const from = perThread ? last.get(threadOf(entry)) : undefined
      return index > (from ?? lastOfAll)
    })
  }

  // Disk records are sorted by timestamp, so only the records of one thread
  // keep the order they arrived in.
  const missed = byTime(missedIn(imported, true), missedIn(live, false), startedAt)
  if (missed.length === 0) return current
  const end = current.reduce(
    (found, entry, index) => (before.has(idOf(entry)) ? index + 1 : found),
    0,
  )
  return [...current.slice(0, end), ...missed, ...current.slice(end)]
}

/** The answer of the history route, taken apart by where its events are from. */
export function splitHistory(
  events: LiveEvent[],
  importedCount: unknown,
  startedAt: number | null,
): SessionHistory {
  const count = numberValue(importedCount) ?? events.length
  return { imported: events.slice(0, count), live: events.slice(count), startedAt }
}
