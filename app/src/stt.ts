/**
 * Renderer-side types for the narrow local-dictation bridge. The bridge exists
 * only in the Electron shell (see electron/stt-preload.cjs); in a browser
 * `window.skeinStt` is undefined and the UI hides dictation.
 */

export type SttWorkerState =
  | 'idle'
  | 'starting'
  | 'loading'
  | 'ready'
  | 'listening'
  | 'finalizing'
  | 'error'

export type SttInstallPhase =
  | 'idle'
  | 'migrating'
  | 'downloading'
  | 'verifying'
  | 'extracting'
  | 'installing'
  | 'ready'
  | 'error'

export interface SttModelProgress {
  receivedBytes: number
  totalBytes: number
  percent: number | null
  bytesPerSecond: number | null
  resumed: boolean
}

export interface SttModelError {
  code: string
  message: string
}

export interface SttLicense {
  name: string
  url: string
  attribution: string
}

export interface SttModelStatus {
  available: boolean
  modelPath: string
  missing: string[]
  state: SttWorkerState
  managed: boolean
  override: boolean
  modelId: string
  modelVersion: string
  runtime?: string
  installedBytes: number
  expectedBytes: number
  archiveBytes: number
  license: SttLicense
  install: SttInstallPhase
  progress: SttModelProgress | null
  error: SttModelError | null
}

export interface SttModelAction {
  ok: boolean
  code?: string
  message?: string
  started?: boolean
}

export interface SttModelProgressEvent extends SttModelProgress {
  type: 'model-progress'
  phase: SttInstallPhase
  message?: string
  error?: SttModelError
}

export interface SttStartResult {
  ok: boolean
  code?: string
  message?: string
  modelPath?: string
  requiresDownload?: boolean
}

export interface SttPartialEvent {
  type: 'partial'
  sessionId: string
  seq: number
  text: string
  audioMs: number
  decodeMs: number
}

export interface SttFinalEvent {
  type: 'final'
  sessionId: string
  text: string
  audioMs: number
  decodeMs: number
  reason: string
  partials: number
  firstPartialMs: number | null
}

export interface SttStateEvent {
  type: 'state'
  state: SttWorkerState
  sessionId?: string | null
  code?: string
  loadMs?: number
}

export interface SttErrorEvent {
  type: 'error'
  sessionId?: string | null
  code: string
  message: string
  modelPath?: string
  missing?: string[]
  requiresDownload?: boolean
}

export interface SttCancelledEvent {
  type: 'cancelled'
  sessionId: string
}

type Unsubscribe = () => void

export interface SkeinSttBridge {
  /** Model availability, install phase and worker state. */
  available: () => Promise<SttModelStatus>
  modelStatus: () => Promise<SttModelStatus>
  downloadModel: () => Promise<SttModelAction>
  cancelModelDownload: () => Promise<SttModelAction>
  deleteModel: () => Promise<SttModelAction>
  onModelProgress: (listener: (event: SttModelProgressEvent) => void) => Unsubscribe
  /** Forks the worker lazily if needed and begins a session. */
  start: (sessionId: string) => Promise<SttStartResult>
  /** 16 kHz mono Float32 samples, ideally ~100 ms per call. */
  audio: (sessionId: string, samples: Float32Array) => void
  /** Release: finalize and insert. */
  stop: (sessionId: string) => void
  /** Esc: drop the session, never emit a final. */
  cancel: (sessionId: string) => void
  onPartial: (listener: (event: SttPartialEvent) => void) => Unsubscribe
  onFinal: (listener: (event: SttFinalEvent) => void) => Unsubscribe
  onState: (listener: (event: SttStateEvent) => void) => Unsubscribe
  onError: (listener: (event: SttErrorEvent) => void) => Unsubscribe
  onCancelled: (listener: (event: SttCancelledEvent) => void) => Unsubscribe
}

declare global {
  interface Window {
    skeinStt?: SkeinSttBridge
  }
}

export function getSttBridge(): SkeinSttBridge | null {
  if (typeof window === 'undefined') return null
  const bridge = window.skeinStt
  if (
    !bridge ||
    typeof bridge.start !== 'function' ||
    typeof bridge.audio !== 'function' ||
    typeof bridge.modelStatus !== 'function'
  ) {
    return null
  }
  return bridge
}
