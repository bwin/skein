// The shape of a mock gallery scenario: what the gallery lists, and the views
// a scenario steps through.
import type {
  CompactionUiState,
  SessionMeta,
  SessionStatus,
  SessionsConnection,
} from '../../sessions'
import type { AppSettings } from '../../settings'
import type { ReplayEvent } from '../../types'

export type MockGroup = 'subagents' | 'session shell' | 'components'

export interface MockView {
  id: string
  label: string
  hint: string
  events?: ReplayEvent[]
  status?: SessionStatus
  requesting?: boolean
  stopping?: boolean
  composerError?: string | null
  /** Mock compaction surface; the durable seam comes from the events. */
  compaction?: CompactionUiState | null
  /** Default queued prompt count for the compaction fixture. */
  compactionQueue?: number
  /** The session list of a shell view; a session view has just its own. */
  sessions?: SessionMeta[]
  /** The text in the session list's filter field. */
  filter?: string
  /** How the app reaches its server in this view. */
  connection?: SessionsConnection
}

export interface MockScenario {
  id: string
  group: MockGroup
  kind:
    | 'session'
    | 'states'
    | 'queue-playground'
    | 'attachment-playground'
    | 'tooltip-playground'
    | 'thinking-playground'
    | 'draft'
    | 'first-turn'
    | 'crew-two'
    | 'compaction'
    | 'replay'
  title: string
  blurb: string
  views: MockView[]
  meta?: SessionMeta
  /** The first task card opens on entry; the pane has no prop for it. */
  openFirstTask?: boolean
  /** Every tool group opens on entry. */
  openToolGroups?: boolean
  /** Shows the minimap turn-number switch. */
  turnModeSwitch?: boolean
  advanceLabel?: string
  quickFocus?: { taskId: string; label: string }
  notes?: string[]
  /** Session scenarios show the real crew rail unless a focused view opts out. */
  showCrew?: boolean
  /** Settings the scenario changes from the defaults. */
  settings?: Partial<AppSettings>
}

