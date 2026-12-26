// Narrow, sandbox-compatible preload for local dictation.
//
// The renderer gets exactly one bridge (`window.skeinStt`). Audio chunks and
// control messages travel over narrow IPC; the main process only validates and
// relays them to the `skein-stt` utility process. The model manager calls stay
// in the main process; no Node API is exposed.
'use strict'

const { contextBridge, ipcRenderer } = require('electron')

const EVENT_TYPES = new Set([
  'partial',
  'final',
  'state',
  'error',
  'cancelled',
  'model-progress',
])
const listeners = new Map(
  Array.from(EVENT_TYPES, (type) => [type, new Set()]),
)

ipcRenderer.on('skein-stt:event', (_event, message) => {
  if (!message || typeof message !== 'object') return
  const set = listeners.get(message.type)
  if (!set) return
  for (const listener of set) {
    try {
      listener(message)
    } catch (error) {
      console.error('[stt-preload] listener failed', error)
    }
  }
})

function subscribe(type) {
  return (listener) => {
    if (typeof listener !== 'function') return () => {}
    const set = listeners.get(type)
    set.add(listener)
    return () => set.delete(listener)
  }
}

contextBridge.exposeInMainWorld('skeinStt', {
  // Full model + worker status. Superset of the old availability payload.
  available: () => ipcRenderer.invoke('skein-stt:info'),
  modelStatus: () => ipcRenderer.invoke('skein-stt:model-status'),
  downloadModel: () => ipcRenderer.invoke('skein-stt:model-download'),
  cancelModelDownload: () => ipcRenderer.invoke('skein-stt:model-cancel'),
  deleteModel: () => ipcRenderer.invoke('skein-stt:model-delete'),
  onModelProgress: subscribe('model-progress'),
  // Resolves to { ok } or { ok: false, code, message, modelPath }. The worker
  // loads the model lazily on the first start.
  start: (sessionId) => ipcRenderer.invoke('skein-stt:start', sessionId),
  // 16 kHz mono Float32. Cloned once into the preload world, then sent on.
  audio: (sessionId, samples) =>
    ipcRenderer.send('skein-stt:command', { type: 'audio', sessionId, samples }),
  stop: (sessionId) =>
    ipcRenderer.send('skein-stt:command', { type: 'stop', sessionId }),
  cancel: (sessionId) =>
    ipcRenderer.send('skein-stt:command', { type: 'cancel', sessionId }),
  onPartial: subscribe('partial'),
  onFinal: subscribe('final'),
  onState: subscribe('state'),
  onError: subscribe('error'),
  onCancelled: subscribe('cancelled'),
})
