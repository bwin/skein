import { useEffect } from 'react'
import { useReplayStore } from './store'

/** Advances the replay clock while it plays, at the chosen speed. */
export function usePlayback(): void {
  const playing = useReplayStore((state) => state.playing)
  const data = useReplayStore((state) => state.data)

  useEffect(() => {
    if (!playing || !data) return
    let lastFrame = performance.now()
    let frame = 0

    const tick = (now: number) => {
      const state = useReplayStore.getState()
      if (!state.playing || !state.data) return

      const elapsed = Math.max(0, now - lastFrame)
      lastFrame = now
      const next = Math.min(state.data.durationMs, state.timeMs + elapsed * state.speed)
      state.setTime(next)
      if (next >= state.data.durationMs) {
        state.pause()
        return
      }
      frame = requestAnimationFrame(tick)
    }

    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, data])
}
