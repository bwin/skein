import { useMemo } from 'react'
import { buildTurnFooters } from '../../model'
import type { ReplayModel } from '../../model'
import type { HeaderStats } from '../../selectors/stats'
import type { LoadedSession, SessionMeta, SessionState } from '../../sessions'
import { useStickToBottom } from '../../ui/useStickToBottom'
import { CompactionSeam } from '../CompactionSeam'
import { SessionLoader } from '../SessionLoader'
import { SessionMinimap } from '../SessionMinimap'
import { Transcript } from '../Transcript'
import { DISK_EMPTY, SESSION_EMPTY } from './empty-content'
import type { CompactionStatus } from './useCompactionStatus'

interface MainTranscriptProps {
  session: SessionMeta
  loaded: LoadedSession | undefined
  state: SessionState | undefined
  model: ReplayModel
  stats: HeaderStats
  /** The effort the process runs with; footers never show a start setting. */
  appliedEffort: string
  compaction: CompactionStatus
  hasMinimap: boolean
  wideMinimap: boolean
  onSelectTask: (taskId: string | null) => void
}

/** The session's own transcript with its map, read from disk or live. */
export function MainTranscript({
  session,
  loaded,
  state,
  model,
  stats,
  appliedEffort,
  compaction,
  hasMinimap,
  wideMinimap,
  onSelectTask,
}: MainTranscriptProps) {
  const follow = useStickToBottom(session.id)

  // One footer per root assistant turn. The synthetic on-disk result is
  // session-wide, so the helper only accepts real per-turn results; missing
  // metrics stay em-dashes instead of borrowing session totals.
  const footers = useMemo(
    () =>
      buildTurnFooters(model, loaded?.events ?? [], {
        effort: appliedEffort,
        startedAt: state?.startedAt ?? null,
      }),
    [model, loaded?.events, appliedEffort, state?.startedAt],
  )

  // Before a durable boundary exists, the optimistic seam sits at the end of
  // the transcript. When the boundary arrives this disappears in the same
  // update that inserts the real seam, so there is only ever one seam.
  const trailing = useMemo(
    () =>
      compaction && compaction.phase !== 'done' ? (
        <CompactionSeam
          phase={compaction.phase}
          contextTokens={model.context.used}
          queued={compaction.queued}
        />
      ) : null,
    [compaction, model.context.used],
  )

  const unused = stats.cost === null && stats.messages === 0
  const isEmpty =
    model.entries.length === 0 && !trailing && !(loaded?.loading && !loaded.loaded)

  return (
    <>
      <main
        className={`transcript-scroll${isEmpty ? ' is-empty' : ''}`}
        aria-label="Session transcript"
        ref={follow.ref}
      >
        {loaded?.loading && !loaded.loaded ? (
          <div className="session-loader-state">
            <SessionLoader
              label={`reading ${session.id.slice(0, 8)} from disk…`}
              note="The transcript appears as the session file is read."
            />
          </div>
        ) : (
          <Transcript
            model={model}
            onFocus={onSelectTask}
            footers={footers}
            trailing={trailing}
            empty={unused ? SESSION_EMPTY : DISK_EMPTY}
          />
        )}
      </main>
      {hasMinimap ? (
        // The real map is part of the moving transcript layer for the whole
        // first turn. It is never swapped from a waiting rail at landing; an
        // empty session gets an empty real map.
        <SessionMinimap scrollerRef={follow.scrollerRef} wide={wideMinimap} />
      ) : null}
    </>
  )
}
