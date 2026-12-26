// The storybook's seed: four sessions in the real stores, with the actions of
// `src/fixture-kit/store`. The page itself (guard, storage, clock) is prepared
// in `main.tsx`, before this module loads.
import { installNetworkGuard } from '../fixture-kit/network-guard'
import { resetStores } from '../fixture-kit/scenario'
import { useSessionsStore } from '../sessions'
import {
  SB_DRAFT,
  SB_LOADED,
  SB_QUEUES,
  SB_SESSIONS,
  SB_SESSION_SETTINGS,
  SB_SETTINGS,
  SB_STATES,
} from '../fixture-kit/specimens/store-records'
import { SB_SESSION_ID } from '../fixture-kit/specimens/audit-session'

export { installNetworkGuard }
export { useLiveSession } from '../fixture-kit/use-live-session'

export const HARNESS_DRAFT = SB_DRAFT
export const HARNESS_SESSION_ID = SB_SESSION_ID

let installed = false

/** Seed once per page: a second call keeps what the reader changed. */
export function installHarness(): void {
  if (installed) return
  installed = true
  resetStores()
  useSessionsStore.setState({
    sessions: SB_SESSIONS,
    states: SB_STATES,
    loaded: SB_LOADED,
    queues: SB_QUEUES,
    sessionSettings: SB_SESSION_SETTINGS,
    settings: SB_SETTINGS,
    selectedId: SB_SESSION_ID,
    defaultCwd: SB_SETTINGS.defaultCwd,
    lastCwd: SB_SETTINGS.defaultCwd,
  })
}
