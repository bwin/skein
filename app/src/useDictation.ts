import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { useHotkeys } from './hotkeys'
import { getSttBridge } from './stt'
import type {
  SkeinSttBridge,
  SttErrorEvent,
  SttFinalEvent,
  SttInstallPhase,
  SttModelStatus,
  SttPartialEvent,
  SttStateEvent,
} from './stt'
import { isDictationModelReady, useDictationModel } from './useDictationModel'
import workletUrl from '../public/stt-worklet.js?url&no-inline'

export type DictationPhase = 'idle' | 'loading' | 'listening' | 'finalizing' | 'error'

const TARGET_RATE = 16000
const CHUNK_SAMPLES = 1600 // 100 ms at 16 kHz

interface ActiveSession {
  sessionId: string
  original: string
  before: string
  after: string
  selectionStart: number
  selectionEnd: number
  seq: number
  heard: boolean
}

interface MicCaptureOptions {
  onChunk: (samples: Float32Array) => void
  onError: (message: string) => void
}

interface UseDictationOptions {
  text: string
  setText: (value: string) => void
  textareaRef: RefObject<HTMLTextAreaElement>
  /** External busy state (starting/stopping/sending): do not begin dictation. */
  disabled: boolean
}

export interface Dictation {
  supported: boolean
  info: SttModelStatus | null
  phase: DictationPhase
  busy: boolean
  readOnly: boolean
  statusLabel: string
  error: string | null
  modelWarning: string | null
  modelInstall: SttInstallPhase
  modelBusy: boolean
  downloading: boolean
  modelProgress: SttModelStatus['progress']
  modelError: string | null
  downloadModel: () => Promise<void>
  cancelModelDownload: () => Promise<void>
  deleteModel: () => Promise<void>
  refreshModel: () => Promise<void>
  start: () => Promise<void>
  stop: () => void
  cancel: () => void
}

/**
 * Composer readiness: only a usable, settled local model offers the mic.
 * Recording phases (loading/listening/finalizing/error) are deliberately not
 * part of this rule, so the mic stays mounted while a dictation runs.
 */
export function isDictationReady(dictation: Dictation): boolean {
  return isDictationModelReady({
    supported: dictation.supported,
    info: dictation.info,
    install: dictation.modelInstall,
    installing: dictation.modelBusy,
    warning: dictation.modelWarning,
  })
}

function describeMicError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Microphone permission was denied. Windows: Settings → Privacy → Microphone → allow desktop apps. macOS: System Settings → Privacy & Security → Microphone.'
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone was found.'
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'The microphone is in use by another application.'
  }
  const message = error instanceof Error ? error.message : String(error)
  return `Microphone unavailable: ${message}`
}

function spacerBefore(text: string): string {
  return text && !/\s$/.test(text) ? ' ' : ''
}

function spacerAfter(text: string): string {
  return text && !/^\s/.test(text) ? ' ' : ''
}

function placeCaret(
  element: HTMLTextAreaElement | null,
  position: number,
  focus = false,
) {
  if (!element) return
  requestAnimationFrame(() => {
    if (focus) element.focus()
    if (document.activeElement !== element) return
    const clamped = Math.max(0, Math.min(position, element.value.length))
    element.setSelectionRange(clamped, clamped)
  })
}

/**
 * Streaming linear resampler. The common path is a 16 kHz AudioContext, where
 * Chromium already resamples the microphone; this handles platforms that
 * refuse 16 kHz by falling back to the device rate.
 */
export class LinearResampler {
  private queue = new Float32Array(0)
  private position = 0
  private readonly ratio: number

  constructor(inputRate: number, outputRate: number) {
    this.ratio = inputRate / outputRate
  }

  process(input: Float32Array): Float32Array {
    if (Math.abs(this.ratio - 1) < 1e-9) return input.slice()

    const merged = new Float32Array(this.queue.length + input.length)
    merged.set(this.queue)
    merged.set(input, this.queue.length)
    if (merged.length < 2) {
      this.queue = merged
      return new Float32Array(0)
    }

    const estimate = Math.max(
      0,
      Math.ceil((merged.length - 1 - this.position) / this.ratio),
    )
    const out = new Float32Array(estimate)
    let count = 0
    let position = this.position
    while (position + 1 < merged.length && count < out.length) {
      const index = Math.floor(position)
      const fraction = position - index
      out[count] = merged[index] * (1 - fraction) + merged[index + 1] * fraction
      count += 1
      position += this.ratio
    }

    const consumed = Math.min(Math.floor(position), merged.length)
    this.queue = merged.slice(consumed)
    this.position = position - consumed
    return count === out.length ? out : out.slice(0, count)
  }
}

/** Captures the microphone and emits 16 kHz mono Float32 in 100 ms chunks. */
class MicCapture {
  private stream: MediaStream | null = null
  private context: AudioContext | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private worklet: AudioWorkletNode | null = null
  private sink: GainNode | null = null
  private resampler: LinearResampler | null = null
  private pending: Float32Array[] = []
  private pendingLength = 0
  private closed = false
  private failed = false

  async start({ onChunk, onError }: MicCaptureOptions): Promise<void> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    })
    this.stream = stream

    let context: AudioContext
    try {
      context = new AudioContext({ sampleRate: TARGET_RATE, latencyHint: 'interactive' })
    } catch {
      context = new AudioContext({ latencyHint: 'interactive' })
    }
    this.context = context
    if (context.state === 'suspended') await context.resume()

    const source = context.createMediaStreamSource(stream)
    this.source = source
    this.resampler = new LinearResampler(context.sampleRate, TARGET_RATE)

    try {
      await context.audioWorklet.addModule(workletUrl)
    } catch (error) {
      this.stop()
      const detail = error instanceof Error ? error.message : String(error)
      throw new Error(`Microphone capture failed to load its audio worklet: ${detail}`)
    }
    if (this.closed) return

    const worklet = new AudioWorkletNode(context, 'skein-stt-capture', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
    })
    this.worklet = worklet
    const sink = context.createGain()
    sink.gain.value = 0
    this.sink = sink

    worklet.port.onmessage = (event) => {
      if (this.closed || !this.resampler) return
      const data = event.data
      if (!(data instanceof Float32Array) || data.length === 0) return
      const resampled = this.resampler.process(data)
      if (resampled.length > 0) this.push(resampled, onChunk)
    }
    worklet.onprocessorerror = () => {
      if (this.closed || this.failed) return
      this.failed = true
      this.stop()
      onError('Microphone capture stopped unexpectedly. Try again.')
    }

    source.connect(worklet)
    worklet.connect(sink)
    sink.connect(context.destination)
  }

  private push(samples: Float32Array, onChunk: (samples: Float32Array) => void) {
    this.pending.push(samples)
    this.pendingLength += samples.length
    while (this.pendingLength >= CHUNK_SAMPLES) {
      const chunk = new Float32Array(CHUNK_SAMPLES)
      let filled = 0
      while (filled < CHUNK_SAMPLES) {
        const head = this.pending[0]
        if (!head) break
        const take = Math.min(head.length, CHUNK_SAMPLES - filled)
        chunk.set(head.subarray(0, take), filled)
        filled += take
        if (take === head.length) this.pending.shift()
        else this.pending[0] = head.subarray(take)
      }
      this.pendingLength -= CHUNK_SAMPLES
      onChunk(chunk)
    }
  }

  stop(): void {
    if (this.closed) return
    this.closed = true
    if (this.worklet) {
      this.worklet.port.onmessage = null
      this.worklet.onprocessorerror = null
      this.worklet.port.close()
      this.worklet.disconnect()
      this.worklet = null
    }
    this.source?.disconnect()
    this.source = null
    this.sink?.disconnect()
    this.sink = null
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = null
    const context = this.context
    this.context = null
    if (context && context.state !== 'closed') {
      void context.close().catch(() => {})
    }
    this.pending = []
    this.pendingLength = 0
    this.resampler = null
  }
}

export function useDictation({
  text,
  setText,
  textareaRef,
  disabled,
}: UseDictationOptions): Dictation {
  const model = useDictationModel()
  const [phase, setPhase] = useState<DictationPhase>('idle')
  const [error, setError] = useState<string | null>(null)

  const phaseRef = useRef<DictationPhase>('idle')
  const bridgeRef = useRef<SkeinSttBridge | null>(null)
  const sessionRef = useRef<ActiveSession | null>(null)
  const captureRef = useRef<MicCapture | null>(null)
  const cancelledRef = useRef(false)
  const stoppingRef = useRef(false)
  const keyboardHeldRef = useRef(false)
  const modelRef = useRef(model)
  const latest = useRef({ text, setText, disabled, textareaRef })
  latest.current = { text, setText, disabled, textareaRef }
  modelRef.current = model

  const setPhaseNow = useCallback((next: DictationPhase) => {
    phaseRef.current = next
    setPhase(next)
  }, [])

  const releaseCapture = useCallback(() => {
    captureRef.current?.stop()
    captureRef.current = null
  }, [])

  const finish = useCallback(() => {
    releaseCapture()
    sessionRef.current = null
    stoppingRef.current = false
    setPhaseNow('idle')
  }, [releaseCapture, setPhaseNow])

  const start = useCallback(async () => {
    const bridge = bridgeRef.current
    if (!bridge) return
    const currentPhase = phaseRef.current
    if (currentPhase === 'loading' || currentPhase === 'listening' || currentPhase === 'finalizing') {
      return
    }
    if (latest.current.disabled) return
    const currentInfo = modelRef.current.info
    if (currentInfo && !currentInfo.available) {
      if (currentInfo.managed) return
      setError(`The speech model is missing at ${currentInfo.modelPath}.`)
      setPhaseNow('error')
      return
    }

    const textarea = latest.current.textareaRef.current
    const base = latest.current.text
    const selectionStart = textarea?.selectionStart ?? base.length
    const selectionEnd = textarea?.selectionEnd ?? selectionStart
    const sessionId = crypto.randomUUID()
    sessionRef.current = {
      sessionId,
      original: base,
      before: base.slice(0, selectionStart),
      after: base.slice(selectionEnd),
      selectionStart,
      selectionEnd,
      seq: 0,
      heard: false,
    }
    cancelledRef.current = false
    stoppingRef.current = false
    setError(null)
    setPhaseNow('loading')
    // A Ctrl+Space dictation must not leave the numeric session-picker HUD
    // showing while the user is speaking. Pointer-initiated dictation does not
    // suppress the next Ctrl hold.
    window.dispatchEvent(
      new CustomEvent('skein:dictation-start', {
        detail: { ctrl: keyboardHeldRef.current },
      }),
    )

    let result
    try {
      result = await bridge.start(sessionId)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught)
      sessionRef.current = null
      setError(`Could not start dictation: ${message}`)
      setPhaseNow('error')
      return
    }
    if (!result.ok) {
      if (cancelledRef.current) return
      sessionRef.current = null
      setError(result.message ?? 'Dictation could not start.')
      setPhaseNow('error')
      void modelRef.current.refreshModel()
      return
    }
    if (cancelledRef.current) {
      bridge.cancel(sessionId)
      return
    }
    if (stoppingRef.current) {
      // Released while the worker/model was starting. Make sure a stop follows
      // the start even if the earlier one reached main before the worker
      // existed; do not open the microphone for a session that is ending.
      bridge.stop(sessionId)
      return
    }

    const capture = new MicCapture()
    captureRef.current = capture
    try {
      await capture.start({
        onChunk: (samples) => {
          if (cancelledRef.current) return
          if (sessionRef.current?.sessionId !== sessionId) return
          bridge.audio(sessionId, samples)
        },
        onError: (message) => {
          if (cancelledRef.current || sessionRef.current?.sessionId !== sessionId) return
          releaseCapture()
          bridge.cancel(sessionId)
          sessionRef.current = null
          setError(message)
          setPhaseNow('error')
        },
      })
    } catch (caught) {
      releaseCapture()
      if (!cancelledRef.current) {
        bridge.cancel(sessionId)
        sessionRef.current = null
        setError(describeMicError(caught))
        setPhaseNow('error')
      }
      return
    }

    if (cancelledRef.current || sessionRef.current?.sessionId !== sessionId) {
      releaseCapture()
      bridge.cancel(sessionId)
    }
  }, [releaseCapture, setPhaseNow])

  const stop = useCallback(() => {
    const bridge = bridgeRef.current
    const session = sessionRef.current
    if (!bridge || !session) return
    if (stoppingRef.current || cancelledRef.current) return
    if (phaseRef.current !== 'loading' && phaseRef.current !== 'listening') return
    stoppingRef.current = true
    releaseCapture()
    setPhaseNow('finalizing')
    bridge.stop(session.sessionId)
  }, [releaseCapture, setPhaseNow])

  const cancel = useCallback(() => {
    const bridge = bridgeRef.current
    const session = sessionRef.current
    if (!bridge || !session) return
    if (phaseRef.current === 'idle') return

    cancelledRef.current = true
    stoppingRef.current = true
    releaseCapture()
    bridge.cancel(session.sessionId)

    latest.current.setText(session.original)
    const textarea = latest.current.textareaRef.current
    sessionRef.current = null
    setError(null)
    setPhaseNow('idle')
    requestAnimationFrame(() => {
      if (!textarea) return
      textarea.focus()
      textarea.setSelectionRange(session.selectionStart, session.selectionEnd)
    })
  }, [releaseCapture, setPhaseNow])

  const applyGhost = useCallback((session: ActiveSession, spoken: string) => {
    const gapBefore = spacerBefore(session.before) && spoken ? ' ' : ''
    const gapAfter = spacerAfter(session.after) && spoken ? ' ' : ''
    const next = `${session.before}${gapBefore}${spoken}${gapAfter}${session.after}`
    latest.current.setText(next)
    placeCaret(
      latest.current.textareaRef.current,
      session.before.length + gapBefore.length + spoken.length,
    )
  }, [])

  const onPartial = useCallback(
    (event: SttPartialEvent) => {
      const session = sessionRef.current
      if (!session || cancelledRef.current) return
      if (event.sessionId !== session.sessionId) return
      if (event.seq <= session.seq) return
      session.seq = event.seq
      session.heard = true
      const spoken = event.text.trim()
      applyGhost(session, spoken)
      if (phaseRef.current !== 'finalizing') setPhaseNow('listening')
    },
    [applyGhost, setPhaseNow],
  )

  const onFinal = useCallback(
    (event: SttFinalEvent) => {
      const session = sessionRef.current
      if (!session || event.sessionId !== session.sessionId) return
      if (cancelledRef.current) {
        finish()
        return
      }

      const spoken = event.text.trim()
      if (!spoken) {
        latest.current.setText(session.original)
      } else {
        const gapBefore = spacerBefore(session.before) ? ' ' : ''
        const gapAfter = spacerAfter(session.after) ? ' ' : ''
        latest.current.setText(
          `${session.before}${gapBefore}${spoken}${gapAfter}${session.after}`,
        )
        placeCaret(
          latest.current.textareaRef.current,
          session.before.length + gapBefore.length + spoken.length,
          true,
        )
      }
      finish()
    },
    [finish],
  )

  const onState = useCallback(
    (event: SttStateEvent) => {
      const session = sessionRef.current
      if (event.sessionId && (!session || event.sessionId !== session.sessionId)) return

      if (event.state === 'idle' && event.code === 'WORKER_EXIT') {
        if (!session) return
        releaseCapture()
        sessionRef.current = null
        setError('The speech worker stopped unexpectedly. Try again.')
        setPhaseNow('error')
        return
      }
      if (phaseRef.current === 'finalizing') return
      if (event.state === 'loading' && session) setPhaseNow('loading')
      if (event.state === 'listening' && session) setPhaseNow('listening')
      if (event.state === 'finalizing' && session) setPhaseNow('finalizing')
    },
    [releaseCapture, setPhaseNow],
  )

  const onError = useCallback(
    (event: SttErrorEvent) => {
      const session = sessionRef.current
      if (session && event.sessionId && event.sessionId !== session.sessionId) return
      if (event.requiresDownload) {
        // The Settings panel owns first-use setup; do not paint a red error for
        // a model that was never installed.
        releaseCapture()
        sessionRef.current = null
        stoppingRef.current = false
        setPhaseNow('idle')
        void modelRef.current.refreshModel()
        return
      }
      releaseCapture()
      sessionRef.current = null
      stoppingRef.current = false
      const detail =
        event.modelPath && !event.message.includes(event.modelPath)
          ? ` (expected: ${event.modelPath})`
          : ''
      setError(`${event.message}${detail}`)
      setPhaseNow('error')
    },
    [releaseCapture, setPhaseNow],
  )

  useEffect(() => {
    const bridge = getSttBridge()
    bridgeRef.current = bridge
    if (!bridge) return

    const offPartial = bridge.onPartial(onPartial)
    const offFinal = bridge.onFinal(onFinal)
    const offState = bridge.onState(onState)
    const offError = bridge.onError(onError)
    const offCancelled = bridge.onCancelled(() => {
      // Cancel restores text synchronously; a cancelled ack only clears state.
      if (phaseRef.current !== 'idle' && !sessionRef.current) setPhaseNow('idle')
    })

    return () => {
      offPartial()
      offFinal()
      offState()
      offError()
      offCancelled()
      const session = sessionRef.current
      releaseCapture()
      if (session) bridge.cancel(session.sessionId)
      sessionRef.current = null
    }
  }, [
    onFinal,
    onError,
    onPartial,
    onState,
    releaseCapture,
    setPhaseNow,
  ])

  // Escape cancels a running dictation and is not taken when idle. Ctrl+Space
  // starts it with the focus in the composer. Both are offered by the registry
  // before the focused element sees them.
  useHotkeys(
    'composer',
    {
      onEscape: () => {
        if (phaseRef.current === 'idle') return false
        cancel()
        return true
      },
      onKeyDown: (event) => {
        if (event.code !== 'Space' || !event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) {
          return false
        }
        if (event.repeat) return false
        const textarea = textareaRef.current
        if (!textarea) return false
        const active = document.activeElement
        const inComposer = active === textarea || textarea.closest('.composer')?.contains(active)
        if (!inComposer) return false
        keyboardHeldRef.current = true
        void start()
        return true
      },
      onKeyUp: (event) => {
        if (!keyboardHeldRef.current) return
        const isSpace = event.code === 'Space'
        const isControl =
          event.key === 'Control' ||
          event.code === 'ControlLeft' ||
          event.code === 'ControlRight'
        if (!isSpace && !isControl) return
        keyboardHeldRef.current = false
        // Let a Control keyup reach the session-picker HUD so it can clear.
        if (isSpace) {
          event.preventDefault()
          event.stopPropagation()
        }
        stop()
      },
      onBlur: () => {
        keyboardHeldRef.current = false
        if (phaseRef.current === 'loading' || phaseRef.current === 'listening') stop()
      },
    },
    { enabled: model.supported },
  )

  const busy =
    phase === 'loading' || phase === 'listening' || phase === 'finalizing'
  const statusLabel =
    phase === 'loading'
      ? 'loading model…'
      : phase === 'listening'
        ? 'listening · release to insert'
        : phase === 'finalizing'
          ? 'finalizing…'
          : phase === 'error'
            ? 'dictation error'
            : model.info && !model.info.available
              ? model.info.managed
                ? 'local dictation · model not installed'
                : 'dictation model missing'
              : model.info
                ? 'hold to dictate · Ctrl+Space'
                : 'local dictation'

  return {
    supported: model.supported,
    info: model.info,
    phase,
    busy,
    readOnly: busy,
    statusLabel,
    error,
    modelWarning: model.warning,
    modelInstall: model.install,
    modelBusy: model.busy,
    downloading: model.downloading,
    modelProgress: model.progress,
    modelError: model.error,
    downloadModel: model.downloadModel,
    cancelModelDownload: model.cancelModelDownload,
    deleteModel: model.deleteModel,
    refreshModel: model.refreshModel,
    start,
    stop,
    cancel,
  }
}
