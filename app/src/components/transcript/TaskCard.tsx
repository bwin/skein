import { useCallback, type MutableRefObject } from 'react'
import type { Entry, ReplayModel, TaskInfo, ToolEntry } from '../../model'
import {
  getTaskSummary,
  isActiveStatus,
  stringField,
  taskStatus,
} from '../../model'
import { useAnchoredDisclosure } from '../../ui/useAnchoredDisclosure'
import { Handback } from '../Handback'
import { taskMapStatus } from './task-display'
import { TaskKicker } from './TaskKicker'
import { BranchSection, PromptSection } from './TaskSections'

const NO_ENTRIES: Entry[] = []

/** Both toggles collapse into the card, so both keep the card's top in view. */
function useCardDisclosures(branchOpen: boolean) {
  const prompt = useAnchoredDisclosure<HTMLElement>()
  const branch = useAnchoredDisclosure<HTMLElement>({ defaultOpen: branchOpen })
  const promptAnchor = prompt.anchorRef
  const branchAnchor = branch.anchorRef
  const cardRef = useCallback(
    (card: HTMLElement | null) => {
      for (const anchor of [promptAnchor, branchAnchor]) {
        const ref = anchor as MutableRefObject<HTMLElement | null>
        ref.current = card
      }
    },
    [promptAnchor, branchAnchor],
  )
  return { prompt, branch, cardRef }
}

/** A subagent of the viewed agent: its state, prompt, transcript and report. */
export function TaskCard({
  entry,
  task,
  model,
  onFocus,
  initialExpandedTaskUseId,
  turn,
  baseDepth,
}: {
  entry: ToolEntry
  task: TaskInfo | undefined
  model: ReplayModel
  onFocus: (taskId: string) => void
  initialExpandedTaskUseId?: string
  turn?: number
  /** Depth of the agent whose transcript holds the card; see `Transcript`. */
  baseDepth?: number
}) {
  const { prompt, branch, cardRef } = useCardDisclosures(
    entry.toolUseId === initialExpandedTaskUseId,
  )
  const status = task ? taskStatus(task) : 'queued'
  const description =
    task?.description || stringField(entry.input, 'description') || 'Untitled agent'
  const promptText = task?.prompt || stringField(entry.input, 'prompt')
  const background =
    task?.isBackgrounded === true || entry.input.run_in_background === true
  const summary = getTaskSummary(task, entry)
  const branchEntries = model.branches[entry.toolUseId]?.entries ?? NO_ENTRIES

  return (
    <section
      className={`task-card status-${status}`}
      data-mm-kind="task"
      data-mm-status={taskMapStatus(status)}
      data-mm-depth={task?.spawnDepth ?? 1}
      data-block="task"
      data-block-open="true"
      data-turn={turn}
      ref={cardRef}
    >
      <div className="task-head" data-block-head="task">
        <TaskKicker
          entry={entry}
          task={task}
          status={status}
          background={background}
          unreported={task?.asyncLaunched === true && !summary}
          denied={model.denials[entry.toolUseId]?.message}
          onOpen={onFocus}
        />
        <div className="task-title-row">
          <div className="task-title">{description}</div>
          {isActiveStatus(status) && task?.progressDescription ? (
            <span className="task-progress-live">
              {task.progressDescription}
            </span>
          ) : null}
        </div>
      </div>

      {status === 'async-launched' && !summary ? (
        <div className="task-note">
          Launched in background. The immediate tool_result is an acknowledgement;
          waiting for <code>task_notification</code>.
        </div>
      ) : null}

      {promptText ? (
        <PromptSection
          text={promptText}
          toolUseId={entry.toolUseId}
          disclosure={prompt}
        />
      ) : null}

      {branchEntries.length > 0 ? (
        <BranchSection
          entries={branchEntries}
          task={task}
          model={model}
          onFocus={onFocus}
          initialExpandedTaskUseId={initialExpandedTaskUseId}
          baseDepth={baseDepth}
          disclosure={branch}
        />
      ) : null}

      {summary ? (
        <div className="task-summary">
          <Handback
            text={summary}
            label={background ? 'background report' : 'hand-back'}
          />
        </div>
      ) : null}
    </section>
  )
}
