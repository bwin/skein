// Models and single entries read out of the primary storybook session.
import {
  buildModel,
  buildTurnFooters,
  type Entry,
  type ReplayModel,
  type TaskInfo,
} from '../../model'
import { STARTED_AT } from '../workspace'
import { SB_LIVE_EVENTS, SB_QUEUED_PAUSED, queuedRow } from './audit-queue'
import {
  SB_RAW_EVENTS,
  SB_RUNNING_EVENT_COUNT,
  SB_TASK_TOOL_ID,
} from './audit-session'

export const SB_MODEL: ReplayModel = buildModel(SB_RAW_EVENTS)

export const SB_LIVE_MODEL: ReplayModel = buildModel(
  SB_LIVE_EVENTS.map((entry) => entry.event),
)

export const SB_RUNNING_MODEL: ReplayModel = buildModel(
  SB_RAW_EVENTS.slice(0, SB_RUNNING_EVENT_COUNT),
)

export const SB_PENDING_MODEL: ReplayModel = buildModel(
  SB_RAW_EVENTS.filter((event) => event.type !== 'result'),
)

export const SB_TURN_FOOTERS = buildTurnFooters(SB_LIVE_MODEL, SB_LIVE_EVENTS, {
  effort: 'high',
  startedAt: STARTED_AT,
})

export const SB_TASK: TaskInfo | undefined =
  SB_MODEL.tasksByToolUseId[SB_TASK_TOOL_ID]
export const SB_BRANCH_ENTRIES = SB_MODEL.branches[SB_TASK_TOOL_ID]?.entries ?? []

export const SB_PROMPT_ENTRY: Entry | undefined = SB_MODEL.entries.find(
  (entry) => entry.kind === 'text' && entry.role === 'user',
)
export const SB_ATTACHMENT_ENTRY: Entry | undefined = SB_MODEL.entries.find(
  (entry) =>
    entry.kind === 'text' &&
    entry.role === 'user' &&
    (entry.attachments?.length ?? 0) > 0,
)
export const SB_ASSISTANT_ENTRY: Entry | undefined = SB_MODEL.entries.find(
  (entry) => entry.kind === 'text' && entry.role === 'assistant',
)
export const SB_QUEUED_ENTRY: Entry | undefined = SB_LIVE_MODEL.entries.find(
  (entry) => entry.kind === 'text' && entry.queueState === 'queued',
)
export const SB_PAUSED_QUEUED_ENTRY: Entry | undefined = buildModel([
  queuedRow(SB_QUEUED_PAUSED).event,
]).entries.find((entry) => entry.kind === 'text' && entry.queuePaused === true)
