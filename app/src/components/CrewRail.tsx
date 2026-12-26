import { memo } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { ReplayModel, TaskInfo, TaskStatus } from '../model'
import {
  getTaskElapsedMs,
  getTaskSummary,
  isActiveStatus,
  taskStatus,
} from '../model'
import type { SessionMeta, SessionStatus } from '../sessions'
import {
  formatCost,
  formatDuration,
  formatTokens,
  summaryPreview,
} from '../format'
import { CREW_PICKER_LABEL } from '../platform'
import { selectBranchStats } from '../selectors/stats'
import { sessionWord, statusTone, taskWord } from '../status'
import type { SessionStatusFlags } from '../status'
import { Tooltip } from './Tooltip'
import { countOf } from './transcript/count-of'
import { EmptyState } from './ui/EmptyState'
import { PickerBadge, PickerStrip } from './ui/PickerHud'
import { StatusDot } from './ui/StatusDot'

export interface CrewHotkeys {
  active: boolean
  prefix: string
  exactIndex: number | null
}

interface CrewRailProps {
  model: ReplayModel
  /** Production passes the session shell; the mock gallery omits it. */
  session?: SessionMeta
  status?: SessionStatus
  /** The transient flags of the session, so the card prints the header's word. */
  statusFlags?: SessionStatusFlags
  costUsd?: number | null
  messages?: number
  turns?: number
  agents?: number
  selectedTaskId?: string | null
  onSelectTask?: (taskId: string | null) => void
  resizer?: ReactNode
  /** The Alt crew picker state; inactive while the picker is not up. */
  hotkeys?: CrewHotkeys
}

export interface CrewItem {
  task: TaskInfo
  status: TaskStatus
  /** Tree depth used for indentation; spawnDepth or the parent chain wins. */
  depth: number
}

/**
 * The rail's stable tree order. SessionView numbers this list for the crew
 * picker, so the rail and the picker can never disagree about a position.
 */
export function crewOrder(model: ReplayModel): CrewItem[] {
  return orderCrew(
    Object.values(model.tasks).filter(
      (task) => task.taskType === 'local_agent',
    ),
  )
}

function orderCrew(tasks: TaskInfo[]): CrewItem[] {
  const byId = new Map(tasks.map((task) => [task.taskId, task]))
  const children = new Map<string, TaskInfo[]>()
  const roots: TaskInfo[] = []

  for (const task of tasks) {
    const parent =
      task.parentTaskId && byId.has(task.parentTaskId)
        ? task.parentTaskId
        : null
    if (!parent) {
      roots.push(task)
      continue
    }
    const list = children.get(parent) ?? []
    list.push(task)
    children.set(parent, list)
  }

  const sort = (left: TaskInfo, right: TaskInfo) =>
    left.spawnOrder - right.spawnOrder ||
    left.description.localeCompare(right.description)

  roots.sort(
    (left, right) =>
      (left.spawnDepth || 1) - (right.spawnDepth || 1) || sort(left, right),
  )
  for (const list of children.values()) list.sort(sort)

  const out: CrewItem[] = []
  const seen = new Set<string>()

  const walk = (task: TaskInfo, depth: number) => {
    if (seen.has(task.taskId)) return
    seen.add(task.taskId)
    const itemDepth = Math.max(depth, task.spawnDepth || 1)
    out.push({ task, status: taskStatus(task), depth: itemDepth })
    for (const child of children.get(task.taskId) ?? []) {
      walk(child, itemDepth + 1)
    }
  }

  for (const root of roots) walk(root, root.spawnDepth || 1)

  // A cycle or a missing parent stamp must never hide a task from the rail.
  const leftovers = tasks
    .filter((task) => !seen.has(task.taskId))
    .sort(sort)
  for (const task of leftovers) walk(task, task.spawnDepth || 1)

  return out
}

export const CrewRail = memo(function CrewRail({
  model,
  session,
  status,
  statusFlags,
  costUsd,
  messages = 0,
  turns = 0,
  agents = 0,
  selectedTaskId = null,
  onSelectTask,
  resizer,
  hotkeys,
}: CrewRailProps) {
  const crew = crewOrder(model)
  const mainWord = sessionWord(status ?? 'idle', statusFlags)

  const activeCount = crew.filter((item) => isActiveStatus(item.status)).length
  const doneCount = crew.length - activeCount
  const mainSelected = selectedTaskId === null
  const showMain = Boolean(session && status && onSelectTask)
  const hotkeysActive = hotkeys?.active === true
  const exactIndex = hotkeysActive ? hotkeys.exactIndex : null
  const mainExact = exactIndex === 1

  const choose = (taskId: string | null) => {
    onSelectTask?.(taskId)
  }

  const hotkeyTarget =
    exactIndex === null
      ? ''
      : exactIndex === 1
        ? session?.title ?? 'main session'
        : crew[exactIndex - 2]?.task.description ?? ''

  // At ≤900px the rail is a horizontal strip capped at 30vh. The picker HUD
  // adds exactly 31px of chrome at its bottom; without extending the cap the
  // flex list absorbs that height and squashes every compact card (59px → 28px
  // at 480×400). Growing the cap by the HUD height restores the list exactly,
  // so card heights are unchanged. Wider layouts have no cap or enough room.
  const extendsStripCap =
    hotkeysActive &&
    typeof window !== 'undefined' &&
    window.innerWidth <= 900

  return (
    <aside
      className="rail"
      aria-label="Agent crew"
      style={extendsStripCap ? { maxHeight: 'calc(30vh + 31px)' } : undefined}
    >
      {resizer}
      <div className="rail-head">
        <div>
          <div className="rail-title">crew</div>
          <div className="rail-subtitle">
            {showMain
              ? `main + ${countOf(crew.length, 'agent')}`
              : countOf(crew.length, 'agent')}
          </div>
        </div>
        <div className="rail-counts">
          <span className={activeCount > 0 ? 'rail-count is-active' : 'rail-count'}>
            {activeCount} active
          </span>
          <span className="rail-count">{doneCount} done</span>
        </div>
      </div>

      <div className="rail-list">
        {showMain && session && status ? (
          <Tooltip content={session.title}>
            <button
              type="button"
              className={`crew-card crew-main${mainSelected ? ' is-selected' : ''}${
                hotkeysActive ? ' is-hotkey-row' : ''
              }${mainExact ? ' is-hotkey-exact' : ''}`}
              onClick={() => choose(null)}
              aria-pressed={mainSelected}
            >
              {hotkeysActive ? <PickerBadge position={1} exact={mainExact} /> : null}
              <div className="crew-status-line">
                <StatusDot word={mainWord} />
                <span
                  className="crew-status-text"
                  data-tone={statusTone(mainWord)}
                >
                  {mainWord}
                </span>
                <span className="crew-status-spacer" />
                <span className="crew-open">{mainSelected ? 'open' : 'main'}</span>
              </div>

              <div className="crew-title">{session.title}</div>

              <div className="crew-stats crew-main-stats">
                <span className="crew-id">main session</span>
                {costUsd !== null && costUsd !== undefined ? (
                  <span>{formatCost(costUsd)}</span>
                ) : null}
                <span>{countOf(agents, 'agent')}</span>
                <span>{countOf(messages, 'msg')}</span>
                <span>{countOf(turns, 'turn')}</span>
              </div>
            </button>
          </Tooltip>
        ) : null}

        {crew.length === 0 ? (
          <EmptyState
            density="compact"
            title="No agents in this session."
            note="Subagent tasks appear here when Claude delegates."
          />
        ) : (
          crew.map(({ task, status: taskState, depth }, index) => {
            const active = isActiveStatus(taskState)
            const selected = task.taskId === selectedTaskId
            const number = index + 2
            const exact = hotkeysActive && exactIndex === number
            const stats = selectBranchStats(model, task)
            const elapsed = getTaskElapsedMs(task)
            const summary = getTaskSummary(task)
            const word = taskWord(taskState)

            return (
              <Tooltip
                key={task.taskId}
                content={`Open ${task.description} in the branch view`}
              >
                <button
                  type="button"
                  className={`crew-card${selected ? ' is-selected' : ''}${
                    hotkeysActive ? ' is-hotkey-row' : ''
                  }${exact ? ' is-hotkey-exact' : ''}`}
                  data-tone={active ? statusTone(word) : undefined}
                  data-depth={depth}
                  style={
                    {
                      '--crew-depth': `${Math.max(0, depth - 1) * 14}px`,
                    } as CSSProperties
                  }
                  onClick={() => choose(task.taskId)}
                  aria-pressed={selected}
                >
                  {hotkeysActive ? (
                    <PickerBadge position={number} exact={exact} />
                  ) : null}
                  <div className="crew-status-line">
                    <StatusDot word={word} />
                    <span className="crew-status-text" data-tone={statusTone(word)}>
                      {word}
                    </span>
                    <span className="crew-depth">depth {depth}</span>
                    {task.isBackgrounded ? (
                      <span className="tag tag-async">async</span>
                    ) : null}
                    <span className="crew-status-spacer" />
                    <span className="crew-open">{selected ? 'open' : 'view'}</span>
                  </div>

                  <div className="crew-title">{task.description}</div>

                  {active ? (
                    <>
                      {task.progressDescription ? (
                        <div className="crew-progress">{task.progressDescription}</div>
                      ) : null}
                      <div className="crew-stats">
                        <span className="crew-id">{task.taskId.slice(0, 7)}</span>
                        {stats.cost !== null ? <span>{formatCost(stats.cost)}</span> : null}
                        {stats.agents > 0 ? (
                          <span>{countOf(stats.agents, 'agent')}</span>
                        ) : null}
                        <span>{formatTokens(stats.tokens)} tok</span>
                        <span>{countOf(stats.calls, 'call')}</span>
                        <span>{formatDuration(elapsed)}</span>
                        {task.lastToolName ? <span>last {task.lastToolName}</span> : null}
                      </div>
                    </>
                  ) : (
                    <>
                      {summary ? (
                        <div className="crew-summary">{summaryPreview(summary)}</div>
                      ) : null}
                      <div className="crew-stats crew-stats-final">
                        <span className="crew-id">{task.taskId.slice(0, 7)}</span>
                        {stats.cost !== null ? <span>{formatCost(stats.cost)}</span> : null}
                        {stats.agents > 0 ? (
                          <span>{countOf(stats.agents, 'agent')}</span>
                        ) : null}
                        <span>{formatTokens(stats.tokens)} tok</span>
                        <span>{countOf(stats.calls, 'call')}</span>
                        <span>{formatDuration(elapsed)}</span>
                        <span className="crew-type">{task.subagentType}</span>
                      </div>
                    </>
                  )}
                </button>
              </Tooltip>
            )
          })
        )}
      </div>

      {hotkeysActive ? (
        <PickerStrip
          label={CREW_PICKER_LABEL}
          prefix={hotkeys?.prefix ?? ''}
          target={exactIndex !== null ? `crew ${exactIndex} · ${hotkeyTarget}` : null}
        />
      ) : null}
    </aside>
  )
})
