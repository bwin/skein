// A study, not a production surface: the recorded captures of `fixtures/`
// played back through the real transcript, crew rail and minimap. It predates
// the session shell and keeps its own clock; nothing in the app mounts it.
import { useEffect, useMemo } from 'react'
import { buildModel, EMPTY_MODEL, isActiveStatus, taskStatus } from '../../model'
import { CrewRail } from '../../components/CrewRail'
import { SessionMinimap } from '../../components/SessionMinimap'
import { Transcript } from '../../components/Transcript'
import { useStickToBottom } from '../../ui/useStickToBottom'
import { cursorAt } from './cursor'
import { FocusMode } from './FocusMode'
import { DEFAULT_FIXTURE } from './fixtures'
import { useReplayStore } from './store'
import { Transport } from './Transport'
import { usePlayback } from './usePlayback'
import './replay.css'

export function MockReplay() {
  const fixtureName = useReplayStore((state) => state.fixtureName)
  const data = useReplayStore((state) => state.data)
  const status = useReplayStore((state) => state.status)
  const error = useReplayStore((state) => state.error)
  const timeMs = useReplayStore((state) => state.timeMs)
  const focusTaskId = useReplayStore((state) => state.focusTaskId)
  const loadFixture = useReplayStore((state) => state.loadFixture)
  const openFocus = useReplayStore((state) => state.openFocus)
  const closeFocus = useReplayStore((state) => state.closeFocus)

  usePlayback()

  // Each visit starts from the first capture, however the last one ended.
  useEffect(() => {
    useReplayStore.getState().reset()
    void useReplayStore.getState().loadFixture(DEFAULT_FIXTURE)
    return () => useReplayStore.getState().reset()
  }, [])

  const cursor = useMemo(
    () => (data ? cursorAt(data.arrivals, data.offset, timeMs) : 0),
    [data, timeMs],
  )
  const model = useMemo(
    () => (data ? buildModel(data.events.slice(0, cursor)) : EMPTY_MODEL),
    [data, cursor],
  )
  const activeCount = useMemo(
    () =>
      Object.values(model.tasks).filter(
        (task) => task.taskType === 'local_agent' && isActiveStatus(taskStatus(task)),
      ).length,
    [model],
  )

  const follow = useStickToBottom(fixtureName)

  return (
    <div className="mock-replay">
      <Transport data={data} cursor={cursor} activeCount={activeCount} />

      {!data && status !== 'error' ? (
        <div className="app-state">
          <div className="state-title">loading capture</div>
          <div className="state-note">{fixtureName}</div>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="app-state">
          <div className="state-title is-error">fixture failed to load</div>
          <div className="state-note">{error}</div>
          <button type="button" className="btn" onClick={() => void loadFixture(fixtureName)}>
            retry
          </button>
        </div>
      ) : null}

      {data ? (
        <div className="workspace">
          <div className="session-transcript-pane">
            <main className="transcript-scroll" aria-label="Transcript" ref={follow.ref}>
              <Transcript model={model} onFocus={openFocus} />
            </main>
            <SessionMinimap scrollerRef={follow.scrollerRef} />
          </div>
          <CrewRail model={model} onSelectTask={(taskId) => taskId && openFocus(taskId)} />
        </div>
      ) : null}

      {focusTaskId && data ? (
        <FocusMode model={model} taskId={focusTaskId} onFocus={openFocus} onClose={closeFocus} />
      ) : null}
    </div>
  )
}
