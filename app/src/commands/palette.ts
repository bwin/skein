// What the command palette lists and how it ranks it. No React, no DOM except
// the clipboard fallback.
import { sortSessions } from '../sessions'
import type { SessionMeta, SessionStatus } from '../sessions'
import { fuzzyMatch } from './fuzzy'

export type PaletteMode = 'commands' | 'sessions'

export interface ParsedInput {
  mode: PaletteMode
  query: string
}

/** `@sess <q>` and bare `@<q>` both search sessions; everything else is commands. */
export function parsePaletteInput(raw: string): ParsedInput {
  if (!raw.startsWith('@')) return { mode: 'commands', query: raw.trim() }
  const rest = raw.slice(1)
  const sess = /^sess(?:\s+|$)/i.exec(rest)
  if (sess) return { mode: 'sessions', query: rest.slice(4).trim() }
  return { mode: 'sessions', query: rest.trim() }
}

export type CommandId = 'new' | 'close' | 'stop' | 'copy' | 'mock'

export interface PaletteCommand {
  id: CommandId
  label: string
  hint: string
  keywords: string
}

export type PaletteResult =
  | {
      kind: 'command'
      key: string
      command: PaletteCommand
      score: number
      order: number
    }
  | {
      kind: 'session'
      key: string
      session: SessionMeta
      status: SessionStatus
      score: number
      order: number
    }

export function isRunningStatus(status: SessionStatus): boolean {
  return status === 'active' || status === 'working' || status === 'starting'
}

/** Ctrl or Cmd with K and nothing else. */
export function isPaletteToggle(event: KeyboardEvent): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === 'k'
  )
}

/** The commands for the selected session, if there is one. */
export function paletteCommands(
  hasSession: boolean,
  running: boolean,
): PaletteCommand[] {
  const list: PaletteCommand[] = [
    {
      id: 'new',
      label: 'new session',
      hint: 'draft',
      keywords: 'create start spawn',
    },
  ]
  if (hasSession) {
    list.push(
      {
        id: 'close',
        label: 'close current session',
        hint: running ? 'stop + deselect' : 'deselect · keep on disk',
        keywords: 'deselect stop kill remove current',
      },
      {
        id: 'stop',
        label: 'stop current session',
        hint: running ? 'keep selection' : 'not attached',
        keywords: 'kill process current running',
      },
      {
        id: 'copy',
        label: 'copy current session id',
        hint: 'full id',
        keywords: 'clipboard session identifier',
      },
    )
  }
  list.push({
    id: 'mock',
    label: 'open mock gallery',
    hint: 'dev · ?mock=1',
    keywords: 'gallery fixtures route preview',
  })
  return list
}

function sessionHaystack(session: SessionMeta): string {
  return [session.title, session.project, session.cwd, session.slug, session.id]
    .filter(Boolean)
    .join(' ')
}

/** Matches, best first; with no query, in the list's own order. */
export function rankResults(
  parsed: ParsedInput,
  commands: PaletteCommand[],
  sessions: SessionMeta[],
  states: Record<string, { status: SessionStatus } | undefined>,
): PaletteResult[] {
  const scored: PaletteResult[] = []
  if (parsed.mode === 'sessions') {
    sortSessions(sessions).forEach((item, order) => {
      const score = fuzzyMatch(parsed.query, sessionHaystack(item))
      if (score === null) return
      scored.push({
        kind: 'session',
        key: item.id,
        session: item,
        status: states[item.id]?.status ?? item.status,
        score,
        order,
      })
    })
  } else {
    commands.forEach((command, order) => {
      const score = fuzzyMatch(parsed.query, `${command.label} ${command.keywords}`)
      if (score === null) return
      scored.push({ kind: 'command', key: command.id, command, score, order })
    })
  }
  if (parsed.query) {
    scored.sort((left, right) => right.score - left.score || left.order - right.order)
  }
  return scored
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Clipboard API can be unavailable outside a secure context; fall back.
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.top = '-1000px'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const copied = document.execCommand('copy')
    area.remove()
    return copied
  } catch {
    return false
  }
}
