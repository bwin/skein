import {
  EFFORT_BLANK_LABEL_SETTINGS,
  effortOptions,
  type EffortSetting,
} from '../shared/effort.mjs'
import {
  DEFAULT_PERMISSION_MODE,
  PERMISSION_MODE_OPTIONS,
  PERMISSION_MODES as PERMISSION_MODE_VALUES,
} from '../shared/permissions.mjs'
import { STORAGE_KEYS, readItem, writeItem } from './storage'

export type { EffortSetting }

export type MinimapMap = 'turns' | 'density' | 'density-hover'
export type MinimapTurns = 'visible' | 'hidden' | 'hover'

/** Ctrl/Cmd+Enter sends by default; `enter` makes a bare Enter send. */
export type SendShortcut = 'ctrl-enter' | 'enter'

export const MINIMAP_SCALE_MIN = 0.02
export const MINIMAP_SCALE_MAX = 0.4
export const MINIMAP_SCALE_DEFAULT = 0.045

export const MINIMAP_MAP_OPTIONS: { value: MinimapMap; label: string }[] = [
  { value: 'turns', label: 'Turns only' },
  { value: 'density', label: 'Turns + density' },
  { value: 'density-hover', label: 'Turns + density on hover' },
]

export const MINIMAP_TURNS_OPTIONS: { value: MinimapTurns; label: string }[] = [
  { value: 'visible', label: 'Visible' },
  { value: 'hover', label: 'On hover' },
  { value: 'hidden', label: 'Hidden' },
]

export const TRANSCRIPT_WIDTH_MIN = 40
export const TRANSCRIPT_WIDTH_MAX = 90
export const TRANSCRIPT_WIDTH_DEFAULT = 58.75
export const COMPOSER_WIDTH_MIN = 30
export const COMPOSER_WIDTH_MAX = 70
export const COMPOSER_WIDTH_DEFAULT = 47.5

export const QUEUE_VISIBLE_ROWS_MIN = 2
export const QUEUE_VISIBLE_ROWS_MAX = 8
export const QUEUE_VISIBLE_ROWS_DEFAULT = 5

export function clampQueueVisibleRows(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return QUEUE_VISIBLE_ROWS_DEFAULT
  }
  return Math.min(
    QUEUE_VISIBLE_ROWS_MAX,
    Math.max(QUEUE_VISIBLE_ROWS_MIN, Math.round(value)),
  )
}

export function clampTranscriptWidthRem(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return TRANSCRIPT_WIDTH_DEFAULT
  }
  return Math.min(
    TRANSCRIPT_WIDTH_MAX,
    Math.max(TRANSCRIPT_WIDTH_MIN, value),
  )
}

export function clampComposerWidthRem(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return COMPOSER_WIDTH_DEFAULT
  }
  return Math.min(COMPOSER_WIDTH_MAX, Math.max(COMPOSER_WIDTH_MIN, value))
}

/** `58.75rem · 940px` — up to two decimals so the readout matches the thumb. */
export function formatWidthRem(value: number): string {
  const rem = Number(value.toFixed(2))
  return `${rem}rem · ${Math.round(value * 16)}px`
}

export function clampMinimapScale(value: number): number {
  if (!Number.isFinite(value)) return MINIMAP_SCALE_DEFAULT
  return Math.min(MINIMAP_SCALE_MAX, Math.max(MINIMAP_SCALE_MIN, value))
}

/** `0.045× · 1 : 22.2`: map px per transcript px plus the inverse ratio. */
export function formatMinimapScale(value: number): string {
  const scale = clampMinimapScale(value)
  return `${scale.toFixed(3)}× · 1 : ${(1 / scale).toFixed(1)}`
}

export interface AppSettings {
  /** Blank means the last-used cwd / server default. */
  defaultCwd: string
  /** Blank means the CLI default model. */
  defaultModel: string
  defaultPermissionMode: string
  /** Blank means the CLI default effort. */
  defaultEffort: EffortSetting
  /** 132px minimap rail with inline type · status labels on tall bands. */
  wideMinimap: boolean
  /** Target map px per transcript px, clamped to 0.02–0.40. */
  minimapScale: number
  /** Message blocks only, blocks plus density bands, or bands on hover. */
  minimapMap: MinimapMap
  /** Full-turn index lane: always visible, on rail hover, or absent. Optional
   * only so older stored settings and fixtures type-check; normalizeSettings
   * always fills it. */
  minimapTurns?: MinimapTurns
  /** Reading column in rem, clamped to 40–90. */
  transcriptWidthRem?: number
  /** Composer card in rem, clamped to 30–70. */
  composerWidthRem?: number
  /** Expanded queue rows before the queue body scrolls, 2–8. */
  queueVisibleRows?: number
  /**
   * Plain Enter inserts a newline unless this is `enter`. Optional only so
   * older stored objects type-check; normalizeSettings always fills it.
   */
  sendShortcut?: SendShortcut
}

export const DEFAULT_SETTINGS: AppSettings = {
  defaultCwd: '',
  defaultModel: '',
  defaultPermissionMode: DEFAULT_PERMISSION_MODE,
  defaultEffort: '',
  wideMinimap: false,
  minimapScale: MINIMAP_SCALE_DEFAULT,
  minimapMap: 'density',
  minimapTurns: 'hover',
  transcriptWidthRem: TRANSCRIPT_WIDTH_DEFAULT,
  composerWidthRem: COMPOSER_WIDTH_DEFAULT,
  queueVisibleRows: QUEUE_VISIBLE_ROWS_DEFAULT,
  sendShortcut: 'ctrl-enter',
}

export const EFFORT_OPTIONS: { value: EffortSetting; label: string }[] =
  effortOptions(EFFORT_BLANK_LABEL_SETTINGS)

export const PERMISSION_MODES = PERMISSION_MODE_OPTIONS

function clean(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

export function normalizeSettings(value: unknown): AppSettings {
  const record =
    typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : {}
  const permission = PERMISSION_MODE_VALUES.some(
    (mode) => mode === record.defaultPermissionMode,
  )
    ? String(record.defaultPermissionMode)
    : DEFAULT_SETTINGS.defaultPermissionMode
  const effort = EFFORT_OPTIONS.some(
    (option) => option.value === record.defaultEffort,
  )
    ? (record.defaultEffort as EffortSetting)
    : ''
  const minimapMap: MinimapMap =
    record.minimapMap === 'turns' ||
    record.minimapMap === 'density' ||
    record.minimapMap === 'density-hover'
      ? record.minimapMap
      : DEFAULT_SETTINGS.minimapMap
  const minimapTurns: MinimapTurns =
    record.minimapTurns === 'visible' ||
    record.minimapTurns === 'hover' ||
    record.minimapTurns === 'hidden'
      ? record.minimapTurns
      : DEFAULT_SETTINGS.minimapTurns ?? 'hover'
  const sendShortcut: SendShortcut =
    record.sendShortcut === 'enter' ? 'enter' : 'ctrl-enter'
  return {
    defaultCwd: clean(record.defaultCwd, DEFAULT_SETTINGS.defaultCwd),
    defaultModel: clean(record.defaultModel, DEFAULT_SETTINGS.defaultModel),
    defaultPermissionMode: permission,
    defaultEffort: effort,
    wideMinimap: record.wideMinimap === true,
    minimapScale:
      typeof record.minimapScale === 'number' &&
      Number.isFinite(record.minimapScale)
        ? clampMinimapScale(record.minimapScale)
        : DEFAULT_SETTINGS.minimapScale,
    minimapMap,
    minimapTurns,
    transcriptWidthRem: clampTranscriptWidthRem(record.transcriptWidthRem),
    composerWidthRem: clampComposerWidthRem(record.composerWidthRem),
    queueVisibleRows: clampQueueVisibleRows(record.queueVisibleRows),
    sendShortcut,
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = readItem(STORAGE_KEYS.settings)
    if (!raw) return DEFAULT_SETTINGS
    return normalizeSettings(JSON.parse(raw))
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: AppSettings): AppSettings {
  const next = normalizeSettings(settings)
  // A failed write is fine: the in-memory settings still apply.
  writeItem(STORAGE_KEYS.settings, JSON.stringify(next))
  return next
}
