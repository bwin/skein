// The replay study's state: which capture is open, where its clock stands and what
// is playing. A capture is a module loaded on demand; nothing is fetched.
import { create } from 'zustand'
import type { ReplayEvent } from '../../types'
import { toRecord } from '../../model'
import { DEFAULT_FIXTURE, loadCaptureText } from './fixtures'
import type { Arrival, FixtureData, FixtureName } from './types'

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

interface ReplayStore {
  fixtureName: FixtureName
  data: FixtureData | null
  status: LoadStatus
  error: string | null
  timeMs: number
  playing: boolean
  speed: number
  focusTaskId: string | null
  loadSeq: number
  loadFixture: (name: FixtureName) => Promise<void>
  /** Back to the first state, dropping any capture still loading. */
  reset: () => void
  setTime: (timeMs: number) => void
  togglePlay: () => void
  pause: () => void
  step: () => void
  setSpeed: (speed: number) => void
  openFocus: (taskId: string) => void
  closeFocus: () => void
}

function parseEvents(text: string, source: string): ReplayEvent[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const events: ReplayEvent[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim()
    if (!line) continue
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      throw new Error(`${source}: invalid JSON at line ${index + 1}`)
    }
    const record = toRecord(parsed)
    if (!record || typeof record.type !== 'string') {
      throw new Error(`${source}: line ${index + 1} is not an event`)
    }
    events.push(parsed as ReplayEvent)
  }
  return events
}

function parseArrivals(text: string, source: string): Arrival[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const arrivals: Arrival[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim()
    if (!line) continue
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      throw new Error(`${source}: invalid JSON at line ${index + 1}`)
    }
    const record = toRecord(parsed)
    if (
      !record ||
      typeof record.i !== 'number' ||
      typeof record.t !== 'number' ||
      typeof record.type !== 'string'
    ) {
      throw new Error(`${source}: line ${index + 1} is not an arrival`)
    }
    arrivals.push({
      i: record.i,
      t: record.t,
      type: record.type,
      parent: typeof record.parent === 'string' ? record.parent : null,
      uuid: typeof record.uuid === 'string' ? record.uuid : '',
    })
  }
  return arrivals
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

const FIRST: Pick<
  ReplayStore,
  'fixtureName' | 'data' | 'status' | 'error' | 'timeMs' | 'playing' | 'speed' | 'focusTaskId'
> = {
  fixtureName: DEFAULT_FIXTURE,
  data: null,
  status: 'idle',
  error: null,
  timeMs: 0,
  playing: false,
  speed: 1,
  focusTaskId: null,
}

export const useReplayStore = create<ReplayStore>((set, get) => ({
  ...FIRST,
  loadSeq: 0,

  reset: () => set({ ...FIRST, loadSeq: get().loadSeq + 1 }),

  loadFixture: async (name) => {
    const current = get()
    if (
      current.fixtureName === name &&
      (current.status === 'ready' || current.status === 'loading')
    ) {
      return
    }

    const seq = current.loadSeq + 1
    set({
      fixtureName: name,
      data: null,
      status: 'loading',
      error: null,
      timeMs: 0,
      playing: false,
      focusTaskId: null,
      loadSeq: seq,
    })

    try {
      const text = await loadCaptureText(name)
      const events = parseEvents(text.events, `${name}.jsonl`)
      const arrivals = parseArrivals(text.arrivals, `${name}.arrivals.jsonl`)

      if (events.length !== arrivals.length) {
        throw new Error(
          `${name}: ${events.length} events but ${arrivals.length} arrivals`,
        )
      }
      for (let index = 0; index < arrivals.length; index += 1) {
        if (arrivals[index].i !== index) {
          throw new Error(`${name}: arrivals are not indexed 0..n (line ${index + 1})`)
        }
      }

      const offset = arrivals[0]?.t ?? 0
      const durationMs = Math.max(0, (arrivals[arrivals.length - 1]?.t ?? offset) - offset)
      const data: FixtureData = { name, events, arrivals, offset, durationMs }

      if (get().loadSeq !== seq) return
      set({
        data,
        status: 'ready',
        error: null,
        timeMs: durationMs,
        playing: false,
      })
    } catch (error) {
      if (get().loadSeq !== seq) return
      set({ data: null, status: 'error', error: errorMessage(error), playing: false })
    }
  },

  setTime: (timeMs) => {
    const { data } = get()
    if (!data) return
    set({ timeMs: Math.max(0, Math.min(data.durationMs, timeMs)) })
  },

  togglePlay: () => {
    const { data, timeMs, playing } = get()
    if (playing) {
      set({ playing: false })
      return
    }
    if (!data) return
    if (timeMs >= data.durationMs - 0.001) {
      set({ timeMs: 0, playing: true })
    } else {
      set({ playing: true })
    }
  },

  pause: () => set({ playing: false }),

  step: () => {
    const { data, timeMs } = get()
    if (!data) return
    set({ playing: false })
    const target = timeMs + data.offset
    let cursor = 0
    while (cursor < data.arrivals.length && data.arrivals[cursor].t <= target) {
      cursor += 1
    }
    const next = data.arrivals[cursor]
    if (next) set({ timeMs: Math.max(0, next.t - data.offset) })
  },

  setSpeed: (speed) => set({ speed }),

  openFocus: (taskId) => set({ focusTaskId: taskId }),
  closeFocus: () => set({ focusTaskId: null }),
}))
