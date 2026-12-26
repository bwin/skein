// What a fixture page installs before it imports a store, the app or a gallery.
//
// The order matters: `sessions.ts` reads storage while it is imported, and a
// component may act as soon as it mounts. `main.tsx` awaits this module first.
// Keep its imports to modules that hold no store.
import { installMemoryStorage } from '../storage'
import { installFixtureClock } from './clock'
import { installNetworkGuard } from './network-guard'

export function installFixturePage(): void {
  installNetworkGuard()
  installMemoryStorage()
  installFixtureClock()
}
