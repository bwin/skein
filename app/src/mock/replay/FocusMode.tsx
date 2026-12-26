import { memo, useEffect, useRef } from 'react'
import type { ReplayModel } from '../../model'
import {
  getTaskElapsedMs,
  getTaskSummary,
  getTaskUsage,
  isActiveStatus,
  taskAncestors,
  taskStatus,
} from '../../model'
import { formatDuration, formatTokens } from '../../format'
import { EntryList } from '../../components/Transcript'
import { Handback } from '../../components/Handback'
import { StatusBadge } from '../../components/StatusBadge'
import { useHotkeys } from '../../hotkeys'

interface FocusModeProps {
  model: ReplayModel
  taskId: string
  onFocus: (taskId: string) => void
  onClose: () => void
}

export const FocusMode = memo(function FocusMode({ model, taskId, onFocus, onClose }: FocusModeProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const task = model.tasks[taskId]
  const branch = task ? model.branches[task.toolUseId] : undefined
  const entries = branch?.entries ?? []
  const ancestors = task ? taskAncestors(model.tasks, taskId) : []

  useHotkeys('modal', { onEscape: onClose }, { blocking: true })

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [taskId])

  const goBack = () => {
    if (task?.parentTaskId && model.tasks[task.parentTaskId]) {
      onFocus(task.parentTaskId)
      return
    }
    onClose()
  }

  if (!task) {
    return (
      <div className="focus-overlay" role="dialog" aria-modal="true" aria-label="Agent focus">
        <div className="focus-head">
          <button type="button" className="btn" onClick={onClose}>
            close
          </button>
          <span className="focus-missing">Task not started at this replay point.</span>
        </div>
      </div>
    )
  }

  const status = taskStatus(task)
  const usage = getTaskUsage(task)
  const elapsed = getTaskElapsedMs(task)
  const summary = getTaskSummary(task)
  const active = isActiveStatus(status)

  return (
    <div
      className="focus-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Agent branch: ${task.description}`}
    >
      <div className="focus-head">
        <button type="button" className="btn" onClick={goBack}>
          back
        </button>
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <button type="button" className="crumb" onClick={onClose}>
            main
          </button>
          {ancestors.map((ancestor) => (
            <span className="crumb-group" key={ancestor.taskId}>
              <span className="crumb-sep">›</span>
              <button
                type="button"
                className={
                  ancestor.taskId === task.taskId ? 'crumb is-current' : 'crumb'
                }
                onClick={() => onFocus(ancestor.taskId)}
                aria-current={ancestor.taskId === task.taskId ? 'page' : undefined}
              >
                {ancestor.description}
              </button>
            </span>
          ))}
        </nav>
        <span className="focus-head-spacer" />
        <span className="focus-esc">esc</span>
        <button type="button" className="btn" onClick={onClose}>
          close
        </button>
      </div>

      <div className="focus-scroll" ref={scrollRef}>
        <div className="focus-body">
          <header className="focus-task-head">
            <div className="focus-kicker">
              <span>agent branch</span>
              <span>depth {task.spawnDepth}</span>
              <span>{task.subagentType}</span>
              <span className="focus-id">{task.taskId}</span>
              {task.isBackgrounded ? <span className="tag tag-async">async</span> : null}
            </div>
            <h1 className="focus-title">{task.description}</h1>
            <div className="focus-status-line">
              <StatusBadge status={status} />
              <span className="focus-stat">
                {formatTokens(usage?.total_tokens)} tok
              </span>
              <span className="focus-stat">{usage?.tool_uses ?? 0} calls</span>
              <span className="focus-stat">{formatDuration(elapsed)}</span>
              {active && task.lastToolName ? (
                <span className="focus-stat">last {task.lastToolName}</span>
              ) : null}
            </div>

            {task.progressDescription && active ? (
              <div className="focus-progress">{task.progressDescription}</div>
            ) : null}

            <div className="focus-section-label">prompt</div>
            <div className="focus-prompt">{task.prompt || '(prompt not captured)'}</div>

            {summary ? (
              <div className="focus-summary">
                <Handback
                  text={summary}
                  label={task.isBackgrounded ? 'background report' : undefined}
                />
              </div>
            ) : null}

            {status === 'async-launched' && !summary ? (
              <div className="task-note">
                Launched in background. The branch is open until its
                <code>task_notification</code> arrives.
              </div>
            ) : null}
          </header>

          <div className="focus-transcript-head">
            <span className="focus-section-label">branch transcript</span>
            <span className="focus-block-count">
              {entries.length} block{entries.length === 1 ? '' : 's'}
            </span>
          </div>

          {entries.length > 0 ? (
            <EntryList entries={entries} model={model} onFocus={onFocus} nested />
          ) : (
            <div className="empty-state focus-empty">
              <div className="empty-title">No forwarded child messages.</div>
              <div className="empty-note">
                The lifecycle events still describe this task; the capture has no
                branch text or tool calls.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
})
