import { useLayoutEffect, useState } from 'react'
import { seedSttBridge } from '../../fixture-kit/stt-bridge'
import type { StoryPlatform } from './types'

/**
 * The app surface has a dictation bridge, the web surface has none. The
 * composer looks for it when it mounts, so it waits until this is true.
 */
export function useDictationBridge(platform: StoryPlatform): boolean {
  const [seeded, setSeeded] = useState<StoryPlatform | null>(null)
  useLayoutEffect(() => {
    setSeeded(platform)
    if (platform === 'app') return seedSttBridge()
  }, [platform])
  return seeded === platform
}
