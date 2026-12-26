import { useCallback, useEffect, useRef, useState } from 'react'
import { getSttBridge } from './stt'
import type {
  SkeinSttBridge,
  SttInstallPhase,
  SttModelProgressEvent,
  SttModelStatus,
} from './stt'

/** Install phases where the model is being prepared and cannot be used yet. */
const INSTALLING_PHASES: SttInstallPhase[] = [
  'migrating',
  'downloading',
  'verifying',
  'extracting',
  'installing',
]

/**
 * Local speech-model state and its install actions.
 *
 * This is the single source for model status in the renderer. The recorder
 * (`useDictation`) and the Settings panel each create their own instance, but
 * every instance subscribes to the same bridge and the same install events, so
 * their state and actions agree. Nothing here records audio.
 */
export interface DictationModel {
  /** The Electron STT bridge exists. */
  supported: boolean
  /** Latest model status; null until the first status call resolves. */
  info: SttModelStatus | null
  install: SttInstallPhase
  /** A copy/download/verify/extract/install is in progress. */
  busy: boolean
  downloading: boolean
  progress: SttModelStatus['progress']
  /** Last model/install/bridge failure. */
  error: string | null
  /** An unmanaged model path is missing, so dictation cannot start. */
  warning: string | null
  /** The model bytes are on disk and usable. */
  available: boolean
  /** The composer should offer the mic. */
  ready: boolean
  downloadModel: () => Promise<void>
  cancelModelDownload: () => Promise<void>
  deleteModel: () => Promise<void>
  refreshModel: () => Promise<void>
}

export interface DictationModelReadiness {
  supported: boolean
  info: SttModelStatus | null
  install: SttInstallPhase
  /** INSTALLING_PHASES contains `install`. */
  installing: boolean
  warning: string | null
}

/**
 * The composer-mic readiness rule: a supported bridge, a loaded status, a
 * usable model, no install in flight, no install error and no missing
 * unmanaged path. Dictation phases (loading/listening/finalizing/error) do not
 * affect it, so a running or failed recording keeps its mic.
 */
export function isDictationModelReady(model: DictationModelReadiness): boolean {
  if (!model.supported || !model.info) return false
  if (model.warning || model.installing) return false
  if (model.install === 'error') return false
  return Boolean(model.info.available) || model.install === 'ready'
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function useDictationModel(): DictationModel {
  const [supported, setSupported] = useState(false)
  const [info, setInfo] = useState<SttModelStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const bridgeRef = useRef<SkeinSttBridge | null>(null)
  const infoRef = useRef<SttModelStatus | null>(null)

  const applyInfo = useCallback((next: SttModelStatus) => {
    infoRef.current = next
    setInfo(next)
    if (next.error?.message) setError(next.error.message)
  }, [])

  const refreshModel = useCallback(async () => {
    const bridge = bridgeRef.current
    if (!bridge) return
    try {
      applyInfo(await bridge.modelStatus())
    } catch (caught) {
      setError(describeError(caught))
    }
  }, [applyInfo])

  const downloadModel = useCallback(async () => {
    const bridge = bridgeRef.current
    if (!bridge) return
    setError(null)
    try {
      const result = await bridge.downloadModel()
      if (!result.ok) {
        setError(result.message ?? 'The model download could not start.')
        return
      }
      await refreshModel()
    } catch (caught) {
      setError(describeError(caught))
    }
  }, [refreshModel])

  const cancelModelDownload = useCallback(async () => {
    const bridge = bridgeRef.current
    if (!bridge) return
    try {
      const result = await bridge.cancelModelDownload()
      if (!result.ok && result.code !== 'NOT_RUNNING') {
        setError(result.message ?? 'The model download could not be cancelled.')
      }
      await refreshModel()
    } catch (caught) {
      setError(describeError(caught))
    }
  }, [refreshModel])

  const deleteModel = useCallback(async () => {
    const bridge = bridgeRef.current
    if (!bridge) return
    setError(null)
    try {
      const result = await bridge.deleteModel()
      if (!result.ok) {
        setError(result.message ?? 'The model could not be deleted.')
      }
      await refreshModel()
    } catch (caught) {
      setError(describeError(caught))
    }
  }, [refreshModel])

  const onModelProgress = useCallback(
    (event: SttModelProgressEvent) => {
      const current = infoRef.current
      if (current) {
        const next: SttModelStatus = {
          ...current,
          install: event.phase,
          installedBytes:
            event.phase === 'ready' ? current.expectedBytes : current.installedBytes,
          progress: {
            receivedBytes: event.receivedBytes,
            totalBytes: event.totalBytes,
            percent: event.percent,
            bytesPerSecond: event.bytesPerSecond,
            resumed: event.resumed,
          },
          error: event.error ?? null,
        }
        applyInfo(next)
      }
      if (event.error?.message) setError(event.error.message)
      else if (event.phase === 'ready') setError(null)
      if (event.phase === 'ready' || event.phase === 'idle' || event.phase === 'error') {
        void refreshModel()
      }
    },
    [applyInfo, refreshModel],
  )

  useEffect(() => {
    const bridge = getSttBridge()
    bridgeRef.current = bridge
    setSupported(Boolean(bridge))
    if (!bridge) return

    let alive = true
    void bridge
      .modelStatus()
      .then((next) => {
        if (alive) applyInfo(next)
      })
      .catch((caught) => {
        if (!alive) return
        setError(describeError(caught))
      })

    const offModel = bridge.onModelProgress(onModelProgress)
    return () => {
      alive = false
      offModel()
    }
  }, [applyInfo, onModelProgress])

  const install = info?.install ?? 'idle'
  const busy = INSTALLING_PHASES.includes(install)
  const available = Boolean(info?.available) || install === 'ready'
  const warning =
    info && !info.available && !info.managed
      ? `model missing at ${info.modelPath}`
      : null
  const ready = isDictationModelReady({
    supported,
    info,
    install,
    installing: busy,
    warning,
  })

  return {
    supported,
    info,
    install,
    busy,
    downloading: install === 'downloading',
    progress: info?.progress ?? null,
    error,
    warning,
    available,
    ready,
    downloadModel,
    cancelModelDownload,
    deleteModel,
    refreshModel,
  }
}
