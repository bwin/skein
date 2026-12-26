// Microphone capture worklet.
//
// Runs on the audio rendering thread and only batches input frames; it does no
// recognition and no resampling. The main thread resamples to 16 kHz (or uses
// the AudioContext rate directly when Chromium honours 16 kHz) and cuts 100 ms
// chunks for the STT worker.
//
// Loaded from an asset URL by `useDictation.ts`, so the same file works in the
// Vite dev server and in the built app.
class SkeinSttCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.frame = new Float32Array(1024)
    this.filled = 0
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0]
    if (!channel || channel.length === 0) return true

    let offset = 0
    while (offset < channel.length) {
      const take = Math.min(channel.length - offset, this.frame.length - this.filled)
      this.frame.set(channel.subarray(offset, offset + take), this.filled)
      this.filled += take
      offset += take
      if (this.filled === this.frame.length) {
        // Copy before transferring: the worklet reuses `this.frame`.
        this.port.postMessage(this.frame.slice())
        this.filled = 0
      }
    }
    return true
  }
}

registerProcessor('skein-stt-capture', SkeinSttCaptureProcessor)
