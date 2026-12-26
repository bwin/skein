// The status vocabulary: words, tones and dot looks. One source for sessions and tasks.
// Imports types only; nothing here may import from components.
import type { TaskStatus } from './model'
import type { SessionStatus } from './sessions'

export type SessionWord =
  | 'not started'
  | 'on disk'
  | 'starting'
  | 'active'
  | 'working'
  | 'stopping'
  | 'stopped'
  | 'error'

export type TaskWord = 'queued' | 'running' | 'done' | 'failed' | 'launched'

export type StatusWord = SessionWord | TaskWord

/** Colour role of a word. Each tone maps to one `--status-*` token. */
export type StatusTone = 'idle' | 'working' | 'active' | 'stopped' | 'error' | 'queued' | 'launched'

/** Shape of the dot: a hollow ring, a solid disc or the error diamond. */
export type StatusForm = 'hollow' | 'solid' | 'diamond'

export interface StatusLook {
  tone: StatusTone
  form: StatusForm
  /** Moving state: the single pulse animation. */
  pulse: boolean
  /** A static 2px halo in the dot colour. */
  halo: boolean
  /** Solid but quiet: drawn at 0.75 opacity. */
  dim: boolean
}

function look(
  tone: StatusTone,
  form: StatusForm,
  extra: { pulse?: boolean; halo?: boolean; dim?: boolean } = {},
): StatusLook {
  return {
    tone,
    form,
    pulse: extra.pulse ?? false,
    halo: extra.halo ?? false,
    dim: extra.dim ?? false,
  }
}

// Typed over the word unions: a new word fails the typecheck until it has a look.
export const STATUS_LOOK: Record<StatusWord, StatusLook> = {
  'not started': look('idle', 'hollow'),
  'on disk': look('idle', 'hollow'),
  starting: look('working', 'hollow', { pulse: true }),
  active: look('active', 'solid', { halo: true }),
  working: look('working', 'solid', { pulse: true }),
  stopping: look('working', 'solid', { pulse: true }),
  stopped: look('stopped', 'solid', { dim: true }),
  error: look('error', 'diamond'),
  queued: look('queued', 'hollow'),
  running: look('working', 'solid', { pulse: true }),
  done: look('active', 'solid'),
  failed: look('error', 'diamond'),
  launched: look('launched', 'solid', { halo: true }),
}

export const SESSION_WORDS: readonly SessionWord[] = [
  'not started',
  'on disk',
  'starting',
  'active',
  'working',
  'stopping',
  'stopped',
  'error',
]

export const TASK_WORDS: readonly TaskWord[] = ['queued', 'running', 'done', 'failed', 'launched']

// Typed over the internal statuses: a new internal value fails the typecheck until mapped.
// The internal values keep their names (`idle`, `exited`, `completed`, `async-launched`).
const SESSION_STATUS_WORD: Record<SessionStatus, SessionWord> = {
  idle: 'on disk',
  starting: 'starting',
  active: 'active',
  working: 'working',
  exited: 'stopped',
  error: 'error',
}

const TASK_STATUS_WORD: Record<TaskStatus, TaskWord> = {
  queued: 'queued',
  running: 'running',
  completed: 'done',
  failed: 'failed',
  'async-launched': 'launched',
}

/** What a draft with no session shows. */
export const DRAFT_SESSION_WORD: SessionWord = 'not started'

/** Transient flags. They are not statuses. */
export interface SessionStatusFlags {
  stopping?: boolean
  requesting?: boolean
}

/** The session word. `stopping` wins over `requesting`; `requesting` prints "working". */
export function sessionWord(status: SessionStatus, flags: SessionStatusFlags = {}): SessionWord {
  if (flags.stopping) return 'stopping'
  if (flags.requesting) return 'working'
  return SESSION_STATUS_WORD[status]
}

export function taskWord(status: TaskStatus): TaskWord {
  return TASK_STATUS_WORD[status]
}

export function statusTone(word: StatusWord): StatusTone {
  return STATUS_LOOK[word].tone
}
