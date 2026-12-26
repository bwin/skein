'use strict'

// Narrow preload bridge for the standalone prototype.
// The renderer sees one object (`window.sttProto`) and no Node API.

const { contextBridge, ipcRenderer } = require('electron')

const listeners = new Set()

ipcRenderer.on('stt:event', (_event, message) => {
  if (!message || typeof message !== 'object') return
  for (const listener of listeners) {
    try {
      listener(message)
    } catch (error) {
      console.error('[stt-glossary-preload] listener failed', error)
    }
  }
})

contextBridge.exposeInMainWorld('sttProto', {
  info: () => ipcRenderer.invoke('stt:info'),
  configure: (words) => ipcRenderer.invoke('stt:configure', words),
  start: () => ipcRenderer.invoke('stt:start'),
  audio: (samples) => ipcRenderer.send('stt:audio', samples),
  stop: () => ipcRenderer.invoke('stt:stop'),
  cancel: () => ipcRenderer.invoke('stt:cancel'),
  onEvent: (listener) => {
    if (typeof listener !== 'function') return () => {}
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
})
