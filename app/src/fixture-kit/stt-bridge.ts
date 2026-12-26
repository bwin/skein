// Dictation without Electron: the model states as data, and a local
// `window.skeinStt` so the production hooks run over a fixture.
import type {
  SkeinSttBridge,
  SttModelProgressEvent,
  SttModelStatus,
} from '../stt'

const BYTES = 71_303_168

const READY: SttModelStatus = {
  available: true,
  modelPath: 'D:\\fixture\\stt\\kroko-en',
  missing: [],
  state: 'ready',
  managed: true,
  override: false,
  modelId: 'kroko-en-32m',
  modelVersion: '1.0.0',
  runtime: 'sherpa-onnx',
  installedBytes: BYTES,
  expectedBytes: BYTES,
  archiveBytes: BYTES,
  license: {
    name: 'Kroko.ai Community License',
    url: 'https://kroko.ai/license',
    attribution: 'Speech recognition by Kroko.ai',
  },
  install: 'ready',
  progress: null,
  error: null,
}

const ABSENT: SttModelStatus = {
  ...READY,
  available: false,
  install: 'idle',
  installedBytes: 0,
}

/** One status per state of Settings → Dictation; no bridge is the sixth. */
export const STT_STATUS = {
  ready: READY,
  missing: ABSENT,
  installing: {
    ...ABSENT,
    install: 'downloading',
    installedBytes: 31_200_000,
    progress: {
      receivedBytes: 31_200_000,
      totalBytes: BYTES,
      percent: 44,
      bytesPerSecond: 5_400_000,
      resumed: true,
    },
  },
  unmanaged: {
    ...ABSENT,
    managed: false,
    override: true,
    modelPath: 'D:\\models\\kroko-en',
  },
  error: {
    ...ABSENT,
    install: 'error',
    error: {
      code: 'download-failed',
      message: 'The model download was interrupted by a network error.',
    },
  },
} satisfies Record<string, SttModelStatus>

type ProgressListener = (event: SttModelProgressEvent) => void

const unsubscribed = () => () => {}

/**
 * A bridge whose model actions work on local state. Recording is refused on
 * purpose: a start that succeeds would make the hook open the microphone.
 */
export function createSttBridge(initial: SttModelStatus): SkeinSttBridge {
  let status = initial
  const listeners = new Set<ProgressListener>()

  const become = (next: SttModelStatus) => {
    status = next
    for (const listener of listeners) {
      listener({
        type: 'model-progress',
        phase: next.install,
        receivedBytes: next.installedBytes,
        totalBytes: next.expectedBytes,
        percent: next.available ? 100 : 0,
        bytesPerSecond: null,
        resumed: false,
      })
    }
    return Promise.resolve({ ok: true })
  }

  return {
    available: () => Promise.resolve(status),
    modelStatus: () => Promise.resolve(status),
    downloadModel: () => become(READY),
    cancelModelDownload: () => become(ABSENT),
    deleteModel: () => become(ABSENT),
    onModelProgress: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    start: () =>
      Promise.resolve({
        ok: false,
        code: 'fixture',
        message: 'Fixture page: the microphone stays off.',
      }),
    audio: () => {},
    stop: () => {},
    cancel: () => {},
    onPartial: unsubscribed,
    onFinal: unsubscribed,
    onState: unsubscribed,
    onError: unsubscribed,
    onCancelled: unsubscribed,
  }
}

/**
 * Put a bridge on this page (`null`: none, as in a browser) and return the
 * function that restores what was there. The hooks look the bridge up when
 * they mount, so seed it before the component renders.
 *
 * Browser pages only: the Electron preload's bridge cannot be replaced, and a
 * fixture must not run over the real one.
 */
export function seedSttBridge(
  status: SttModelStatus | null = STT_STATUS.ready,
): () => void {
  const previous = window.skeinStt
  const next = status ? createSttBridge(status) : undefined
  if (!Reflect.set(window, 'skeinStt', next) || window.skeinStt !== next) {
    throw new Error('fixture page: the desktop dictation bridge cannot be replaced')
  }
  return () => {
    window.skeinStt = previous
  }
}
