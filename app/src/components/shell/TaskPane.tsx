import { useMemo } from 'react'
import { buildBranchTurnFooters, getTaskSummary } from '../../model'
import type { Entry, ReplayModel, TaskInfo } from '../../model'
import { useSessionsStore } from '../../sessions'
import type { LoadedSession } from '../../sessions'
import { useStickToBottom } from '../../ui/useStickToBottom'
import { Handback } from '../Handback'
import { SessionMinimap } from '../SessionMinimap'
import { TaskPrompt, Transcript } from '../Transcript'
import { BRANCH_EMPTY } from './empty-content'

const EMPTY_ENTRIES: Entry[] = []

interface TaskPaneProps {
  model: ReplayModel
  task: TaskInfo
  loaded: LoadedSession | undefined
  onSelectTask: (taskId: string | null) => void
}

/** One subagent's transcript, with its prompt and its report as blocks in it. */
export function TaskPane({ model, task, loaded, onSelectTask }: TaskPaneProps) {
  const wide = useSessionsStore((store) => store.settings.wideMinimap)
  const follow = useStickToBottom(task.taskId)
  const entries = model.branches[task.toolUseId]?.entries ?? EMPTY_ENTRIES

  // Real child model/effort, shared run boundaries with the root. A child
  // JSONL has no result events, so per-turn duration/cost/clock stay null and
  // render as em-dashes; the parent's totals are never borrowed.
  const footers = useMemo(
    () =>
      buildBranchTurnFooters(entries, loaded?.events ?? [], {
        model: task.model,
        effort: task.effort,
      }),
    [entries, loaded, task],
  )

  const report = getTaskSummary(task)
  const prompt = task.prompt?.trim() ? task.prompt : null
  const leading = useMemo(() => {
    if (!prompt && !report) return undefined
    return (
      <>
        {prompt ? <TaskPrompt text={prompt} toolUseId={task.toolUseId} /> : null}
        {report ? (
          <Handback
            text={report}
            label={task.isBackgrounded ? 'background report' : undefined}
          />
        ) : null}
      </>
    )
  }, [task, report, prompt])

  return (
    <section
      className="session-view-pane is-branch"
      aria-label={`Subagent branch: ${task.description}`}
    >
      <div className="crew-branch-body">
        <div className="session-transcript-pane crew-branch-pane">
          <main
            className={`transcript-scroll crew-branch-scroll${
              entries.length === 0 && leading === undefined ? ' is-empty' : ''
            }`}
            aria-label={`${task.description} transcript`}
            ref={follow.ref}
          >
            <Transcript
              model={model}
              entries={entries}
              onFocus={onSelectTask}
              footers={footers}
              baseDepth={task.spawnDepth}
              leading={leading}
              empty={BRANCH_EMPTY}
            />
          </main>
          <SessionMinimap scrollerRef={follow.scrollerRef} wide={wide} />
        </div>
      </div>
    </section>
  )
}
