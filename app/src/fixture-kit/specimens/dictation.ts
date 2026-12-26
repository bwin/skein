// Dictation values for components that take them as props. A component that
// reads the bridge itself is seeded with `seedSttBridge` instead.
import type { SttModelStatus } from '../../stt'
import type { Dictation } from '../../useDictation'
import { isDictationModelReady, type DictationModel } from '../../useDictationModel'
import { STT_STATUS } from '../stt-bridge'

const noop = () => {}
const noopAsync = async () => {}

const MODEL_ACTIONS = {
  downloadModel: noopAsync,
  cancelModelDownload: noopAsync,
  deleteModel: noopAsync,
  refreshModel: noopAsync,
}

/**
 * A fully local fake Dictation. The storybook never calls the STT bridge, and
 * every action is a no-op, so the mic can be rendered without touching audio
 * hardware or the model download path.
 */
export const SB_DICTATION: Dictation = {
  supported: true,
  info: STT_STATUS.ready,
  phase: 'idle',
  busy: false,
  readOnly: false,
  statusLabel: '',
  error: null,
  modelWarning: null,
  modelInstall: 'ready',
  modelBusy: false,
  downloading: false,
  modelProgress: null,
  modelError: null,
  ...MODEL_ACTIONS,
  start: noopAsync,
  stop: noop,
  cancel: noop,
}

/** The `DictationModel` the production hook derives from a bridge status. */
function modelFor(info: SttModelStatus | null): DictationModel {
  const install = info?.install ?? 'idle'
  const downloading = install === 'downloading'
  const warning =
    info && !info.available && !info.managed
      ? `model missing at ${info.modelPath}`
      : null
  const supported = info !== null
  return {
    supported,
    info,
    install,
    busy: downloading,
    downloading,
    progress: info?.progress ?? null,
    error: info?.error?.message ?? null,
    warning,
    available: Boolean(info?.available) || install === 'ready',
    ready: isDictationModelReady({
      supported,
      info,
      install,
      installing: downloading,
      warning,
    }),
    ...MODEL_ACTIONS,
  }
}

/** The six static setup states in Settings → Dictation. */
export const SB_DICTATION_SETUP_STATES = {
  unavailable: modelFor(null),
  missing: modelFor(STT_STATUS.missing),
  installing: modelFor(STT_STATUS.installing),
  unmanaged: modelFor(STT_STATUS.unmanaged),
  error: modelFor(STT_STATUS.error),
  ready: modelFor(STT_STATUS.ready),
}
